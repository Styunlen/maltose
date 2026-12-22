// Inlined in the public document head, before stylesheets and React.
(() => {
  const root = document.documentElement.dataset;
  const key = root.decorationHint;
  if (!key || document.readyState !== "loading" || window.__maltoseDecorationBoot) return;

  const maxAge = 300000;
  let timer;
  const clear = () => {
    clearTimeout(timer);
    delete root.maltoseDecorationPack;
    delete root.maltoseDecorationPalette;
  };
  const show = (hint) => {
    clear();
    const remaining = hint?.until - Date.now();
    if (
      hint?.packId !== "ice-snow" || !hint.segmentKey ||
      typeof hint.segmentKey !== "string" || !Number.isFinite(hint.until) ||
      remaining <= 0 || remaining > maxAge
    ) return;
    const pref = JSON.parse(localStorage.getItem("maltose:decoration-preference-v1"));
    if (pref?.segmentKey === hint.segmentKey && pref.choice === "off") return;
    root.maltoseDecorationPack = hint.packId;
    root.maltoseDecorationPalette = "on";
    timer = setTimeout(clear, remaining);
  };
  try {
    show(JSON.parse(localStorage.getItem(key)));
  } catch { /* Storage blocked or invalid: wait for the live state. */ }

  const boot = {
    cancel: () => clearTimeout(timer),
    request: fetch("/api/decorations/state", { cache: "no-store", credentials: "same-origin" })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        const received = performance.now();
        // A fast response can beat hydration even on a first visit.
        if (window.__maltoseDecorationBoot === boot && root.decorationHint === key &&
            data?.schemaVersion === 1 && Array.isArray(data.upcoming)) {
          const pack = data.current;
          const end = Math.min(pack?.endsAt ?? Infinity, data.upcoming?.[0]?.at ?? Infinity);
          try {
            show(pack?.settings?.palette === true && {
              packId: pack.packId, segmentKey: pack.segmentKey,
              until: Date.now() + Math.min(maxAge, end - data.serverNow),
            });
          } catch { /* The host can still apply the response without storage. */ }
        }
        return { data, received };
      })
      .catch(() => null),
  };
  window.__maltoseDecorationBoot = boot;
})();
