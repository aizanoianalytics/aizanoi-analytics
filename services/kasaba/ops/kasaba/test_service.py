"""Kasaba Arcade API — test-first entegrasyon testleri (yalnız stdlib).

Çalıştırma:
    python -m unittest discover -s ops/kasaba -p "test_*.py" -v
"""
import gzip
import http.client
import json
import os
import shutil
import socket
import tempfile
import threading
import time
import unittest

import service
from service import ServiceConfig, build_server

PASS = "correct horse battery staple"


def make_checkpoint(version=5, extra=None):
    payload = {"version": version, "sim": {"seed": 1, "tick": 0}}
    if extra:
        payload.update(extra)
    return gzip.compress(json.dumps(payload).encode("utf-8"))


class Base(unittest.TestCase):
    password_file_on = True
    token_file_on = True
    status_on = False
    checkpoint_version = 5

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="kasaba-api-test-")
        self.serve_dir = os.path.join(self.tmp, "serve")
        os.makedirs(os.path.join(self.serve_dir, "pending"))
        self.checkpoint = os.path.join(self.tmp, "auto.ckpt.gz")
        with open(self.checkpoint, "wb") as fh:
            fh.write(make_checkpoint(self.checkpoint_version))
        self.password_file = os.path.join(self.tmp, "secrets", "admin.pass")
        os.makedirs(os.path.dirname(self.password_file), exist_ok=True)
        self.token_file = os.path.join(self.tmp, "secrets", "admin.token")
        if self.password_file_on:
            with open(self.password_file, "w", encoding="utf-8") as fh:
                fh.write(service.hash_password(PASS))
        if self.token_file_on:
            with open(self.token_file, "w", encoding="utf-8") as fh:
                fh.write("shared-token-123\n")
        cfg = ServiceConfig(
            port=0,
            checkpoint=self.checkpoint,
            serve_dir=self.serve_dir,
            password_file=self.password_file if self.password_file_on else None,
            token_file=self.token_file if self.token_file_on else None,
            enable_status=self.status_on,
            expected_version=5,
        )
        self.server = build_server(cfg)
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def req(self, method, path, body=None, headers=None, origin=True):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        hdrs = dict(headers or {})
        if origin is True:
            hdrs.setdefault("Origin", f"http://127.0.0.1:{self.port}")
        elif origin:
            hdrs["Origin"] = origin
        data = None
        if body is not None:
            data = body if isinstance(body, bytes) else json.dumps(body).encode()
            hdrs.setdefault("Content-Type", "application/json")
        conn.request(method, path, body=data, headers=hdrs)
        resp = conn.getresponse()
        raw = resp.read()
        out = {k.lower(): v for k, v in resp.getheaders()}
        conn.close()
        return resp.status, out, raw

    def api(self, tail, **kw):
        return self.req("GET", service.PREFIX + tail, **kw)

    def post_api(self, tail, **kw):
        return self.req("POST", service.PREFIX + tail, **kw)

    def login(self, password=PASS):
        status, hdrs, raw = self.post_api("admin/login", body={"password": password})
        self.assertEqual(status, 200, raw)
        cookie = hdrs["set-cookie"].split(";")[0]
        return {"Cookie": cookie}


class TestState(Base):
    def test_state_serves_gzip_checkpoint_with_etag_and_no_store(self):
        status, hdrs, raw = self.api("state")
        self.assertEqual(status, 200)
        self.assertEqual(hdrs.get("cache-control"), "no-store")
        self.assertIsNone(hdrs.get("content-encoding"))
        self.assertIn("etag", hdrs)
        self.assertEqual(json.loads(gzip.decompress(raw))["version"], 5)
        # ETag koşullu istek → 304, gövde yok.
        status2, hdrs2, raw2 = self.api("state", headers={"If-None-Match": hdrs["etag"]})
        self.assertEqual(status2, 304)
        self.assertEqual(raw2, b"")

    def test_state_never_returns_cors_wildcard(self):
        status, hdrs, _ = self.api("state")
        self.assertEqual(status, 200)
        self.assertNotIn("access-control-allow-origin", hdrs)

    def test_state_version_mismatch_fails_safe(self):
        # Yapılandırılmış beklenen sürümü sunucudan oku; checkpoint'i farklı
        # bir gerçek sürümle yeniden yaz ve uyuşmazlığın kapalı kapıya düştüğünü doğrula.
        expected = self.server.cfg.expected_version
        with open(self.checkpoint, "wb") as fh:
            fh.write(make_checkpoint(expected + 1, extra={"pad": "x"}))
        status, _, _ = self.api("state")
        self.assertEqual(status, 503)

    def test_truncated_or_foreign_checkpoint_is_a_clean_503(self):
        whole = make_checkpoint()
        for name, raw in {
            "yarım gzip": whole[: len(whole) // 2],
            "bozuk deflate": whole[:12] + b"\xff" * 8 + whole[20:],
            "gzip değil": b"plain text",
            "nesne olmayan JSON": gzip.compress(b"[1, 2]"),
        }.items():
            with self.subTest(name):
                with open(self.checkpoint, "wb") as fh:
                    fh.write(raw)
                status, _, _ = self.api("state")
                self.assertEqual(status, 503)

    def test_status_unavailable_by_default(self):
        status, _, _ = self.api("status")
        self.assertEqual(status, 404)

    def test_status_enabled_when_configured(self):
        self.status_on = True
        # Sınıf düzeyinde kurulum yeniden çalışır.
        self.tearDown()
        self.setUp()
        status, _, raw = self.api("status")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(raw), {"ok": True})


