(() => {
  "use strict";
  const canvas = document.getElementById("glcanvas");
  const status = document.getElementById("status");
  const full = document.getElementById("full");
  let failed = false, done = false, raf = 0, timer = 0;

  const tips = [
    "İpuçları:",
    "• Sayfayı yenileyip (Ctrl+F5) tekrar deneyin.",
    "• HTTP durum kodunu kontrol edin; dosyalar 200 ile sunulmalı (404/403/500 hata verir).",
    "• .wasm dosyası application/wasm MIME türüyle sunulmalıdır.",
    "• CSP WebAssembly'yi veya wasm isteğini engelliyorsa izin verin (script-src 'wasm-unsafe-eval')."
  ].join("\n");

  const fail = (e, withTips = true) => {
    if (failed) return;
    failed = true;
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    const msg = e && e.message ? e.message : String(e || "Bilinmeyen hata");
    if (status) {
      status.hidden = false;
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

  const ready = () => {
    if (failed || done) return;
    if (!canvas || typeof canvas.onkeydown !== "function") {
      raf = requestAnimationFrame(ready);
      return;
    }
    done = true;
    clearTimeout(timer);
    if (status) status.hidden = true;
    focusCanvas();
  };

  const canFs = document.fullscreenEnabled !== false &&
    !!document.documentElement &&
    typeof document.documentElement.requestFullscreen === "function" &&
    typeof document.exitFullscreen === "function";
  if (full) {
    if (!canFs) {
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

  let webgl = false;
  try {
    const probe = document.createElement("canvas");
    webgl = !!(probe.getContext("webgl2") || probe.getContext("webgl") || probe.getContext("experimental-webgl"));
  } catch (_) {}
  if (!webgl) {
    fail("WebGL bu tarayıcıda kullanılamıyor. Tarayıcıyı güncelleyin, donanım hızlandırmayı açın ve sayfayı yenileyin.", false);
    return;
  }

  timer = setTimeout(() => fail("Oyun 30 saniye içinde yüklenemedi (zaman aşımı)."), 30000);
  try {
    const started = load("kb-view.wasm");
    if (started && started.then) started.then(ready).catch(fail);
    else if (!failed) ready();
  } catch (e) {
    fail(e);
  }
})();
