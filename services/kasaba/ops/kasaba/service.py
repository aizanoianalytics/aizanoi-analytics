#!/usr/bin/env python3
"""Kasaba Arena Arcade API — yalnız Python 3 standart kütüphanesi.

Yalnızca döngü arayüzüne (127.0.0.1) bağlanır, tüm yollar
`/arcade/kasaba-arena/api/` altındadır:

    GET  state                      — salt okunur, sıkıştırılmış checkpoint (ETag/no-store)
    POST admin/login                — scrypt parola doğrulama, HttpOnly/SameSite=Strict çerez
    POST admin/commands             — oturumlu, atomik yazılan komut zarfı (202 queued)
    GET  admin/commands/<UUID>      — kuyruk/sonuç durumu
    GET  status                     — kapalı (yalnız --enable-status ile)

Yerel başlatma (bkz. README.md):
    python ops/kasaba/service.py --checkpoint saves/1/auto.ckpt.gz \
        --serve-dir runs/1/arcade --password-file /etc/kasaba/admin.pass \
        --token-file /etc/kasaba/admin.token --port 8642
"""
from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import hmac
import http.server
import json
import os
import re
import secrets
import sys
import tempfile
import threading
import time
import uuid
import zlib
from urllib.parse import urlparse

PREFIX = "/arcade/kasaba-arena/api/"
MAX_BODY = 32 * 1024            # yönetim/giriş isteği gövdesi sınırı
MAX_CHECKPOINT_BYTES = 64 * 1024 * 1024  # gzip checkpoint tek dosya üst sınırı
# Koşucu 16 KiB'tan büyük zarfı sessizce atlar (admin_bridge.rs MAX_SIZE); zarf
# komuta kimlik, sıra ve jeton ekler. Sınır bu yüzden 1 KiB aşağıda.
MAX_COMMAND_BODY = 15 * 1024    # komut gövdesi sınırı
MAX_DISCARD = 128 * 1024        # reddedilen isteğin okunup atılacak azami gövdesi
SESSION_TTL = 1800              # saniye; sunucu tarafı oturum ömrü
LOGIN_WINDOW = 60.0             # saniye; giriş denemesi penceresi
LOGIN_MAX = 5                   # pencere başına azami hatalı deneme
COOKIE_NAME = "kasaba_admin"
CSRF_HEADER = "X-Kasaba-Admin"
CSRF_VALUE = "1"
KIND_RE = re.compile(r"^[a-z][a-z0-9_]{0,63}$")
UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"
)
LOOPBACK = {"127.0.0.1", "::1", "::ffff:127.0.0.1"}

SCRYPT_N = 1 << 14
SCRYPT_R = 8
SCRYPT_P = 1


# ---------------------------------------------------------------- parola ----
def hash_password(password: str, n: int = SCRYPT_N, r: int = SCRYPT_R,
                  p: int = SCRYPT_P) -> str:
    """stdlib scrypt ile parola özeti üretir (kayıt dosyası biçimi)."""
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=n, r=r, p=p,
                        dklen=32)
    return "scrypt${}${}${}${}${}".format(
        n, r, p,
        base64.b64encode(salt).decode("ascii"),
        base64.b64encode(dk).decode("ascii"),
    )


def verify_password(password: str, stored: str) -> bool:
    parts = (stored or "").strip().split("$")
    if len(parts) != 6 or parts[0] != "scrypt":
        return False
    try:
        n, r, p = int(parts[1]), int(parts[2]), int(parts[3])
    except ValueError:
        return False
    # Kaynak sınırlaması: makul olmayan maliyet parametrelerini reddet.
    if not (1 << 12 <= n <= 1 << 17) or not (1 <= r <= 16) or not (1 <= p <= 4):
        return False
    try:
        salt = base64.b64decode(parts[4], validate=True)
        expect = base64.b64decode(parts[5], validate=True)
    except (ValueError, TypeError):
        return False
    if not expect:
        return False
    try:
        # Yalnız vekil kod noktası içeren parola UTF-8'e çevrilemez; kayıttaki
        # maliyet de bellek sınırını aşabilir. İkisi de "yanlış parola"dır.
        dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=n, r=r, p=p,
                            maxmem=132 * n * r * p + (1 << 20), dklen=len(expect))
    except ValueError:
        return False
    return hmac.compare_digest(dk, expect)


