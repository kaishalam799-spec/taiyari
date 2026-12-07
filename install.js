/* Install helper: shows the right steps for the phone/browser and a one-tap Install button where the browser supports it. */
"use strict";
(() => {
  const $ = (s) => document.querySelector(s);
  const show = (id, on = true) => { $(id).hidden = !on; };
  const ua = navigator.userAgent || "";
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/.test(ua);
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Telegram|Line\/|Snapchat|; wv\)/.test(ua);
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

  if (standalone) { show("#s-installed"); return; }

  if (inApp) {
    show("#s-inapp");
    const a = $("#openChrome");
    if (isAndroid) {
      // Android intent link: opens this same page in Chrome, falling back to the plain URL.
      const u = new URL(location.href);
      a.href = "intent://" + u.host + u.pathname + "#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=" + encodeURIComponent(u.href) + ";end";
    } else {
      a.hidden = true;
    }
  }

  if (isIOS) show("#s-ios");
  else show("#s-android");

  let deferred = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); deferred = e;
    show("#s-button"); show("#s-inapp", false);
  });
  $("#installBtn").addEventListener("click", async () => {
    if (!deferred) return;
    deferred.prompt();
    const { outcome } = await deferred.userChoice;
    deferred = null;
    if (outcome === "accepted") { show("#s-button", false); show("#s-android", false); show("#s-installed"); }
  });
  window.addEventListener("appinstalled", () => { show("#s-button", false); show("#s-android", false); show("#s-installed"); });

  // Chrome only offers the install prompt on pages controlled by the app's service worker scope.
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