class TestAdminDisabled(Base):
    password_file_on = False

    def test_login_and_commands_rejected(self):
        status, _, raw = self.post_api("admin/login", body={"password": PASS})
        self.assertEqual(status, 403)
        self.assertIn(b"admin_disabled", raw)
        status, _, _ = self.post_api("admin/commands", body={"kind": "spawn_immigrant"})
        self.assertEqual(status, 403)

    def test_missing_token_file_disables_commands(self):
        self.token_file_on = False
        self.tearDown()
        self.setUp()
        # Jeton dosyası yoksa yönetim kapalıdır: giriş de kapalı kapıda reddedilir.
        status, _, raw = self.post_api("admin/login", body={"password": PASS})
        self.assertEqual(status, 403)
        self.assertIn(b"admin_disabled", raw)
        status, _, raw = self.post_api(
            "admin/commands", body={"kind": "spawn_immigrant"}
        )
        self.assertEqual(status, 403)
        self.assertIn(b"admin_disabled", raw)


class TestAuth(Base):
    def test_wrong_password_rejected_then_rate_limited(self):
        for _ in range(service.LOGIN_MAX):
            status, _, raw = self.post_api("admin/login", body={"password": "nope"})
            self.assertEqual(status, 401, raw)
        status, _, raw = self.post_api("admin/login", body={"password": PASS})
        self.assertEqual(status, 429, raw)

    def test_parallel_logins_cannot_pass_the_attempt_limit(self):
        # Sayım parola hesabından önce yapılmalı: yavaş scrypt süresince gelen
        # istekler de sınıra takılmalı, hepsi birden belleğe yüklenmemeli.
        calls, lock = [], threading.Lock()
        real = service.verify_password

        def slow(password, stored):
            with lock:
                calls.append(1)
            time.sleep(0.3)
            return False

        service.verify_password = slow
        self.addCleanup(setattr, service, "verify_password", real)
        codes = []

        def attempt():
            code = self.post_api("admin/login", body={"password": "nope"})[0]
            with lock:
                codes.append(code)

        threads = [threading.Thread(target=attempt) for _ in range(20)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(len(calls), service.LOGIN_MAX)
        self.assertEqual(codes.count(401), service.LOGIN_MAX)
        self.assertEqual(codes.count(429), 20 - service.LOGIN_MAX)

    def test_unencodable_password_is_a_wrong_password(self):
        status, _, _ = self.post_api("admin/login", body=b'{"password": "\\ud800"}')
        self.assertEqual(status, 401)

    def test_login_sets_httponly_samesite_strict_cookie(self):
        status, hdrs, raw = self.post_api("admin/login", body={"password": PASS})
        self.assertEqual(status, 200, raw)
        cookie = hdrs["set-cookie"].lower()
        self.assertIn("httponly", cookie)
        self.assertIn("samesite=strict", cookie)
        self.assertIn("path=/arcade/kasaba-arena/api/", cookie)
        # Sunucu tarafı oturum: çerez değeri geçici, imzasız rastgele jeton.
        token = hdrs["set-cookie"].split(";")[0].split("=", 1)[1]
        self.assertGreaterEqual(len(token), 32)

    def test_login_rejects_bad_json_and_missing_fields(self):
        status, _, _ = self.post_api(
            "admin/login", body=b"{not json", origin=False
        )
        self.assertEqual(status, 403)  # Origin yok → önce CSRF
        status, _, _ = self.post_api("admin/login", body=b"{not json}")
        self.assertEqual(status, 400)
        status, _, _ = self.post_api("admin/login", body={"password": 123})
        self.assertEqual(status, 400)


class TestCsrfAndBinding(Base):
    def test_missing_or_foreign_origin_rejected(self):
        status, _, _ = self.post_api("admin/login", body={"password": PASS}, origin=False)
        self.assertEqual(status, 403)
        status, _, _ = self.post_api(
            "admin/login", body={"password": PASS}, origin="https://evil.example"
        )
        self.assertEqual(status, 403)

    def test_no_wildcard_cors_and_options_rejected(self):
        status, hdrs, _ = self.api("state", origin="https://evil.example")
        self.assertEqual(status, 200)  # GET state herkese kapalı değil, okuma halkası
        self.assertNotIn("access-control-allow-origin", hdrs)
        status, hdrs, _ = self.req("OPTIONS", service.PREFIX + "state")
        self.assertEqual(status, 405)
        self.assertNotIn("access-control-allow-origin", hdrs)

    def test_server_binds_loopback_only(self):
        host = self.server.server_address[0]
        self.assertIn(host, ("127.0.0.1", "::1"))


class TestWire(Base):
    """Ham soket: okunmayan gövde bir sonraki istek sayılmamalı."""

    def raw(self, payload):
        with socket.create_connection(("127.0.0.1", self.port), timeout=5) as conn:
            conn.sendall(payload)
            conn.shutdown(socket.SHUT_WR)
            out = b""
            while chunk := conn.recv(65536):
                out += chunk
        return out

    def test_rejected_body_is_never_parsed_as_a_second_request(self):
        smuggled = f"GET {service.PREFIX}state HTTP/1.1\r\nHost: x\r\n\r\n".encode()
        heads = {
            "yanlış origin": b"Content-Length: %d\r\n" % len(smuggled),
            "parçalı gövde": b"Transfer-Encoding: chunked\r\n",
            "geçersiz uzunluk": b"Content-Length: abc\r\n",
        }
        for path in ("admin/login", "admin/commands", "nowhere"):
            for name, head in heads.items():
                with self.subTest(path=path, body=name):
                    out = self.raw(
                        f"POST {service.PREFIX}{path} HTTP/1.1\r\nHost: x\r\n".encode()
                        + head + b"\r\n" + smuggled)
                    self.assertEqual(out.count(b"HTTP/1.1 "), 1, out[:200])
                    self.assertNotIn(b" 200 ", out)

    def test_invalid_content_length_gets_an_answer(self):
        out = self.raw(
            f"POST {service.PREFIX}admin/login HTTP/1.1\r\nHost: x\r\n"
            f"Origin: http://127.0.0.1:{self.port}\r\n"
            "Content-Type: application/json\r\nContent-Length: abc\r\n\r\n".encode())
        self.assertIn(b"HTTP/1.1 400 ", out)

    def test_connection_stays_usable_after_a_rejected_body(self):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        self.addCleanup(conn.close)
        conn.request("POST", service.PREFIX + "admin/login", body=b"x" * 2000)
        first = conn.getresponse()
        first.read()
        self.assertEqual(first.status, 403)
        conn.request("GET", service.PREFIX + "state")
        second = conn.getresponse()
        second.read()
        self.assertEqual(second.status, 200)


class TestCommandStoreRestart(unittest.TestCase):
    def test_a_damaged_result_file_does_not_stop_the_service(self):
        with tempfile.TemporaryDirectory() as root:
            results = os.path.join(root, "results")
            os.makedirs(results)
            for name, text in {"a": "[]", "b": '{"seq": null}', "c": "{", "d": '{"seq": 7}'}.items():
                with open(os.path.join(results, name + ".json"), "w", encoding="utf-8") as fh:
                    fh.write(text)
            self.assertEqual(service.CommandStore(root, None)._seq, 7)


class TestCommands(Base):
    def test_largest_accepted_command_still_fits_the_runner_envelope(self):
        # crates/kb-run/src/admin_bridge.rs: MAX_SIZE = 16 KiB, büyüğü atlanır.
        hdrs = self.login()
        hdrs["X-Kasaba-Admin"] = service.CSRF_VALUE
        body = {"kind": "weather", "pad": ""}
        body["pad"] = "x" * (service.MAX_COMMAND_BODY - len(json.dumps(body)))
        status, _, raw = self.post_api("admin/commands", body=body, headers=hdrs)
        self.assertEqual(status, 202, raw)
        path = os.path.join(self.serve_dir, "pending", json.loads(raw)["id"] + ".json")
        self.assertLessEqual(os.path.getsize(path), 16 * 1024)

    def test_queue_then_result_flow(self):
        hdrs = self.login()
        hdrs["X-Kasaba-Admin"] = service.CSRF_VALUE
        status, _, raw = self.post_api(
            "admin/commands",
            body={"kind": "spawn_immigrant", "count": 3},
            headers=hdrs,
        )
        self.assertEqual(status, 202, raw)
        queued = json.loads(raw)
        self.assertEqual(queued["status"], "queued")
        cmd_id = queued["id"]
        self.assertRegex(cmd_id, service.UUID_RE.pattern)

        # Atomik yazım: bekleyen dosya var, geçici dosya kalmamış.
        pending_dir = os.path.join(self.serve_dir, "pending")
        names = os.listdir(pending_dir)
        self.assertEqual(names, [f"{cmd_id}.json"])
        with open(os.path.join(pending_dir, names[0]), encoding="utf-8") as fh:
            envelope = json.load(fh)
        self.assertEqual(envelope["id"], cmd_id)
        self.assertEqual(envelope["token"], "shared-token-123")
        self.assertEqual(envelope["seq"], queued["seq"])
        self.assertEqual(envelope["command"]["kind"], "spawn_immigrant")

        # Bekleme durumu.
        status, _, raw = self.api(f"admin/commands/{cmd_id}", headers=hdrs)
        self.assertEqual(status, 200, raw)
        self.assertEqual(json.loads(raw)["status"], "queued")

        # Koşucu (kb-run) başarıyı kaydettikten sonra sonuç dosyası yazar.
        runner = service.RunnerAck(self.serve_dir, "shared-token-123")
        self.assertEqual(runner.consume_one(envelope_id=cmd_id), "applied")
        status, _, raw = self.api(f"admin/commands/{cmd_id}", headers=hdrs)
        self.assertEqual(status, 200, raw)
        body = json.loads(raw)
        self.assertEqual(body["status"], "applied")
        self.assertEqual(body["tick"], 42)

        # Tekrar okuma: sonuç değişmez, bekleyen dosya tekrar görünmez.
        status, _, raw = self.api(f"admin/commands/{cmd_id}", headers=hdrs)
        self.assertEqual(json.loads(raw)["status"], "applied")
        self.assertEqual(os.listdir(pending_dir), [])

    def test_command_requires_session(self):
        status, _, _ = self.post_api(
            "admin/commands", body={"kind": "spawn_immigrant"}
        )
        self.assertEqual(status, 401)

    def test_command_requires_anti_csrf_header(self):
        hdrs = self.login()
        status, _, _ = self.post_api(
            "admin/commands", body={"kind": "spawn_immigrant"}, headers=hdrs
        )
        self.assertEqual(status, 403)  # X-Kasaba-Admin başlığı yok

    def test_command_validation_rejects_bad_types_and_size(self):
        hdrs = self.login()
        hdrs["X-Kasaba-Admin"] = "1"
        cases = [
            ({"kind": 5}, 400),
            ({"kind": "Spawn Immigrant"}, 400),
            ({"no_kind": True}, 400),
            ({"kind": "spawn_immigrant", "pad": "x" * (service.MAX_COMMAND_BODY)}, 413),
        ]
        for body, expected in cases:
            status, _, raw = self.post_api("admin/commands", body=body, headers=hdrs)
            self.assertEqual(status, expected, (body, raw))
        status, _, _ = self.post_api("admin/commands", body=b"\xff\xfe", headers=hdrs)
        self.assertEqual(status, 400)

    def test_unknown_command_id_is_404(self):
        hdrs = self.login()
        status, _, _ = self.api(
            "admin/commands/11111111-2222-3333-4444-555555555555", headers=hdrs
        )
        self.assertEqual(status, 404)

    def test_malformed_command_id_is_400(self):
        hdrs = self.login()
        status, _, _ = self.api("admin/commands/../../etc/passwd", headers=hdrs)
        self.assertIn(status, (400, 404))


if __name__ == "__main__":
    unittest.main()