# ------------------------------------------------------------- yapılandırma --
class ServiceConfig:
    def __init__(self, port: int, checkpoint: str, serve_dir: str,
                 password_file: str | None = None, token_file: str | None = None,
                 enable_status: bool = False, expected_version: int = 5,
                 session_ttl: int = SESSION_TTL, origins: list[str] | None = None):
        self.port = port
        self.checkpoint = checkpoint
        self.serve_dir = serve_dir
        self.password_file = password_file
        self.token_file = token_file
        self.enable_status = enable_status
        self.expected_version = expected_version
        self.session_ttl = session_ttl
        self.origins = origins  # bağlandıktan sonra doldurulur

    @property
    def admin_enabled(self) -> bool:
        """İki gizli de yoksa yönetim kapalıdır (varsayılan: kapalı)."""
        return bool(self.password_file and self.token_file)


# ------------------------------------------------------------- köken (origin) validasyonu
def _validate_origin(origin: str) -> bool:
    """Sadece http(s) kökeni kabul eder; *, userinfo, path/query/fragment reddedilir."""
    if not origin or origin == "*":
        return False
    parsed = urlparse(origin)
    # Şema zorunlu; http veya https dışu reddedilir
    if not parsed.scheme or parsed.scheme not in ("http", "https"):
        return False
    # Userinfo (ör. kullanıcı@) reddedilir
    if parsed.username or parsed.password:
        return False
    # Path boş olmalı (kökenlerde yol biti / veya "")
    if parsed.path not in ("", "/"):
        return False
    # Query ve fragment yok olmalı
    if parsed.query or parsed.fragment:
        return False
    return True


# ------------------------------------------------------------- durum önbelleği
class StateCache:
    """Atomik olarak yazılan checkpoint dosyasını ETag ile sunar."""

    def __init__(self, path: str, expected_version: int):
        self.path = path
        self.expected_version = expected_version
        self._lock = threading.Lock()
        self._key: tuple | None = None
        self._etag: str | None = None
        self._body: bytes | None = None
        self._error: str | None = None

    def _refresh(self) -> None:
        try:
            st = os.stat(self.path)
        except OSError:
            self._key, self._etag, self._body, self._error = None, None, None, "missing"
            return
        key = (st.st_size, st.st_mtime_ns)
        if key == self._key:
            return
        if st.st_size > MAX_CHECKPOINT_BYTES:
            self._key, self._etag, self._body, self._error = key, None, None, "too_large"
            return
        try:
            with open(self.path, "rb") as fh:
                raw = fh.read(MAX_CHECKPOINT_BYTES + 1)
            if len(raw) > MAX_CHECKPOINT_BYTES:
                self._key, self._etag, self._body, self._error = key, None, None, "too_large"
                return
            doc = json.loads(gzip.decompress(raw).decode("utf-8"))
            version = doc.get("version") if isinstance(doc, dict) else None
        except (OSError, EOFError, zlib.error, ValueError):
            self._key, self._etag, self._body, self._error = key, None, None, "corrupt"
            return
        if version != self.expected_version:
            # Sürüm uyuşmazlığı: uyumsuz istemciye bayat veri vermeyiz.
            self._key, self._etag, self._body, self._error = (
                key, None, None, "version")
            return
        self._key, self._etag, self._body, self._error = (
            key,
            '"' + hashlib.sha256(raw).hexdigest() + '"',
            raw,
            None,
        )

    def get(self) -> tuple[str | None, str | None, bytes | None]:
        with self._lock:
            self._refresh()
            return self._etag, self._error, self._body


