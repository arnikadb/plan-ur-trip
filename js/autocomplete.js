// Address suggestions under an input, fetched through the Supabase proxy (no Google key in the browser).
// Keyboard: up/down to move, Enter to pick, Esc to close.

const newSession = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

export function attachAutocomplete(input, { fetch, onPick, minChars = 3 }) {
  const box = document.createElement("ul");
  box.className = "ac-list";
  box.setAttribute("role", "listbox");
  box.hidden = true;
  input.parentElement.style.position = "relative";
  input.parentElement.appendChild(box);
  input.setAttribute("autocomplete", "off");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");

  let items = [], active = -1, timer = null, seq = 0, session = newSession();
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const close = () => { box.hidden = true; active = -1; input.setAttribute("aria-expanded", "false"); };
  const render = () => {
    if (!items.length) return close();
    box.innerHTML = items.map((it, i) => `<li role="option" data-i="${i}" class="${i === active ? "on" : ""}"><b>${esc(it.main)}</b><span>${esc(it.secondary)}</span></li>`).join("")
      + `<li class="ac-credit" aria-hidden="true">suggestions by Google</li>`;
    box.hidden = false; input.setAttribute("aria-expanded", "true");
  };
  const pick = (i) => {
    const it = items[i]; if (!it) return;
    input.value = it.text || it.main;
    close(); items = [];
    session = newSession(); // one typing session per pick keeps Google billing per-session
    onPick?.(it);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };

  input.addEventListener("input", (e) => {
    if (e.isTrusted === false) return;
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < minChars) { items = []; return close(); }
    timer = setTimeout(async () => {
      const mine = ++seq;
      try {
        const res = await fetch(q, session);
        if (mine !== seq) return; // a newer keystroke won
        items = res; active = -1; render();
      } catch { items = []; close(); }
    }, 260);
  });
  input.addEventListener("keydown", (e) => {
    if (box.hidden) return;
    if (e.key === "ArrowDown") { e.preventDefault(); active = (active + 1) % items.length; render(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = (active - 1 + items.length) % items.length; render(); }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(active); }
    else if (e.key === "Escape") close();
  });
  box.addEventListener("mousedown", (e) => { const li = e.target.closest("li[data-i]"); if (li) { e.preventDefault(); pick(+li.dataset.i); } });
  input.addEventListener("blur", () => setTimeout(close, 120));
}
