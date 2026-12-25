// Languages. Every text is written in English in the code; the other languages (src/lang/xx.js) translate it by
// that English text, so a text with no translation simply stays English.
//  - Page text translates itself: every text node and placeholder / title / aria-label is looked up as it appears
//    (a MutationObserver), so texts built by the code later (notices, the lobby, the log) translate too.
//  - Keys with {names} are patterns for texts with something inside them, e.g. "🛡️ {who} chained the monster!".
//    What fills a {name} is translated too when it is a known text (a curse's name, an effect, another pattern).
//    More specific patterns go first in a language file: the first one that fits wins.
//  - The canvas draws its own texts: those call MC.i18n.t().
(function (MC) {
  const KEY = 'monstercam-lang';
  const LANGS = [
    { id: 'en', name: 'English' }, { id: 'ro', name: 'Română' }, { id: 'es', name: 'Español' }, { id: 'pt', name: 'Português' },
    { id: 'de', name: 'Deutsch' }, { id: 'fr', name: 'Français' }, { id: 'it', name: 'Italiano' }, { id: 'tr', name: 'Türkçe' },
  ];
  // Flags as small pictures: Windows shows flag emoji as two letters.
  const s3 = (a, b, c, vertical = true) => vertical
    ? `<rect width="10" height="20" fill="${a}"/><rect x="10" width="10" height="20" fill="${b}"/><rect x="20" width="10" height="20" fill="${c}"/>`
    : `<rect width="30" height="7" fill="${a}"/><rect y="6.67" width="30" height="7" fill="${b}"/><rect y="13.33" width="30" height="6.67" fill="${c}"/>`;
  const FLAGS = {
    en: '<rect width="30" height="20" fill="#012169"/><path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0L30 20M30 0L0 20" stroke="#C8102E" stroke-width="1.6"/><path d="M15 0V20M0 10H30" stroke="#fff" stroke-width="6"/><path d="M15 0V20M0 10H30" stroke="#C8102E" stroke-width="3.4"/>',
    ro: s3('#002B7F', '#FCD116', '#CE1126'),
    es: '<rect width="30" height="20" fill="#AA151B"/><rect y="5" width="30" height="10" fill="#F1BF00"/>',
    pt: '<rect width="30" height="20" fill="#009C3B"/><path d="M15 2.5L27 10L15 17.5L3 10Z" fill="#FFDF00"/><circle cx="15" cy="10" r="4.3" fill="#002776"/>',
    de: s3('#000', '#DD0000', '#FFCE00', false),
    fr: s3('#0055A4', '#fff', '#EF4135'),
    it: s3('#009246', '#fff', '#CE2B37'),
    tr: '<rect width="30" height="20" fill="#E30A17"/><circle cx="11" cy="10" r="5" fill="#fff"/><circle cx="12.3" cy="10" r="4" fill="#E30A17"/><path d="M17.2 10l3.7-1.2-2.3 3.1v-3.8l2.3 3.1z" fill="#fff"/>',
  };
  const flag = (id) => `<svg class="flag" viewBox="0 0 30 20" width="21" height="14" aria-hidden="true">${FLAGS[id] || ''}</svg>`;

  const dict = {}, patterns = {}, missing = new Set();
  const guess = () => {
    const n = (navigator.language || 'en').slice(0, 2).toLowerCase();
    return LANGS.some((l) => l.id === n) ? n : 'en';
  };
  let lang = (() => { try { return localStorage.getItem(KEY) || guess(); } catch (e) { return 'en'; } })();

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let KEYS = [];
  // src/lang/en.js: the English texts, in order. A language file is a list in the same order (or an object).
  function keys(list) { KEYS = list; }
  function add(id, table) {
    if (Array.isArray(table)) {
      if (table.length !== KEYS.length) console.warn(`i18n: ${id} has ${table.length} texts, English has ${KEYS.length}`);
      const o = {}; KEYS.forEach((k, i) => { if (table[i] != null && table[i] !== '') o[k] = table[i]; }); table = o;
    }
    dict[id] = Object.assign(dict[id] || {}, table);
    patterns[id] = Object.keys(dict[id]).filter((k) => /\{\w+\}/.test(k)).map((k) => {
      const names = [];
      const re = new RegExp('^' + k.split(/(\{\w+\})/).map((p) => { const m = p.match(/^\{(\w+)\}$/); if (m) { names.push(m[1]); return '(.+?)'; } return esc(p); }).join('') + '$', 's');
      return { re, names, out: dict[id][k] };
    });
  }
  // One text, in the current language. `vars` fill {names} in the result.
  function t(s, vars) {
    let out = lookup(String(s));
    if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
    return out;
  }
  function lookup(s, depth = 0) {
    if (lang === 'en' || !s) return s;
    const d = dict[lang];
    if (!d) return s;
    const lead = s.match(/^\s*/)[0], trail = s.slice(lead.length).match(/\s*$/)[0], core = s.trim();
    if (!core || !/[A-Za-z]/.test(core)) return s;
    if (d[core] != null) return lead + d[core] + trail;
    for (const p of patterns[lang]) {
      const m = core.match(p.re);
      if (!m) continue;
      const vals = {};
      p.names.forEach((n, i) => { vals[n] = depth < 3 ? lookup(m[i + 1], depth + 1) : m[i + 1]; });
      return lead + p.out.replace(/\{(\w+)\}/g, (x, k) => (k in vals ? vals[k] : x)) + trail;
    }
    // Not found as it is: try without a "·" separator at either end, or without a leading emoji ("🎮 Games").
    if (depth < 3) {
      const sep = core.match(/^(·\s*)?(.*?)(\s*·)?$/s);
      if (sep && (sep[1] || sep[3]) && sep[2]) { const x = lookup(sep[2], depth + 1); if (x !== sep[2]) return lead + (sep[1] || '') + x + (sep[3] || '') + trail; }
      const ic = core.match(/^([^\sA-Za-z0-9]+\s+)(.+)$/s);
      if (ic) { const x = lookup(ic[2], depth + 1); if (x !== ic[2]) return lead + ic[1] + x + trail; }
    }
    if (!depth) missing.add(core); // for finding texts still without a translation (MC.i18n.missing)
    return s;
  }

  // ---------- Page text ----------
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE']);
  const ATTRS = ['placeholder', 'title', 'aria-label'];
  const textMem = new WeakMap(); // text node -> { src, out }
  const attrMem = new WeakMap(); // element -> { attr: { src, out } }
  const skipped = (el) => !el || SKIP.has(el.nodeName) || (el.closest && el.closest('[data-no-i18n],[contenteditable]'));
  function doText(node) {
    if (skipped(node.parentElement)) return;
    const v = node.nodeValue, m = textMem.get(node);
    const src = m && v === m.out ? m.src : v;
    const out = lookup(src);
    textMem.set(node, { src, out });
    if (out !== v) node.nodeValue = out;
  }
  function doAttrs(el) {
    if (skipped(el)) return;
    let mem = attrMem.get(el);
    for (const a of ATTRS) {
      if (!el.hasAttribute(a)) continue;
      const v = el.getAttribute(a), m = mem && mem[a];
      const src = m && v === m.out ? m.src : v;
      const out = lookup(src);
      if (!mem) attrMem.set(el, (mem = {}));
      mem[a] = { src, out };
      if (out !== v) el.setAttribute(a, out);
    }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 11) return;
    if (root.nodeType === 1) { if (skipped(root)) return; doAttrs(root); }
    const tw = (root.ownerDocument || document).createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) n.nodeType === 3 ? doText(n) : doAttrs(n);
  }
  const watched = [];
  // Translate a document now and every change made to it later (the page, and the stream window's document).
  function watch(doc = document) {
    const root = doc.body || doc.documentElement;
    walk(root);
    const mo = new MutationObserver((list) => {
      for (const r of list) {
        if (r.type === 'characterData') doText(r.target);
        else if (r.type === 'attributes') doAttrs(r.target);
        else r.addedNodes.forEach(walk);
      }
    });
    mo.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    watched.push({ doc, root });
    if (doc.title) doc.title = t(doc.title);
  }

  // ---------- The language picker: a flag button with a list ----------
  const CSS = `.langPick{position:relative;display:inline-block}
.langPick>button{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px}
.langPick .flag{border-radius:2px;box-shadow:0 0 0 1px rgba(255,255,255,.25);flex:none}
.langPick ul{position:absolute;right:0;top:calc(100% + 6px);z-index:60;list-style:none;margin:0;padding:6px;min-width:170px;
background:#1a1d24;border:1px solid rgba(255,255,255,.14);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
.langPick li button{display:flex;align-items:center;gap:10px;width:100%;padding:7px 10px;border:0;background:transparent;border-radius:8px;text-align:left;font-size:15px}
.langPick li button:hover,.langPick li button.on{background:rgba(255,255,255,.08)}
.langPick li button.on::after{content:'✓';margin-left:auto;opacity:.8}`;
  function picker() {
    if (!document.getElementById('langPickCss')) {
      const st = document.createElement('style'); st.id = 'langPickCss'; st.textContent = CSS; document.head.appendChild(st);
    }
    const box = document.createElement('div');
    box.className = 'langPick'; box.setAttribute('data-no-i18n', '');
    const render = () => {
      const cur = LANGS.find((l) => l.id === lang) || LANGS[0];
      box.innerHTML = `<button type="button" aria-haspopup="listbox" title="Language">${flag(cur.id)}<span>${cur.id.toUpperCase()}</span> ▾</button>` +
        `<ul role="listbox" hidden>${LANGS.map((l) => `<li><button type="button" role="option" data-lang="${l.id}"${l.id === lang ? ' class="on" aria-selected="true"' : ''}>${flag(l.id)}${l.name}</button></li>`).join('')}</ul>`;
    };
    render();
    box.addEventListener('click', (e) => {
      const pick = e.target.closest('[data-lang]');
      const list = box.querySelector('ul');
      if (pick) { list.hidden = true; set(pick.dataset.lang); return; }
      if (e.target.closest('button')) list.hidden = !list.hidden;
    });
    document.addEventListener('click', (e) => { if (!box.contains(e.target)) { const l = box.querySelector('ul'); if (l) l.hidden = true; } });
    pickers.push(render);
    return box;
  }
  const pickers = [], listeners = [];
  function set(id) {
    if (!LANGS.some((l) => l.id === id)) id = 'en';
    lang = id;
    try { localStorage.setItem(KEY, id); } catch (e) {}
    document.documentElement.lang = id;
    watched.forEach(({ root }) => walk(root));
    pickers.forEach((r) => r());
    listeners.forEach((fn) => fn(id));
  }
  // Pages put the picker in their header; `place` = [element, 'append' | 'before'].
  function mount(el, how = 'append') {
    if (!el) return;
    const p = picker();
    how === 'before' ? el.parentNode.insertBefore(p, el) : el.appendChild(p);
  }

  MC.i18n = {
    LANGS, t, add, keys, watch, mount, set, missing,
    get lang() { return lang; },
    onChange(fn) { listeners.push(fn); },
  };
  document.documentElement.lang = lang;
})(window.MC = window.MC || {});