# ------------------------------------------------------------- komut kasası --
class CommandStore:
    """Bekleyen komut zarflarını atomik yazar; koşucu sırayla tüketer."""

    def __init__(self, serve_dir: str, token_file: str | None):
        self.pending = os.path.join(serve_dir, "pending")
        self.results = os.path.join(serve_dir, "results")
        self.done = os.path.join(serve_dir, "done")
        self.rejected = os.path.join(serve_dir, "rejected")
        self.token_file = token_file
        self._lock = threading.Lock()
        self._seq = self._scan_seq()

    def _scan_seq(self) -> int:
        high = 0
        for d in (self.pending, self.done, self.rejected, self.results):
            if not os.path.isdir(d):
                continue
            for name in os.listdir(d):
                if not name.endswith(".json"):
                    continue
                try:
                    with open(os.path.join(d, name), encoding="utf-8") as fh:
                        doc = json.load(fh)
                    high = max(high, int(doc.get("seq", 0)))
                except (OSError, ValueError, TypeError, AttributeError):
                    continue  # tek bozuk dosya servisin açılmasını engellemesin
        return high

    def _token(self) -> str | None:
        if not self.token_file:
            return None
        try:
            with open(self.token_file, encoding="utf-8") as fh:
                token = fh.read().strip()
        except OSError:
            return None
        return token or None

    @staticmethod
    def _atomic_write(path: str, payload: dict) -> None:
        directory = os.path.dirname(path)
        os.makedirs(directory, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=directory, prefix=".part-", suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp, path)
        except BaseException:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise

    def enqueue(self, command: dict) -> tuple[str, int]:
        token = self._token()
        if token is None:
            raise PermissionError("admin_disabled")
        with self._lock:
            self._seq += 1
            seq = self._seq
            cmd_id = str(uuid.uuid4())
            envelope = {
                "id": cmd_id,
                "seq": seq,
                "token": token,
                "command": command,
            }
            self._atomic_write(os.path.join(self.pending, f"{cmd_id}.json"),
                               envelope)
        return cmd_id, seq

    def status(self, cmd_id: str) -> dict | None:
        result_path = os.path.join(self.results, f"{cmd_id}.result.json")
        if os.path.isfile(result_path):
            try:
                with open(result_path, encoding="utf-8") as fh:
                    doc = json.load(fh)
            except (OSError, ValueError):
                doc = {}
            if not isinstance(doc, dict):
                doc = {}
            return {
                "id": cmd_id,
                "status": doc.get("status", "unknown"),
                "tick": doc.get("tick"),
                "error": doc.get("error"),
            }
        if os.path.isfile(os.path.join(self.pending, f"{cmd_id}.json")):
            return {"id": cmd_id, "status": "queued", "tick": None, "error": None}
        for d in (self.done, self.rejected):
            if os.path.isfile(os.path.join(d, f"{cmd_id}.json")):
                return {"id": cmd_id, "status": "finished", "tick": None,
                        "error": None}
        return None


class RunnerAck:
    """Test aracı: kb-run koşucusunun başarı bildirim protokolünü uygular.

    Gerçek koşucu (crates/kb-run) aynı biçimde `results/<id>.result.json`
    yazar ve bekleyen dosyayı `done/` taşır; başarı yalnız komut
    kalıcılaştıktan sonra bildirilir.
    """

    def __init__(self, serve_dir: str, token: str):
        self.store = CommandStore(serve_dir, None)
        self.token = token

    def consume_one(self, envelope_id: str) -> str:
        path = os.path.join(self.store.pending, f"{envelope_id}.json")
        with open(path, encoding="utf-8") as fh:
            envelope = json.load(fh)
        if envelope.get("token") != self.token:
            raise PermissionError("bad_token")
        result = {"id": envelope_id, "status": "applied", "tick": 42, "error": None}
        CommandStore._atomic_write(
            os.path.join(self.store.results, f"{envelope_id}.result.json"), result)
        os.makedirs(self.store.done, exist_ok=True)
        os.replace(path, os.path.join(self.store.done, f"{envelope_id}.json"))
        return result["status"]


