'use strict';
/* Bausteine der Oberfläche: Federn, Meldungen, Vibration, Menüs, Ansichten */
const $ = id => document.getElementById(id);
const calmQ = matchMedia('(prefers-reduced-motion:reduce)'), fine = matchMedia('(hover:hover) and (pointer:fine)');
const calm = () => calmQ.matches;
const wait = ms => new Promise(r => setTimeout(r, ms));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const icon = n => { const t = document.createElement('template'); t.innerHTML = `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`; return t.content.firstChild; };
const swapIcon = (a, b) => { const s = el('span', 'swap'); s.append(icon(a), icon(b)); return s; };

const cfg = {
  get(k, d) { try { return localStorage.getItem('tonfang-' + k) ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('tonfang-' + k, v); } catch (e) {} }
};
const buzz = p => { if (cfg.get('vibration', '1') === '1' && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} };
const BAD = [30, 50, 30];

/* Feder: jederzeit umlenkbar, übernimmt die Geschwindigkeit des Fingers */
class Spring {
  constructor(x, fn) { this.x = x; this.v = 0; this.fn = fn; this.id = 0; }
  set(x) { cancelAnimationFrame(this.id); this.id = 0; this.x = x; this.v = 0; this.fn(x); }
  to(t, { v, bounce = false, done } = {}) {
    this.t = t; this.done = done; if (v !== undefined) this.v = v;
    this.k = 420; this.c = 2 * Math.sqrt(this.k) * (bounce ? 0.72 : 1);
    if (calm()) { this.set(t); if (done) done(); return; }
    if (this.id) return;
    let last = performance.now();
    const step = now => {
      let dt = Math.min(0.064, Math.max(0.001, (now - last) / 1000)); last = now;
      for (; dt > 0; dt -= 0.004) { const h = Math.min(dt, 0.004); this.v += (-this.k * (this.x - this.t) - this.c * this.v) * h; this.x += this.v * h; }
      if (Math.abs(this.x - this.t) < 0.3 && Math.abs(this.v) < 6) { this.x = this.t; this.v = 0; this.id = 0; this.fn(this.x); const d = this.done; this.done = null; if (d) d(); return; }
      this.id = requestAnimationFrame(step); this.fn(this.x);
    };
    this.id = requestAnimationFrame(step);
  }
}
/* Geschwindigkeit der letzten Fingerbewegung in px/s */
function tracker() {
  let p = [];
  return { add(x) { const t = performance.now(); p.push([t, x]); p = p.filter(q => t - q[0] < 90); }, get() { if (p.length < 2 || performance.now() - p[p.length - 1][0] > 80) return 0; const a = p[0], b = p[p.length - 1]; return b[0] === a[0] ? 0 : (b[1] - a[1]) / (b[0] - a[0]) * 1000; } };
}
const rubber = x => x <= 0 ? x : 60 * (1 - 1 / (x * 0.55 / 60 + 1));

