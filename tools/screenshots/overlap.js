function clipRect(rect, el) {
  let r = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  for (let a = el; a && a.nodeType === 1; a = a.parentElement) {
    const st = a.ownerDocument.defaultView.getComputedStyle(a);
    if (st.overflowX !== "visible" || st.overflowY !== "visible") {
      const c = a.getBoundingClientRect();
      r = { left: Math.max(r.left, c.left), right: Math.min(r.right, c.right), top: Math.max(r.top, c.top), bottom: Math.min(r.bottom, c.bottom) };
    }
  }
  return r;
}
function check(doc, width) {
  const found = new Set();
  for (const card of doc.querySelectorAll(".card, .control-panel, .masthead, .section-tabs")) {
    const boxes = [];
    const walker = doc.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue;
      const el = n.parentElement;
      const st = doc.defaultView.getComputedStyle(el);
      if (st.visibility === "hidden" || st.display === "none" || el.closest("svg")) continue;
      const range = doc.createRange(); range.selectNodeContents(n);
      for (const rect of range.getClientRects()) {
        const r = clipRect(rect, el);
        if (r.right - r.left > 1 && r.bottom - r.top > 1) boxes.push({ r, el, text: n.textContent.trim().slice(0, 24) });
      }
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.el === b.el) continue;
      const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (ox > 2 && oy > 2) {
        const title = card.querySelector("h2, .card-title, header")?.textContent.trim().slice(0, 30) || card.className;
        found.add(`${width}px | ${title} | "${a.text}" x "${b.text}"`);
      }
    }
    // text escaping its card
    const c = card.getBoundingClientRect();
    for (const b of boxes) if (b.r.right > c.right + 2 || b.r.left < c.left - 2) found.add(`${width}px | ${card.className} | "${b.text}" outside card`);
  }
  return [...found];
}

setTimeout(async () => {
  const tab = location.hash || "#dashboard";
  let res; try { res = check(document, innerWidth); } catch (e) { res = ["ERROR " + e.stack]; }
  const NL = String.fromCharCode(10);
  const text = `== ${tab} ${innerWidth}px: ${res.length}` + NL + res.join(NL);
  await fetch("/__report?t=" + encodeURIComponent(text));
}, 2500);
