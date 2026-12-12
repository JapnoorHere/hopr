/*
 * The "Opening" screen between two profiles. Switching reloads the page; this runs before any
 * of Hopsh's code is there, so the page that arrives starts with the very same picture the one
 * that left ended with. A plain script, not a module: modules wait, and a blank window shows.
 */
(() => {
  // Hopsh was called Hopr: what the windows remember gets its new names, once.
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith("hopr.")) continue;
      const now = `hopsh.${key.slice(5)}`;
      if (localStorage.getItem(now) === null)
        localStorage.setItem(now, localStorage.getItem(key).replace(/(^|")hopr/g, "$1hopsh"));
      localStorage.removeItem(key);
    }
  } catch {
    // No storage: there is nothing to rename.
  }

  const TURN_MS = 1100;
  /** Hopsh never came up behind it: show what there is. */
  const GIVE_UP_MS = 12000;

  const make = (tag, style, text) => {
    const el = document.createElement(tag);
    Object.assign(el.style, style);
    if (text) el.textContent = text;
    return el;
  };

  /** Draw it over the window. Gives a function that takes it away. */
  const cover = (to, arriving) => {
    document.getElementById("opening")?.remove();
    const root = make("div", {
      position: "fixed",
      inset: "0",
      zIndex: "300",
      display: "grid",
      placeContent: "center",
      justifyItems: "center",
      gap: "22px",
      color: to.text,
      background: to.bg,
      font: '400 20px "Outfit Variable", "Google Sans Variable", "Segoe UI", system-ui, sans-serif',
      userSelect: "none",
    });
    root.id = "opening";
    root.setAttribute("role", "status");
    root.setAttribute("data-tauri-drag-region", "");
    const picture = make("div", { position: "relative", width: "84px", height: "84px" });
    const face = make(
      "div",
      {
        position: "absolute",
        inset: "10px",
        display: "grid",
        placeItems: "center",
        fontSize: "28px",
        fontWeight: "600",
        color: to.ink,
        background: to.color,
        borderRadius: "50%",
      },
      to.initial,
    );
    const ring = make("div", {
      position: "absolute",
      inset: "0",
      border: `3px solid color-mix(in oklab, ${to.accent} 22%, transparent)`,
      borderTopColor: to.accent,
      borderRadius: "50%",
    });
    picture.append(ring, face);
    root.append(picture, make("div", {}, `Opening ${to.name}`));
    document.body.append(root);
    if (to.motion === "full") {
      // The turn follows the clock, so it carries on where the other page left it.
      const turn = ring.animate([{ rotate: "0deg" }, { rotate: "360deg" }], {
        duration: TURN_MS,
        iterations: Number.POSITIVE_INFINITY,
      });
      turn.currentTime = Date.now() % TURN_MS;
    }
    if (!arriving) root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: to.fade });
    return () => {
      if (!root.isConnected) return;
      root.style.pointerEvents = "none";
      const out = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: to.fade * 1.5 });
      out.onfinish = () => root.remove();
    };
  };

  globalThis.hopshCover = cover;
  try {
    const note = sessionStorage.getItem("hopsh.switched");
    if (!note) return;
    sessionStorage.removeItem("hopsh.switched");
    const to = JSON.parse(note);
    document.documentElement.dataset.switched = "";
    document.documentElement.style.background = to.bg;
    globalThis.hopshArrived = cover(to, true);
    setTimeout(() => globalThis.hopshArrived?.(), GIVE_UP_MS);
  } catch {
    // Without the note this is an ordinary start.
  }
})();