# ------------------------------------------------------------------ sunucu ----
class KasabaHandler(http.server.BaseHTTPRequestHandler):
    server_version = "KasabaArcade/1"
    protocol_version = "HTTP/1.1"
    timeout = 30  # saniye; yarım kalan istek bir iş parçacığını süresiz tutmasın

    # --- yardımcılar -------------------------------------------------------
    @property
    def cfg(self) -> ServiceConfig:
        return self.server.cfg

    def log_message(self, fmt, *args):  # günlük sesini kıs (varsayılan: stderr)
        pass

    def _send(self, code: int, body: bytes = b"", content_type: str = "application/json",
              extra: dict | None = None) -> None:
        self._discard_body()
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if self._unread_body():
            self.send_header("Connection", "close")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        # Asla Access-Control-Allow-Origin gönderilmez (wildcard CORS yok).
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, code: int, doc: dict, extra: dict | None = None) -> None:
        self._send(code, json.dumps(doc).encode("utf-8"), extra=extra)

    def _content_length(self) -> int:
        """Gövde uzunluğu; başlık yoksa ya da geçersizse -1."""
        raw = self.headers.get("Content-Length")
        if raw is None or not re.fullmatch(r"[0-9]{1,18}", raw.strip()):
            return -1
        return int(raw)

    def _unread_body(self) -> bool:
        if self._body_read:
            return False
        return (self.headers.get("Transfer-Encoding") is not None
                or self.headers.get("Content-Length") not in (None, "0"))

    def _discard_body(self) -> None:
        """Yanıttan önce okunmamış gövdeyi bitirir.

        HTTP/1.1 bağlantısı açık kalır; okunmamış gövde yoksa bir sonraki istek
        diye yorumlanırdı (istek kaçırma). Sınırı aşan ya da parçalı gövde
        okunmaz, bağlantı yanıtla birlikte kapatılır.
        """
        if self._unread_body():
            self._read_body(MAX_DISCARD)

    def _read_body(self, limit: int) -> bytes | None:
        n = self._content_length()
        if n < 0 or n > limit or self.headers.get("Transfer-Encoding") is not None:
            return None
        body = self.rfile.read(n)
        if len(body) != n:
            return None
        self._body_read = True
        return body

    def _origin_ok(self) -> bool:
        origin = self.headers.get("Origin")
        return bool(origin) and origin in (self.cfg.origins or [])

    def _client_ok(self) -> bool:
        return self.client_address[0] in LOOPBACK

    def _session_ok(self) -> bool:
        raw = self.headers.get("Cookie") or ""
        token = None
        for part in raw.split(";"):
            part = part.strip()
            if part.startswith(COOKIE_NAME + "="):
                token = part[len(COOKIE_NAME) + 1:]
        if not token:
            return False
        now = time.time()
        with self.server.sessions_lock:
            expiry = self.server.sessions.get(token)
            if expiry is None or expiry <= now:
                self.server.sessions.pop(token, None)
                return False
            return True

    def _reserve_login_attempt(self) -> bool:
        """Denemeyi parola hesabından ÖNCE sayar; pencere doluysa False.

        Sayım ve kontrol tek kilitte: aksi hâlde aynı anda gelen yüzlerce istek
        sınırı görmeden scrypt'e girer (istek başına 16 MiB bellek ve CPU).
        """
        now = time.monotonic()
        with self.server.limits_lock:
            hits = [t for t in self.server.login_attempts.get(
                self.client_address[0], []) if now - t < LOGIN_WINDOW]
            allowed = len(hits) < LOGIN_MAX
            if allowed:
                hits.append(now)
            self.server.login_attempts[self.client_address[0]] = hits
            return allowed

    def _password_hash(self) -> str | None:
        if not self.cfg.password_file:
            return None
        try:
            with open(self.cfg.password_file, encoding="utf-8") as fh:
                return fh.read().strip()
        except OSError:
            return None

    # --- yönlendirme ------------------------------------------------------
    def _dispatch(self, method: str) -> None:
        self._body_read = False
        if not self._client_ok():
            self._json(403, {"error": "forbidden"})
            return
        path = self.path.split("?", 1)[0]
        if method == "OPTIONS" or not path.startswith(PREFIX):
            self._json(404 if method != "OPTIONS" else 405,
                       {"error": "not_found"} if method != "OPTIONS"
                       else {"error": "method_not_allowed"})
            return
        rest = path[len(PREFIX):]
        if method == "GET":
            if rest == "state":
                self._get_state()
            elif rest == "status":
                self._get_status()
            elif rest.startswith("admin/commands/"):
                self._get_command(rest[len("admin/commands/"):])
            else:
                self._json(404, {"error": "not_found"})
        elif method == "POST":
            if rest == "admin/login":
                self._post_login()
            elif rest == "admin/commands":
                self._post_command()
            else:
                self._json(404, {"error": "not_found"})
        else:
            self._json(405, {"error": "method_not_allowed"})

    def do_GET(self):
        self._dispatch("GET")

    def do_HEAD(self):
        self._dispatch("GET")

    def do_POST(self):
        self._dispatch("POST")

    def do_OPTIONS(self):
        self._dispatch("OPTIONS")

    # --- uçlar -------------------------------------------------------------
    def _get_state(self) -> None:
        etag, error, body = self.server.state.get()
        if error == "missing":
            self._json(404, {"error": "state_unavailable"})
        elif error is not None:
            self._json(503, {"error": "state_" + error})
        else:
            extra = {"ETag": etag}
            if self.headers.get("If-None-Match") == etag:
                self._discard_body()
                self.send_response(304)
                self.send_header("ETag", etag)
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", "0")
                if self._unread_body():
                    self.send_header("Connection", "close")
                self.end_headers()
                return
            self._send(200, body, content_type="application/octet-stream", extra=extra)

    def _get_status(self) -> None:
        if not self.cfg.enable_status:
            self._json(404, {"error": "not_found"})
            return
        self._json(200, {"ok": True})

    def _get_command(self, cmd_id: str) -> None:
        if not self.cfg.admin_enabled:
            self._json(403, {"error": "admin_disabled"})
            return
        if not UUID_RE.fullmatch(cmd_id):
            self._json(400, {"error": "bad_id"})
            return
        if not self._session_ok():
            self._json(401, {"error": "unauthorized"})
            return
        doc = self.server.commands.status(cmd_id)
        if doc is None:
            self._json(404, {"error": "unknown_command"})
            return
        self._json(200, doc)

    def _post_login(self) -> None:
        if not self.cfg.admin_enabled:
            self._json(403, {"error": "admin_disabled"})
            return
        if not self._origin_ok():
            self._json(403, {"error": "origin"})
            return
        ctype = (self.headers.get("Content-Type") or "").split(";")[0].strip()
        body = self._read_body(MAX_BODY) if ctype == "application/json" else None
        if body is None:
            if self._content_length() > MAX_BODY:
                self._json(413, {"error": "too_large"})
            else:
                self._json(400, {"error": "bad_request"})
            return
        try:
            doc = json.loads(body.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self._json(400, {"error": "bad_json"})
            return
        password = doc.get("password") if isinstance(doc, dict) else None
        if not isinstance(password, str):
            # Eksik/yanlış türde alan: kimlik doğrulama hatası değil, bozuk istek.
            self._json(400, {"error": "bad_request"})
            return
        if not self._reserve_login_attempt():
            self._json(429, {"error": "rate_limited"})
            return
        stored = self._password_hash()
        if stored is None or not verify_password(password, stored):
            self._json(401, {"error": "unauthorized"})
            return
        token = secrets.token_urlsafe(32)
        with self.server.sessions_lock:
            now = time.time()
            for t, exp in list(self.server.sessions.items()):
                if exp <= now:
                    del self.server.sessions[t]
            self.server.sessions[token] = now + self.cfg.session_ttl
        with self.server.limits_lock:
            self.server.login_attempts.pop(self.client_address[0], None)
        cookie = (f"{COOKIE_NAME}={token}; Path={PREFIX}; Max-Age="
                  f"{self.cfg.session_ttl}; HttpOnly; SameSite=Strict")
        if getattr(self.cfg, "cookie_secure", False):
            cookie += "; Secure"
        self._json(200, {"ok": True, "expires_in": self.cfg.session_ttl},
                  extra={"Set-Cookie": cookie})

    def _post_command(self) -> None:
        if not self.cfg.admin_enabled:
            self._json(403, {"error": "admin_disabled"})
            return
        if not self._origin_ok():
            self._json(403, {"error": "origin"})
            return
        if not self._session_ok():
            self._json(401, {"error": "unauthorized"})
            return
        if self.headers.get(CSRF_HEADER) != CSRF_VALUE:
            self._json(403, {"error": "csrf"})
            return
        ctype = (self.headers.get("Content-Type") or "").split(";")[0].strip()
        if ctype != "application/json":
            self._json(415, {"error": "content_type"})
            return
        body = self._read_body(MAX_COMMAND_BODY)
        if body is None:
            if self._content_length() > MAX_COMMAND_BODY:
                self._json(413, {"error": "too_large"})
            else:
                self._json(400, {"error": "bad_request"})
            return
        try:
            doc = json.loads(body.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self._json(400, {"error": "bad_json"})
            return
        if not isinstance(doc, dict):
            self._json(400, {"error": "bad_request"})
            return
        kind = doc.get("kind")
        if not isinstance(kind, str) or not KIND_RE.match(kind):
            self._json(400, {"error": "bad_kind"})
            return
        if len(json.dumps(doc)) > MAX_COMMAND_BODY:
            self._json(413, {"error": "too_large"})
            return
        try:
            cmd_id, seq = self.server.commands.enqueue(doc)
        except PermissionError:
            self._json(403, {"error": "admin_disabled"})
            return
        except OSError:
            self._json(500, {"error": "storage"})
            return
        self._json(202, {"id": cmd_id, "seq": seq, "status": "queued"})


class KasabaServer(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, addr, cfg: ServiceConfig):
        super().__init__(addr, KasabaHandler)
        self.cfg = cfg
        self.state = StateCache(cfg.checkpoint, cfg.expected_version)
        self.commands = CommandStore(cfg.serve_dir, cfg.token_file)
        self.sessions: dict[str, float] = {}
        self.sessions_lock = threading.Lock()
        self.login_attempts: dict[str, list[float]] = {}
        self.limits_lock = threading.Lock()


def build_server(cfg: ServiceConfig) -> KasabaServer:
    """Yalnızca döngü arayüzüne bağlanır; kök dizini web kökü değildir."""
    server = KasabaServer(("127.0.0.1", cfg.port), cfg)
    if cfg.origins is None:
        port = server.server_address[1]
        cfg.origins = [f"http://127.0.0.1:{port}", f"http://localhost:{port}"]
    return server


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] == "hash-password":
        # Parola özeti üretimi: parolayı stdin'den okur, dosyaya 0600 yazar.
        if len(argv) != 2:
            print("kullanım: service.py hash-password DOSYA", file=sys.stderr)
            return 2
        password = sys.stdin.readline().rstrip("\n")
        if not password:
            print("boş parola", file=sys.stderr)
            return 2
        path = argv[1]
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(hash_password(password) + "\n")
        print(f"yazıldı: {path}")
        return 0

    ap = argparse.ArgumentParser(description="Kasaba Arcade API (döngü arayüzü)")
    ap.add_argument("--port", type=int, default=8642)
    ap.add_argument("--bind", default="127.0.0.1",
                    help="yalnız 127.0.0.1 kabul edilir")
    ap.add_argument("--checkpoint", required=True,
                    help="salt okunur state için auto.ckpt.gz yolu")
    ap.add_argument("--serve-dir", required=True,
                    help="komut kasası (pending/results/done)")
    ap.add_argument("--password-file", default=None,
                    help="scrypt parola özeti; yoksa admin kapalı")
    ap.add_argument("--token-file", default=None,
                    help="koşucuyla paylaşılan jeton; yoksa komut kapalı")
    ap.add_argument("--expected-version", type=int, default=5)
    ap.add_argument("--enable-status", action="store_true")
    ap.add_argument("--origin", action="append", default=None,
                    help="tekrarlanabilir; sadece http(s) kökeni kabul edilir (ör. http://localhost:8642)")
    ap.add_argument("--cookie-secure", action="store_true",
                    help="yalnız TLS arkasında (ör. Nginx sonlandırma); --origin ile https kökeni zorunlu")
    args = ap.parse_args(argv)

    if args.cookie_secure and not args.origin:
        print("--cookie-secure gerektirdiği için --origin gerekli",
              file=sys.stderr)
        return 2

    # --origin validasyonu: tekrarlanabilir http(s) kökenleri
    origins: list[str] | None = None
    if args.origin:
        for o in args.origin:
            if not _validate_origin(o):
                print(f"--origin geçersiz: {o} (sadece http(s) kökeni kabul edilir, *, userinfo, path/query/fragment reddedilir)",
                      file=sys.stderr)
                return 2
        # --cookie-secure ile https zorunluysa en az bir https kökeni
        if args.cookie_secure and not all(
            urlparse(o).scheme == "https" for o in args.origin
        ):
            print("--cookie-secure gerektirdiği için en az bir https --origin gerekli",
                  file=sys.stderr)
            return 2
        origins = args.origin

    if args.bind != "127.0.0.1":
        print("yalnız --bind 127.0.0.1 desteklenir", file=sys.stderr)
        return 2

    cfg = ServiceConfig(
        port=args.port,
        checkpoint=args.checkpoint,
        serve_dir=args.serve_dir,
        password_file=args.password_file,
        token_file=args.token_file,
        enable_status=args.enable_status,
        expected_version=args.expected_version,
        origins=origins,
    )
    cfg.cookie_secure = args.cookie_secure
    server = build_server(cfg)
    host, port = server.server_address[:2]
    state = "açık" if cfg.admin_enabled else "KAPALI (secret yok)"
    print(f"kasaba-api http://{host}:{port}{PREFIX} state; admin: {state}",
          file=sys.stderr)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
