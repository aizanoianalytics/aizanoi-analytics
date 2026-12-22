(() => {
  "use strict";
  const canvas = document.getElementById("glcanvas");
  const status = document.getElementById("status");
  const full = document.getElementById("full");
  let failed = false;
  let wasmReady = false;
  let connected = false;
  let connectCheckStarted = false;
  let raf = 0;
  let timer = 0;

  const STATE_POLL_MS = 3000;
  const MAX_STATE_BYTES = 32 * 1024 * 1024;
  const MAX_COMMAND_POLLS = 40;
  // Checkpoint yaklaşık 15 sn'de bir yazılır; bundan çok daha uzun süre
  // ilerlememesi bayat bağlantı sayılır.
  const WRITE_INTERVAL_MS = 15000;
  const STALE_AFTER_MS = WRITE_INTERVAL_MS * 3;
  const CSRF_HEADER = "X-Kasaba-Admin";
  const CSRF_VALUE = "1";

  const tips = [
    "İpuçları:",
    "• Sayfayı yenileyip (Ctrl+F5) tekrar deneyin.",
    "• HTTP durum kodunu kontrol edin; dosyalar 200 ile sunulmalı (404/403/500 hata verir).",
    "• .wasm dosyası application/wasm MIME türüyle sunulmalıdır.",
    "• CSP WebAssembly'yi veya wasm isteğini engelliyorsa izin verin (script-src 'wasm-unsafe-eval')."
  ].join("\n");

  const message = (e) => (e && e.message ? e.message : String(e || "Bilinmeyen hata"));

  const setStatus = (text, isError) => {
    if (!status) return;
    status.hidden = false;
    status.classList.toggle("error", !!isError);
    status.classList.toggle("stale", !!isError && connected);
    if (status.textContent !== text) status.textContent = text;
  };

  const fail = (e, withTips = true) => {
    if (failed) return;
    failed = true;
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    const msg = message(e);
    if (status) {
      status.hidden = false;
      status.classList.add("error");
      status.style.whiteSpace = "pre-line";
      status.textContent = "Oyun başlatılamadı: " + msg + (withTips ? "\n" + tips : "");
    }
  };

  window.addEventListener("kasaba-load-error", (e) => fail(e.detail));
  window.addEventListener("error", (e) => fail(e.error || e.message));
  window.addEventListener("unhandledrejection", (e) => fail(e.reason));

  const focusCanvas = () => {
    if (canvas && !failed) canvas.focus();
  };

  // WASM hazır olana kadar bekle; ilk gerçek snapshot gelene kadar sahne kapalıdır.
  const ready = () => {
    if (failed) return;
    const exp = window.wasm_exports;
    if (!canvas || typeof canvas.onkeydown !== "function" ||
        !exp || typeof exp.kb_state_apply !== "function" ||
        typeof exp.kb_state_alloc !== "function") {
      raf = requestAnimationFrame(ready);
      return;
    }
    wasmReady = true;
    focusCanvas();
    setStatus("Bağlanıyor… sunucudan ilk anlık görüntü bekleniyor");
    startConnectDeadline();
    pollState();
  };

  // Süre, oyun dosyası indikten sonra ve yalnız sekme görünürken işler: yavaş
  // bağlantı ya da arka planda açılan sekme kalıcı hataya düşmesin.
  const startConnectDeadline = () => {
    clearTimeout(timer);
    if (failed || connected || !wasmReady || document.hidden) return;
    timer = setTimeout(() => {
      // Sunucu hata veriyorsa bekleme sürer: servis dönünce sayfa kendiliğinden bağlanır.
      if (stateFailures) { startConnectDeadline(); return; }
      if (!connected) fail("Sunucudan ilk anlık görüntü 30 saniye içinde alınamadı (zaman aşımı).", false);
    }, 30000);
  };

  // Gizli sekme sunucuyu 3 saniyede bir yoklamaz; dönünce hemen tazelenir.
  document.addEventListener("visibilitychange", () => {
    if (failed || !wasmReady) return;
    if (document.hidden) {
      clearTimeout(timer);
      clearTimeout(stateTimer);
      return;
    }
    if (lastTickAt) lastTickAt = Date.now(); // bekleme süresi bayatlık sayılmaz
    startConnectDeadline();
    pollState();
  });

  const fullscreenOk = () => document.fullscreenEnabled !== false &&
    !!document.documentElement &&
    typeof document.documentElement.requestFullscreen === "function" &&
    typeof document.exitFullscreen === "function";
  if (full) {
    if (!fullscreenOk()) {
      full.disabled = true;
    } else {
      full.addEventListener("click", () => {
        try {
          const p = document.fullscreenElement
            ? document.exitFullscreen()
            : document.documentElement.requestFullscreen();
          if (p && p.catch) p.catch(() => { full.disabled = true; });
        } catch (_) {
          full.disabled = true;
        }
      });
    }
  }
  document.addEventListener("fullscreenchange", () => {
    focusCanvas();
    setTimeout(focusCanvas, 0);
  });

  document.querySelectorAll("[data-code]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!canvas) return;
      const init = { code: btn.dataset.code, bubbles: true, cancelable: true };
      canvas.dispatchEvent(new KeyboardEvent("keydown", init));
      canvas.dispatchEvent(new KeyboardEvent("keyup", init));
      focusCanvas();
    });
  });

  // ---- Sunucu durumu: gzip Timeline checkpoint -> DecompressionStream -> WASM ----

  let stateEtag = null;
  let stateInFlight = false;
  let stateTimer = 0;
  let stateFailures = 0;
  // Canlılık ETag ile değil, checkpoint içindeki simülasyon tick'i ile ölçülür:
  // taze bir yanıt bile aynı ETag'i taşıyabilir.
  let lastTick = null;
  let lastTickAt = 0;
  let stale = false;

  function checkpointTick(text) {
    try {
      const doc = JSON.parse(text);
      const tick = doc && doc.sim && doc.sim.tick;
      return typeof tick === "number" && isFinite(tick) ? tick : null;
    } catch (_) {
      return null;
    }
  }

  function markStaleIfNeeded() {
    if (!lastTickAt || stale) return;
    const waited = Date.now() - lastTickAt;
    if (waited <= STALE_AFTER_MS) return;
    stale = true;
    stateEtag = null; // sonraki state isteği tam gövde çeker
    setStatus(
      "Checkpoint ilerlemiyor; son anlık görüntü gösteriliyor (" +
      Math.round(waited / 1000) + " sn)", true);
  }

  function noteCheckpoint(text) {
    const tick = checkpointTick(text);
    if (tick === null) {
      markStaleIfNeeded();
      return;
    }
    if (tick !== lastTick) {
      lastTick = tick;
      lastTickAt = Date.now();
      if (stale) {
        stale = false;
        if (connected) {
          if (status) status.hidden = true;
        } else {
          setStatus("Anlık görüntü güncellendi; görüntü hazırlanıyor…");
        }
      }
    }
    markStaleIfNeeded();
  }

  const scheduleState = (delay) => {
    clearTimeout(stateTimer);
    if (failed || document.hidden) return;
    stateTimer = setTimeout(pollState, delay);
  };

  async function readBoundedBody(res, max) {
    const declared = Number(res.headers.get("Content-Length") || "0");
    if (declared > max) throw new Error("durum gövdesi çok büyük (" + declared + " bayt)");
    if (!res.body || typeof res.body.getReader !== "function") {
      const buf = await res.arrayBuffer();
      if (buf.byteLength > max) throw new Error("durum gövdesi çok büyük");
      return new Uint8Array(buf);
    }
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel();
        throw new Error("durum gövdesi sınırı aştı (" + total + " bayt)");
      }
      chunks.push(value);
    }
    const out = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.byteLength; }
    return out;
  }

  async function gunzipBounded(bytes, max) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("Bu tarayıcı gzip açmayı desteklemiyor (DecompressionStream yok)");
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    const reader = stream.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel();
        throw new Error("açılmış durum sınırı aştı (" + total + " bayt)");
      }
      chunks.push(value);
    }
    const out = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.byteLength; }
    return new TextDecoder("utf-8", { fatal: true }).decode(out);
  }

  function applyState(text) {
    const exp = window.wasm_exports;
    const mem = window.wasm_memory;
    if (!exp || !mem || typeof exp.kb_state_apply !== "function" ||
        typeof exp.kb_state_alloc !== "function") {
      throw new Error("WASM köprüsü hazır değil");
    }
    const bytes = new TextEncoder().encode(text);
    if (bytes.byteLength > MAX_STATE_BYTES) throw new Error("durum JSON sınırı aştı");
    const ptr = exp.kb_state_alloc(bytes.byteLength);
    if (!ptr) throw new Error("WASM belleği ayrılamadı");
    new Uint8Array(mem.buffer, ptr, bytes.byteLength).set(bytes);
    const rc = exp.kb_state_apply(ptr, bytes.byteLength);
    if (rc !== 0) throw new Error("WASM checkpoint'i reddetti (kod " + rc + ")");
  }

  function checkConnected() {
    if (connected || failed) return;
    const exp = window.wasm_exports;
    if (exp && typeof exp.kb_view_connected === "function" && exp.kb_view_connected() === 1) {
      connected = true;
      clearTimeout(timer);
      if (canvas) canvas.classList.remove("waiting");
      if (status) status.hidden = true;
      focusCanvas();
      return;
    }
    setTimeout(checkConnected, 100);
  }

  async function pollState() {
    if (failed || stateInFlight || !wasmReady) return;
    stateInFlight = true;
    try {
      const headers = {};
      // Bayat bağlantıda koşullu istek yerine tam gövde iste: aynı ETag
      // taze bir yanıt olabileceği gibi donmuş bir checkpoint da olabilir.
      if (stateEtag && !stale) headers["If-None-Match"] = stateEtag;
      const res = await fetch("./api/state", {
        headers,
        cache: "no-store",
        credentials: "same-origin"
      });
      if (res.status === 304) {
        stateFailures = 0;
        markStaleIfNeeded();
        if (!connected && !stale) {
          setStatus("Durum değişmedi; ilk gerçek anlık görüntü bekleniyor");
        }
        return;
      }
      if (!res.ok) throw new Error("durum isteği başarısız (HTTP " + res.status + ")");
      const gz = await readBoundedBody(res, MAX_STATE_BYTES);
      const json = await gunzipBounded(gz, MAX_STATE_BYTES);
      applyState(json);
      const etag = res.headers.get("ETag");
      if (etag) stateEtag = etag;
      stateFailures = 0;
      noteCheckpoint(json);
      if (!connected && !stale) {
        setStatus("Anlık görüntü alındı; görüntü hazırlanıyor…");
        if (!connectCheckStarted) {
          connectCheckStarted = true;
          checkConnected();
        }
      }
    } catch (e) {
      stateFailures += 1;
      setStatus(
        (connected
          ? "Bağlantı koptu; son görüntü duruyor."
          : "Ortak kasabaya şu an ulaşılamıyor.") +
        "\nKendiliğinden yeniden denenecek. Ayrıntı: " + message(e),
        true
      );
    } finally {
      stateInFlight = false;
      scheduleState(stateFailures ? Math.min(15000, STATE_POLL_MS * stateFailures) : STATE_POLL_MS);
    }
  }

  // ---- Yönetim paneli ----

  const admin = document.getElementById("admin");
  const adminOpen = document.getElementById("admin-open");
  const adminClose = document.getElementById("admin-close");
  const loginSection = document.getElementById("admin-login");
  const loginForm = document.getElementById("admin-login-form");
  const loginStatus = document.getElementById("admin-login-status");
  const passwordInput = document.getElementById("admin-password");
  const panel = document.getElementById("admin-panel");
  const commandStatus = document.getElementById("command-status");
  const weatherForm = document.getElementById("weather-form");
  const immigrateForm = document.getElementById("immigrate-form");
  const membersBox = document.getElementById("members");
  const memberTemplate = document.getElementById("member-template");
  const addMemberBtn = document.getElementById("add-member");
  let commandBusy = false;

  const GENOME_FIELDS = [
    ["generosity", "Cömertlik"],
    ["risk", "Risk"],
    ["patience", "Sabır"],
    ["grudges", "Kin"],
    ["honesty", "Dürüstlük"],
    ["diligence", "Çalışkanlık"],
    ["sociability", "Sosyallik"],
    ["curiosity", "Merak"],
    ["ambition", "Hırs"],
    ["agreeableness", "Uyumluluk"],
    ["devotion", "Bağlılık"],
    ["constitution", "Bünye"],
    ["intellect", "Zekâ"]
  ];

  const setText = (el, text) => { if (el) el.textContent = text; };

  // Dış dünya kasası: göçmen servetinin tek kaynağı (sunucu da aynı sınırı uygular).
  const externalFundAkce = () => {
    const ex = window.wasm_exports;
    if (!ex || typeof ex.kb_external_fund !== "function") return null;
    const cents = Number(ex.kb_external_fund());
    return cents >= 0 ? Math.floor(cents / 10) : null; // 1 akçe = 10 kuruş (KURUS_PER_AKCE)
  };
  const refreshFund = () => {
    const fund = externalFundAkce();
    const input = document.getElementById("house-wealth");
    const hint = document.getElementById("fund-hint");
    if (fund === null) return;
    if (input) input.max = String(fund);
    setText(hint, "Dış dünya kasası: " + fund.toLocaleString("tr-TR") +
      " akçe. Göçmenin parası buradan çıkar; en fazla bu kadar verilebilir (kervan ticaretiyle değişir).");
  };

  // Kasaba yaşarken kasa değişir (göç, kervan); açık panelde sınır güncel kalsın.
  setInterval(() => { if (admin && admin.open) refreshFund(); }, 5000);

  const openAdmin = () => {
    if (!admin) return;
    refreshFund();
    if (typeof admin.showModal === "function") admin.showModal();
    else admin.setAttribute("open", "");
  };
  if (adminOpen && admin) adminOpen.addEventListener("click", openAdmin);
  if (adminClose && admin) {
    adminClose.addEventListener("click", () => {
      if (typeof admin.close === "function") admin.close();
      else admin.removeAttribute("open");
    });
  }

  const postJson = async (url, payload, headers) => {
    const res = await fetch(url, {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, headers || {}),
      body: JSON.stringify(payload),
      credentials: "same-origin",
      cache: "no-store"
    });
    let data = null;
    try { data = await res.json(); } catch (_) { data = null; }
    if (!res.ok) {
      const why = data && (data.error || data.message || data.detail);
      throw new Error((why ? String(why) : "HTTP " + res.status));
    }
    return data || {};
  };

  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!passwordInput) return;
      const password = passwordInput.value;
      passwordInput.value = "";
      setText(loginStatus, "Giriş denetleniyor…");
      try {
        // Parola yalnız bu istekte kullanılır; tarayıcıda saklanmaz.
        await postJson("./api/admin/login", { password });
        if (loginSection) loginSection.hidden = true;
        if (panel) panel.hidden = false;
        setText(loginStatus, "");
        setText(commandStatus, "Yönetici oturumu açıldı.");
      } catch (err) {
        setText(loginStatus, "Giriş başarısız: " + message(err));
      }
    });
  }

  function genomeFieldsFor(member) {
    const box = member.querySelector('[data-field="genome-fields"]');
    if (!box) return;
    for (const [key, label] of GENOME_FIELDS) {
      const wrap = document.createElement("label");
      wrap.className = "genome-row";
      const text = document.createElement("span");
      text.textContent = label;
      const input = document.createElement("input");
      input.type = "range";
      input.min = "0";
      input.max = "1";
      input.step = "0.01";
      input.value = "0.5";
      input.dataset.genome = key;
      const out = document.createElement("output");
      out.textContent = input.value;
      input.addEventListener("input", () => { out.textContent = input.value; });
      wrap.append(text, input, out);
      box.append(wrap);
    }
  }

  function wireMember(member) {
    genomeFieldsFor(member);
    const random = member.querySelector('[data-field="random-genome"]');
    const fields = member.querySelector('[data-field="genome-fields"]');
    const sync = () => {
      if (fields) fields.hidden = !!(random && random.checked);
    };
    if (random) random.addEventListener("change", sync);
    sync();
    const remove = member.querySelector('[data-action="remove-member"]');
    if (remove) {
      remove.addEventListener("click", () => {
        member.remove();
        if (membersBox && !membersBox.querySelector(".member")) addMember();
      });
    }
  }

  function addMember() {
    if (!memberTemplate || !membersBox) return;
    const node = memberTemplate.content.firstElementChild.cloneNode(true);
    membersBox.append(node);
    wireMember(node);
  }
  if (addMemberBtn) addMemberBtn.addEventListener("click", addMember);

  // Gerçek sözleşme alanları: POST {id,seq,status:"queued"},
  // GET {id,status,tick,error}. Uydurma alan adları kabul edilmez.
  function statusLine(data) {
    if (!data || typeof data !== "object") return "Sunucu yanıtı alındı.";
    const raw = data.status;
    if (!raw) return data.error ? "Sunucu: Hata — " + data.error : "Sunucu yanıtı alındı.";
    const map = {
      queued: "Kuyruğa alındı",
      pending: "Bekliyor",
      applied: "Uygulandı",
      rejected: "Reddedildi",
      finished: "Tamamlandı",
      error: "Hata",
      unknown: "Bilinmiyor"
    };
    const label = map[String(raw).toLowerCase()] || String(raw);
    const tick = data.tick != null ? " (tick " + data.tick + ")" : "";
    const extra = data.error || "";
    return "Sunucu: " + label + tick + (extra ? " — " + extra : "");
  }

  function commandId(data) {
    return data && data.id != null ? data.id : null;
  }

  function isFinal(data) {
    const raw = String((data && data.status) || "").toLowerCase();
    return raw === "applied" || raw === "rejected" || raw === "error" ||
      raw === "failed" || raw === "finished";
  }

  async function pollCommand(id) {
    for (let i = 0; i < MAX_COMMAND_POLLS; i += 1) {
      await new Promise((r) => setTimeout(r, 1000));
      try {
        const res = await fetch("./api/admin/commands/" + encodeURIComponent(id), {
          credentials: "same-origin",
          cache: "no-store"
        });
        if (!res.ok) {
          setText(commandStatus, "Komut sonucu alınamadı (HTTP " + res.status + ")");
          return;
        }
        const data = await res.json();
        setText(commandStatus, statusLine(data));
        if (isFinal(data)) return;
      } catch (err) {
        setText(commandStatus, "Komut sonucu alınamadı: " + message(err));
        return;
      }
    }
    setText(commandStatus, "Komut hâlâ kuyrukta olabilir; sonuç zaman aşımına uğradı.");
  }

  async function submitCommand(payload) {
    if (commandBusy) return;
    commandBusy = true;
    setText(commandStatus, "Komut gönderiliyor…");
    try {
      const data = await postJson(
        "./api/admin/commands", payload, { [CSRF_HEADER]: CSRF_VALUE });
      setText(commandStatus, statusLine(data));
      const id = commandId(data);
      if (id != null && !isFinal(data)) pollCommand(String(id));
    } catch (err) {
      setText(commandStatus, "Komut reddedildi: " + message(err));
    } finally {
      commandBusy = false;
    }
  }

  document.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [kind, temp, days] = btn.dataset.preset.split(",");
      const k = document.getElementById("weather-kind");
      const t = document.getElementById("weather-temp");
      const d = document.getElementById("weather-days");
      if (k) k.value = kind;
      if (t) t.value = temp;
      if (d) d.value = days;
      if (weatherForm && typeof weatherForm.requestSubmit === "function") weatherForm.requestSubmit();
    });
  });

  if (weatherForm) {
    weatherForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const kind = document.getElementById("weather-kind");
      const temp = document.getElementById("weather-temp");
      const days = document.getElementById("weather-days");
      submitCommand({
        kind: "weather",
        weather: kind && kind.value ? kind.value : null,
        temperature: Math.trunc(Number(temp ? temp.value : 0)),
        days: Math.trunc(Number(days ? days.value : 0))
      });
    });
  }

  if (immigrateForm) {
    immigrateForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const houseName = document.getElementById("house-name");
      const wealth = document.getElementById("house-wealth");
      const members = [];
      if (membersBox) {
        for (const member of membersBox.querySelectorAll(".member")) {
          const field = (name) => member.querySelector('[data-field="' + name + '"]');
          const random = field("random-genome");
          let genome = null;
          if (!random || !random.checked) {
            genome = {};
            member.querySelectorAll("[data-genome]").forEach((input) => {
              genome[input.dataset.genome] = Number(input.value);
            });
          }
          members.push({
            name: (field("name") && field("name").value || "").trim(),
            age: Math.trunc(Number(field("age") && field("age").value || 0)),
            sex: field("sex") ? field("sex").value : "Female",
            genome
          });
        }
      }
      if (!members.length) {
        setText(commandStatus, "En az bir kişi ekleyin.");
        return;
      }
      const akce = Math.max(0, Math.trunc(Number(wealth && wealth.value || 0)));
      const fund = externalFundAkce();
      if (fund !== null && akce > fund) {
        setText(commandStatus, "Dış dünya kasasında " + fund.toLocaleString("tr-TR") +
          " akçe var; en fazla bu kadar para verilebilir.");
        return;
      }
      submitCommand({
        kind: "immigrate",
        household_name: (houseName && houseName.value || "").trim(),
        wealth_cents: akce * 10,
        members
      });
    });
  }

  // İlk kişi formu: varsayılan olarak rastgele genom ve makul alanlar.
  addMember();

  let webgl = false;
  try {
    const probe = document.createElement("canvas");
    webgl = !!(probe.getContext("webgl2") || probe.getContext("webgl") || probe.getContext("experimental-webgl"));
  } catch (_) {}
  if (!webgl) {
    fail("WebGL bu tarayıcıda kullanılamıyor. Tarayıcıyı güncelleyin, donanım hızlandırmayı açın ve sayfayı yenileyin.", false);
    return;
  }

  if (canvas) canvas.classList.add("waiting");
  setStatus("Oyun dosyası indiriliyor… (yaklaşık 6 MB)");
  try {
    load("kb-view.wasm");
    if (!failed) ready();
  } catch (e) {
    fail(e);
  }
})();