/* Elemente gleiten nach einer Änderung an ihren neuen Platz */
function flip(items, change, key = e => e.dataset.id) {
  const old = new Map([...items()].map(e => [key(e), e.getBoundingClientRect()]));
  change();
  if (calm()) return;
  for (const e of items()) {
    const o = old.get(key(e)); if (!o) continue;
    const n = e.getBoundingClientRect(), x = o.left - n.left, y = o.top - n.top;
    if (x || y) e.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.22,1,.36,1)' });
  }
}
function growFrom(e, r) {
  if (calm() || !r || !r.width) return;
  const n = e.getBoundingClientRect();
  e.animate([{ transformOrigin: '0 0', transform: `translate(${r.left - n.left}px,${r.top - n.top}px) scale(${r.width / n.width},${r.height / n.height})`, opacity: 0.4 }, { transformOrigin: '0 0', transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.22,1,.36,1)' });
}
function shake(e) { e.classList.remove('shake'); void e.offsetWidth; e.classList.add('shake'); e.onanimationend = () => e.classList.remove('shake'); buzz(BAD); }

/* Meldungen als Stapel, Antippen klappt ihn auf */
let toasts = [], toastOpen = false;
function toast(text, undo, err, act = 'Rückgängig') {
  const t = el('div', 'toast' + (err ? ' err' : '')); t.append(el('span', '', text));
  if (undo) { const b = el('button', '', act); b.onclick = e => { e.stopPropagation(); drop(t); undo(); }; t.append(b); }
  t.onclick = () => { if (toasts.length > 1) { toastOpen = !toastOpen; layToasts(); } else drop(t); };
  t.style.transform = 'translateY(-24px) scale(.94)'; t.style.opacity = 0;
  $('toasts').append(t); toasts.unshift(t); void t.offsetWidth; layToasts();
  if (toasts.length > 4) drop(toasts[toasts.length - 1]);
  const life = () => toastOpen ? setTimeout(life, 1500) : drop(t);
  setTimeout(life, undo || err ? 7000 : 3200);
  if (err) buzz(BAD);
}
function layToasts() {
  let y = 0;
  toasts.forEach((t, i) => {
    t.style.zIndex = 10 - i;
    t.style.transform = toastOpen ? `translateY(${y}px)` : `translateY(${i * 9}px) scale(${1 - i * 0.05})`;
    t.style.opacity = toastOpen || i < 3 ? 1 : 0; y += t.offsetHeight + 8;
  });
}
function drop(t) {
  if (!toasts.includes(t)) return;
  toasts = toasts.filter(x => x !== t); if (toasts.length < 2) toastOpen = false;
  t.style.transform = 'translateY(-24px) scale(.94)'; t.style.opacity = 0; setTimeout(() => t.remove(), 350); layToasts();
}

/* Mülleimer: Deckel auf, Element fliegt hinein, Deckel zu */
async function trash(e) {
  buzz(15);
  if (!e || calm()) return;
  const r = e.getBoundingClientRect(), g = e.cloneNode(true), bin = el('div');
  bin.id = 'bin'; bin.setAttribute('aria-hidden', 'true');
  bin.innerHTML = '<svg viewBox="0 0 64 72"><path d="M12 24l4 42h32l4-42M26 36v18M38 36v18"/><path class="lid" d="M6 18h52M24 18v-8h16v8"/></svg>';
  g.setAttribute('aria-hidden', 'true'); g.inert = true;
  Object.assign(g.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0, zIndex: 9, pointerEvents: 'none', transform: 'none' });
  document.body.append(bin, g); e.style.opacity = 0;
  const b = { x: innerWidth / 2, y: innerHeight - 140 }, x = b.x - (r.left + r.width / 2), y = b.y - (r.top + r.height / 2), s = Math.min(0.5, 80 / r.width);
  g.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${x * 0.6}px,${y - 90}px) scale(${s}) rotate(-12deg)`, opacity: 1, offset: 0.6 }, { transform: `translate(${x}px,${y}px) scale(.06) rotate(20deg)`, opacity: 0 }], { duration: 420, delay: 160, easing: 'ease-in', fill: 'both' });
  await wait(620); g.remove(); setTimeout(() => bin.remove(), 320);
}

/* Zurück-Geste schließt zuerst Offenes. Reihenfolge: oberstes zuerst */
const layers = [];
let guarded = false;
function openLayer(name, close) {
  closeLayer(name, true); layers.push({ name, close });
  if (!guarded) { history.pushState({ t: 1 }, ''); guarded = true; }
}
function closeLayer(name, silent) { const i = layers.findIndex(l => l.name === name); if (i < 0) return; const [l] = layers.splice(i, 1); if (!silent) l.close(); }
addEventListener('popstate', () => {
  guarded = false; const l = layers.pop(); if (l) l.close();
  if (layers.length) { history.pushState({ t: 1 }, ''); guarded = true; }
});

/* Ansichten und Tab-Leiste */
let view = 'board';
const onView = [];
function showView(v) {
  closeFan(); closeMenu();
  if (v === view) return scrollTo(0, 0);
  const from = view; view = v;
  for (const n of ['board', 'new', 'settings']) $(n).hidden = n !== v;
  $('tabBoard').toggleAttribute('aria-current', v === 'board'); $('tabSet').toggleAttribute('aria-current', v === 'settings');
  $('closeNew').hidden = v !== 'new'; $('tools').hidden = v !== 'board';
  if (v === 'board') closeLayer('view', true); else openLayer('view', () => showView('board'));
  scrollTo({ top: 0, behavior: 'instant' });
  $(v).classList.remove('in'); void $(v).offsetWidth; $(v).classList.add('in');
  pill(true); onView.forEach(f => f(v, from));
}
function pill(move) {
  const t = document.querySelector('#tabs [aria-current]'), p = $('pill');
  p.style.opacity = t ? 1 : 0; if (!t) return;
  const now = p.getBoundingClientRect(), base = $('tabs').getBoundingClientRect(), r = t.getBoundingClientRect();
  p.getAnimations().forEach(a => a.effect.target === p && a instanceof CSSTransition === false && a.cancel());
  p.style.width = r.width + 'px'; p.style.transform = `translateX(${r.left - base.left - 1}px)`;
  if (!move || calm()) return;
  const f = x => x - base.left - 1, at = (l, w) => `translateX(${f(l)}px) scaleX(${w / r.width})`, l = Math.min(now.left, r.left), e = Math.max(now.right, r.right);
  p.animate([{ transform: at(now.left, now.width) }, { transform: at(l, (e - l) * 0.96), offset: 0.4 }, { transform: at(r.left, r.width) }], { duration: 340, easing: 'cubic-bezier(.22,1,.36,1)' });
}
$('tabBoard').onclick = () => showView('board');
$('tabSet').onclick = () => showView('settings');
$('closeNew').onclick = () => showView('board');
addEventListener('resize', () => pill());

/* Plus-Menü */
function openFan() {
  document.body.classList.add('fan'); $('fan').inert = false; $('plus').setAttribute('aria-expanded', 'true'); $('plus').setAttribute('aria-label', 'Schließen'); buzz(8);
  openLayer('fan', shutFan);
}
function shutFan() { document.body.classList.remove('fan'); $('fan').inert = true; $('plus').setAttribute('aria-expanded', 'false'); $('plus').setAttribute('aria-label', 'Hinzufügen'); }
const closeFan = () => closeLayer('fan');
$('plus').onclick = () => $('plus').getAttribute('aria-expanded') === 'true' ? closeFan() : openFan();
$('fanBg').onclick = closeFan;

/* Menü aus dem Knopf heraus */
let menuAnim = null;
const menuItems = () => [...$('menu').children];
function openMenu() {
  const r = $('more').getBoundingClientRect(), m = $('menu'); m.hidden = false;
  m.style.top = r.bottom + scrollY + 4 + 'px'; m.style.right = document.documentElement.clientWidth - r.right + 'px';
  $('more').setAttribute('aria-expanded', 'true'); menuMove(1); menuItems()[0].focus({ preventScroll: true }); openLayer('menu', shutMenu);
}
function menuMove(d, done) {
  const m = $('menu');
  if (calm()) { if (done) done(); return; }
  if (!menuAnim) menuAnim = m.animate([{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' });
  menuAnim.playbackRate = d * (d < 0 ? 1.5 : 1); menuAnim.onfinish = done || null; menuAnim.play();
}
function shutMenu() { $('more').setAttribute('aria-expanded', 'false'); menuMove(-1, () => { $('menu').hidden = true; }); }
const closeMenu = () => closeLayer('menu');
$('more').onclick = () => $('more').getAttribute('aria-expanded') === 'true' ? closeMenu() : openMenu();
$('menu').onkeydown = e => {
  const a = menuItems(), i = a.indexOf(document.activeElement), d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (d) { e.preventDefault(); a[(i + d + a.length) % a.length].focus(); }
  if (e.key === 'Tab') closeMenu();
};
addEventListener('pointerdown', e => { if (!e.target.closest('#menu,#more')) closeMenu(); });
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (layers.some(l => l.name === 'menu')) { closeMenu(); $('more').focus(); } else if (layers.some(l => l.name === 'fan')) { closeFan(); $('plus').focus(); }
});

/* Blatt von unten: hängt am Finger, federt zurück, Hintergrund weicht nach hinten */
/* Bildschirmtastatur: Höhe als --kb bereitstellen, damit Fenster darüber bleiben */
let kbH = 0;
if (window.visualViewport) {
  const vv = visualViewport, f = () => { const k = vv.scale > 1.05 ? 0 : Math.round(innerHeight - vv.height - vv.offsetTop); kbH = k > 80 ? k : 0; document.documentElement.style.setProperty('--kb', kbH + 'px'); };
  vv.addEventListener('resize', f); vv.addEventListener('scroll', f);
}
function makeSheet(d, g, name) {
  let h = 1;
  const s = new Spring(0, y => {
    const k = clamp(1 - y / h, 0, 1);
    d.style.transform = y ? `translateY(${y}px)` : 'none'; d.style.setProperty('--bd', k * 0.5);
    $('app').style.transform = k && !calm() ? `scale(${1 - k * 0.05})` : ''; $('app').style.opacity = 1 - k * 0.15;
  });
  const shut = v => { h = Math.max(h, d.offsetHeight + kbH + 20); s.to(h, { v, done: () => d.close() }); };
  const close = () => closeLayer(name);
  d.oncancel = e => { e.preventDefault(); close(); };
  d.onclick = e => { if (e.target === d && e.clientY < d.getBoundingClientRect().top) close(); };
  g.onpointerdown = e => {
    if (e.target.closest('button')) return;
    const y0 = e.clientY - s.x, tr = tracker(); g.setPointerCapture(e.pointerId); s.set(s.x);
    g.onpointermove = m => { const y = m.clientY - y0; tr.add(m.clientY); s.set(y < 0 ? -rubber(-y) : y); };
    g.onpointerup = g.onpointercancel = () => {
      g.onpointermove = g.onpointerup = g.onpointercancel = null; const v = tr.get();
      if (s.x + v * 0.18 > h * 0.45) { closeLayer(name, true); shut(v); } else s.to(0, { v, bounce: Math.abs(v) > 300 });
    };
  };
  return { close, open() { if (!d.open) d.showModal(); h = d.offsetHeight + 20; if (!s.id) s.set(h); s.to(0); openLayer(name, () => shut()); } };
}
const sheet = makeSheet($('dlg'), $('grab'), 'sheet');
const closeSheet = () => sheet.close();
$('dlgX').onclick = closeSheet;

/* Ziffern rollen einzeln */
function odometer(box, n) {
  const s = String(n); box.setAttribute('role', 'img'); box.setAttribute('aria-label', s);
  while (box.children.length > s.length) box.firstChild.remove();
  while (box.children.length < s.length) { const i = el('i'); for (let d = 0; d < 10; d++) i.append(el('b', '', d)); box.prepend(i); }
  void box.offsetWidth; [...s].forEach((d, i) => { box.children[i].style.transform = `translateY(${-d * 10}%)`; });
}
/* Überschrift entschlüsselt sich beim Start */
(() => {
  const t = $('title').firstChild, w = 'Tonfang', c = 'aefgmnortux'; if (calm()) return;
  let f = 0; const id = setInterval(() => { const k = Math.floor(f++ / 3); t.textContent = w.slice(0, k) + [...w.slice(k)].map(() => c[Math.random() * c.length | 0]).join(''); if (k >= w.length) { clearInterval(id); t.textContent = w; } }, 28);
})();

/* Scrollen: kompakte Kopfzeile, Nach-oben-Knopf, Einblenden */
new IntersectionObserver(([e]) => $('head').classList.toggle('stuck', !e.isIntersecting)).observe($('top'));
let scrollQ = false;
addEventListener('scroll', () => {
  if (scrollQ) return; scrollQ = true;
  requestAnimationFrame(() => {
    scrollQ = false; const on = scrollY > innerHeight * 0.8, m = document.documentElement.scrollHeight - innerHeight;
    $('toTop').classList.toggle('show', on); $('toTop').tabIndex = on ? 0 : -1; $('toTop').style.setProperty('--sp', 1 - (m > 0 ? clamp(scrollY / m, 0, 1) : 0));
  });
}, { passive: true });
$('toTop').onclick = () => { scrollTo(0, 0); $('top').focus({ preventScroll: true }); };
const revs = new IntersectionObserver(l => l.forEach(e => { if (e.isIntersecting) { e.target.classList.add('seen'); revs.unobserve(e.target); } }), { threshold: 0.1 });
document.querySelectorAll('.rev').forEach(e => revs.observe(e));

/* Maus: magnetische Hauptknöpfe, Lichtkegel, kippende Tasten. Ein Listener für alles */
let mouse = null, tilted = null;
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || !fine.matches || calm()) return;
  const first = !mouse; mouse = e;
  if (first) requestAnimationFrame(() => {
    const m = mouse; mouse = null;
    for (const b of document.querySelectorAll('.magnet')) {
      const r = b.getBoundingClientRect(); if (!r.width) continue;
      const dx = Math.max(r.left - m.clientX, 0, m.clientX - r.right), dy = Math.max(r.top - m.clientY, 0, m.clientY - r.bottom), near = Math.hypot(dx, dy) < 80;
      const x = near ? clamp((m.clientX - r.left - r.width / 2) * 0.05, -12, 12) : 0, y = near ? clamp((m.clientY - r.top - r.height / 2) * 0.2, -12, 12) : 0;
      b.style.translate = near ? `${x}px ${y}px` : ''; b.querySelector('.lbl').style.translate = near ? `${x / 2}px ${y / 2}px` : '';
    }
    const k = $('pick').getBoundingClientRect(); $('pick').style.setProperty('--x', m.clientX - k.left + 'px'); $('pick').style.setProperty('--y', m.clientY - k.top + 'px');
    const p = m.target.closest && m.target.closest('.pad'); if (tilted && tilted !== p) tilted.style.transform = ''; tilted = p;
    if (p) { const r = p.getBoundingClientRect(); p.style.transform = `perspective(600px) rotateX(${((m.clientY - r.top) / r.height - 0.5) * -8}deg) rotateY(${((m.clientX - r.left) / r.width - 0.5) * 8}deg)`; }
  });
});

/* Einstellungen */
const setSwitch = (id, key, d, fn) => { $(id).checked = cfg.get(key, d) === '1'; $(id).onchange = e => { cfg.set(key, e.target.checked ? '1' : '0'); buzz(10); if (fn) fn(e.target.checked); }; };
setSwitch('setHap', 'vibration', '1');
setSwitch('setSolo', 'einzeln', '0');
$('setDark').checked = document.documentElement.dataset.theme === 'dark';
$('setDark').onchange = e => {
  const t = e.target.checked ? 'dark' : 'light', r = e.target.nextElementSibling.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const go = () => { document.documentElement.dataset.theme = t; }; cfg.set('design', t); buzz(10);
  if (!document.startViewTransition || calm()) return go();
  document.startViewTransition(go).ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px at ${x}px ${y}px)`] }, { duration: 480, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
};
$('copy').onclick = async () => {
  const l = $('copy').firstElementChild, old = 'Link zur App kopieren';
  try { await navigator.clipboard.writeText(location.origin + location.pathname); l.textContent = 'Kopiert ✓'; buzz(10); setTimeout(() => { l.textContent = old; }, 1600); }
  catch (e) { toast('Der Link konnte nicht kopiert werden.', null, true); }
};

/* Halten zum Bestätigen, Loslassen lässt die Füllung zurücklaufen */
function hold(b, ready, fire) {
  let p = 0, d = 0, id = 0, last = 0;
  const step = n => {
    const dt = (n - last) / 1000; last = n; p = clamp(p + (d > 0 ? dt / 1.2 : -dt / 0.3), 0, 1); b.firstElementChild.style.transform = `scaleX(${p})`;
    if (p >= 1) { p = 0; d = 0; id = 0; b.firstElementChild.style.transform = ''; buzz([20, 40, 20]); return fire(); }
    id = d > 0 || p > 0 ? requestAnimationFrame(step) : 0;
  };
  const go = x => { if (x > 0 && !ready()) return; d = x; if (!id) { last = performance.now(); id = requestAnimationFrame(step); } };
  b.onpointerdown = e => { b.setPointerCapture(e.pointerId); go(1); }; b.onpointerup = b.onpointercancel = b.onblur = () => go(-1);
  b.onkeydown = e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); go(1); } }; b.onkeyup = () => go(-1); b.oncontextmenu = e => e.preventDefault();
}
