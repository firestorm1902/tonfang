'use strict';
/* Soundboard: Speicher, Tasten, Wiedergabe, Benachrichtigung, Teilen */
// Farbschlüssel stehen so in gespeicherten Tönen, angezeigt wird der Farbton (gleiche Helligkeit für alle)
const COLORS = [['Koralle', '#ff8a65', 40], ['Gelb', '#f4c84a', 88], ['Grün', '#7fcf8e', 150], ['Türkis', '#5cc8c8', 200], ['Blau', '#8db8f5', 260], ['Rosa', '#f29ac0', 350]];
const hue = s => (COLORS.find(c => c[1] === s.color) || COLORS[0])[2];
let sounds = [], sorting = false, cur = null, query = '', last = null;
const playing = new Map(), decoded = new Map();

const dbReady = new Promise((ok, no) => {
  const r = indexedDB.open('tonfang', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('toene', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
dbReady.catch(() => {});
async function tx(mode, fn) {
  const db = await dbReady;
  return new Promise((ok, no) => { const t = db.transaction('toene', mode), q = fn(t.objectStore('toene')); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); });
}
const put = s => tx('readwrite', o => o.put(s));
const guard = p => p.catch(() => toast('Die Änderung konnte nicht gespeichert werden.', null, true));

// die bisher am seltensten benutzte Farbe
const freeColor = () => COLORS.map(c => [sounds.filter(s => s.color === c[1]).length, c[1]]).sort((a, b) => a[0] - b[0])[0][1];
async function addSound(name, mp3, dur, credit) {
  const s = { id: Date.now() + '-' + Math.random().toString(36).slice(2, 8), name: name.slice(0, 40), mp3, dur, fav: false, color: freeColor(), pos: sounds.reduce((m, x) => Math.max(m, x.pos), 0) + 1 };
  if (credit) s.credit = credit;
  await put(s); sounds.push(s); render(); toast(`„${s.name}“ ist auf dem Soundboard.`);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
async function changeSound(s, name, mp3, dur) {
  const old = { name: s.name, mp3: s.mp3, dur: s.dur }, now = { name, mp3, dur };
  const set = async v => { await put({ ...s, ...v }); halt(s.id); Object.assign(s, v); decoded.delete(s.id); render(); };
  await set(now); toast(`„${name}“ wurde geändert.`, () => guard(set(old)));
}
/* eigene MP3 lesen und die Leerstellen des Encoders abschneiden */
async function soundBuffer(s) {
  if (decoded.has(s.id)) return decoded.get(s.id);
  const d = await decode(s.mp3.slice(0)), lead = Math.min(LEAD, d.length - 1), n = Math.max(1, Math.min(d.length - lead, s.dur ? Math.round(s.dur * RATE) : d.length));
  const b = new AudioBuffer({ length: n, numberOfChannels: d.numberOfChannels, sampleRate: d.sampleRate });
  for (let c = 0; c < d.numberOfChannels; c++) b.copyToChannel(d.getChannelData(c).subarray(lead, lead + n), c);
  decoded.set(s.id, b); return b;
}

/* ---- Tasten ---- */
const cellsOf = id => document.querySelectorAll(`.cell[data-id="${id}"]`);
const HEART = 'M12 20C6 15.5 3.5 12.5 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2c0 3.5-2.500 6.500-8.500 11z';
function cell(s) {
  const c = el('div', 'cell'), b = el('button', 'pad'), bot = el('span', 'nm', s.name), time = el('span', 'time'), h = el('button', 'ic heart');
  c.dataset.id = s.id; c.style.setProperty('--h', hue(s));
  if (s.name.split(/[\s-]+/).some(w => w.length > 10)) bot.classList.add('lang');
  const low = el('span'); low.style.cssText = 'position:relative;display:block;width:100%'; low.append(time, bot);
  b.append(el('i', 'bar'), swapIcon('play', 'pause'), low);
  h.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><clipPath id="h"><path d="${HEART}"/></clipPath><g clip-path="url(#h)"><rect class="w" width="24" height="24"/></g><path d="${HEART}"/></svg>`;
  h.setAttribute('aria-pressed', !!s.fav); h.setAttribute('aria-label', `„${s.name}“ als Favorit`);
  h.onclick = () => fav(s);
  let t = 0, long = false;
  b.onpointerdown = e => { long = false; const x = e.clientX, y = e.clientY; t = setTimeout(() => { long = true; buzz(20); openEdit(s); }, 500); b.onpointermove = m => { if (Math.hypot(m.clientX - x, m.clientY - y) > 10) clearTimeout(t); }; };
  b.onpointerup = b.onpointercancel = b.onpointerleave = () => clearTimeout(t);
  b.oncontextmenu = e => { e.preventDefault(); clearTimeout(t); if (!long) { long = true; openEdit(s); } };
  b.onclick = () => { if (long) { long = false; return; } toggle(s); };
  c.append(b, h); if (playing.has(s.id) && !playing.get(s.id).paused) c.classList.add('on');
  return c;
}
function render() {
  sounds.sort((a, b) => a.pos - b.pos);
  const hit = sounds.filter(s => s.name.toLowerCase().includes(query)), favs = sounds.filter(s => s.fav), any = sounds.length > 0;
  $('boardSkel').hidden = true; $('empty').hidden = any; $('tools').hidden = view !== 'board' || !any || sorting;
  if (!any && sorting) setSorting(false);
  $('favBox').hidden = !favs.length || !!query || sorting; $('allBox').hidden = !any || sorting; $('listBox').hidden = !sorting;
  $('none').hidden = hit.length > 0; $('noneFree').textContent = `„${$('q').value.trim()}“ in freien Sounds suchen`; $('tip').hidden = !hit.length;
  $('favs').replaceChildren(...favs.map(cell)); $('pads').replaceChildren(...hit.map(cell));
  if (sorting) $('list').replaceChildren(...sounds.map(row));
  odometer($('count'), hit.length); depth(); paint();
}
function fav(s) {
  s.fav = !s.fav; guard(put(s)); buzz(12);
  for (const c of cellsOf(s.id)) { const h = c.lastChild; h.setAttribute('aria-pressed', s.fav); if (s.fav) { h.classList.remove('pop'); void h.offsetWidth; h.classList.add('pop'); } }
  setTimeout(() => { const f = document.activeElement && document.activeElement.closest('.cell'); flip(() => document.querySelectorAll('#pads .cell'), render); if (f) { const c = document.querySelector(`#pads .cell[data-id="${f.dataset.id}"]`); if (c) c.lastChild.focus({ preventScroll: true }); } }, calm() ? 0 : 460);
}
/* Favoritenleiste: Ränder weich, Tasten am Rand kleiner */
function depth() {
  const f = $('favs'); if (!f.clientWidth) return;
  const max = f.scrollWidth - f.clientWidth, r = f.getBoundingClientRect();
  f.style.setProperty('--l', f.scrollLeft > 4 ? '10%' : '0px'); f.style.setProperty('--e', max - f.scrollLeft > 4 ? '10%' : '0px');
  const at = [...f.children].map(c => c.offsetLeft - f.offsetLeft - f.scrollLeft + c.offsetWidth / 2);
  [...f.children].forEach((c, i) => { const out = max > 4 ? Math.max(0, 62 - at[i], at[i] - (r.width - 62)) : 0; c.style.transform = out ? `scale(${Math.max(0.8, 1 - out / 400)})` : ''; });
}
$('favs').addEventListener('scroll', () => requestAnimationFrame(depth), { passive: true });
addEventListener('resize', depth);

/* ---- Wiedergabe mit Pause ---- */
const posOf = p => p.paused || !p.node ? p.off : Math.min(p.len, p.off + ctx.currentTime - p.t0);
async function toggle(s) {
  const p = playing.get(s.id);
  if (p) return p.paused ? resume(s.id) : halt(s.id);
  if (cfg.get('einzeln', '0') === '1') haltAll(true); else for (const [id, q] of playing) if (q.paused) halt(id);
  audio(); stop(); buzz(8);
  const n = { s, node: null, off: 0, t0: 0, len: s.dur || 1, paused: false }; playing.set(s.id, n); last = s; note(); paint();
  try { await ctx.resume(); const b = await soundBuffer(s); if (playing.get(s.id) !== n) return; n.buf = b; n.len = b.duration; if (!n.paused) startNode(n); hintNote(); }
  catch (e) { halt(s.id); toast('Dieser Ton lässt sich nicht abspielen.', null, true); }
}
function startNode(p) {
  const node = p.node = ctx.createBufferSource(); node.buffer = p.buf; node.connect(ctx.destination);
  node.onended = () => { if (p.node === node) halt(p.s.id, true); };
  p.t0 = ctx.currentTime; node.start(0, p.off); paint(); note(); loop();
}
function cutNode(p) { const n = p.node; p.node = null; if (n) try { n.stop(); } catch (e) {} }
function pauseAll() { for (const p of playing.values()) if (!p.paused) { p.off = posOf(p); p.paused = true; cutNode(p); } note(); paint(); }
async function resume(id) {
  audio(); await ctx.resume();
  for (const p of playing.values()) if (p.paused && (!id || p.s.id === id)) { p.paused = false; if (p.buf) startNode(p); }
  note(); paint();
}
function halt(id, ended) { const p = playing.get(id); if (!p) return; playing.delete(id); cutNode(p); note(ended); paint(); }
function haltAll(keep) { for (const [id, p] of [...playing]) { playing.delete(id); cutNode(p); } if (!keep) noteOff(); paint(); }
const front = () => { const a = [...playing.values()]; return a[a.length - 1]; };
let looping = false;
function loop() {
  if (looping) return; looping = true;
  requestAnimationFrame(function f() { paint(); if ([...playing.values()].some(p => p.node)) requestAnimationFrame(f); else looping = false; });
}
function paint() {
  for (const c of document.querySelectorAll('.cell')) {
    const p = playing.get(c.dataset.id), b = c.firstChild; c.classList.toggle('on', !!p && !p.paused);
    const x = p ? posOf(p) : 0; b.firstChild.style.transform = p ? `scaleX(${x / p.len})` : ''; b.lastChild.firstChild.textContent = p ? `${fmt(x, p.len)} / ${fmt(p.len, p.len)}` : '';
  }
  const p = front(), n = $('now'); n.classList.toggle('show', !!p); n.inert = !p; if (!p) return;
  const on = [...playing.values()].some(q => !q.paused), x = posOf(p);
  n.classList.toggle('on', on); $('nowP').setAttribute('aria-label', on ? 'Pause' : 'Weiter');
  $('nowN').textContent = playing.size > 1 ? `${p.s.name} + ${playing.size - 1} weitere` : p.s.name; $('nowT').textContent = `${fmt(x, p.len)} / ${fmt(p.len, p.len)}`; n.firstElementChild.style.transform = `scaleX(${x / p.len})`;
}
const pauseOrGo = () => [...playing.values()].some(p => !p.paused) ? pauseAll() : resume();
$('nowP').onclick = () => { buzz(8); pauseOrGo(); };
$('nowS').onclick = () => { buzz(8); haltAll(); };

/* ---- Benachrichtigungsleiste ----
   Zwei Wege, je nach Einstellung „Zusammen mit anderer Musik“:
   an:  normale Benachrichtigung mit Knöpfen (Service Worker). Sie braucht eine Erlaubnis, lässt andere Musik aber laufen.
   aus: Mediensteuerung des Systems. Android zeigt sie nur für Audio-Elemente ab 5 Sekunden, deshalb läuft ein stiller
        Träger in Schleife mit. Der beansprucht den Ton für sich, Spotify und Co. pausieren dann. */
let carrier = null;
const MS = 'mediaSession' in navigator && 'MediaMetadata' in window;
function silence() {
  const n = 8000 * 10, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i += 2) v.setInt16(44 + i * 2, 1, true);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
const canNotify = 'Notification' in window && 'serviceWorker' in navigator;
const noteOn = () => cfg.get('leiste', '1') === '1' && (!mixing() || (canNotify && Notification.permission === 'granted'));
let noteT = 0, noteKey = '', noteJob = Promise.resolve();
const sw = fn => { noteJob = noteJob.then(async () => { const r = await navigator.serviceWorker.getRegistration(); if (r) await fn(r); }).catch(() => {}); };
const clearNotes = () => sw(async r => { for (const n of await r.getNotifications({ tag: 'tonfang-wiedergabe' })) n.close(); });
function noteMix() {
  const p = front();
  if (!p) { clearTimeout(noteT); noteT = 0; if (noteKey) { noteKey = ''; clearNotes(); } return; }
  // erst nach kurzer Zeit zeigen, damit sehr kurze Töne die Leiste nicht aufblitzen lassen
  if (!noteT && !noteKey) { noteT = setTimeout(() => { noteT = 0; showMix(); }, 500); return; }
  if (noteKey) showMix();
}
function showMix() {
  const p = front(); if (!p || !mixing() || !noteOn()) return;
  const on = [...playing.values()].some(q => !q.paused), title = playing.size > 1 ? `${p.s.name} + ${playing.size - 1} weitere` : p.s.name, key = on + title;
  if (key === noteKey) return; noteKey = key;
  sw(async r => {
    if (noteKey !== key) return;
    await r.showNotification(title, { tag: 'tonfang-wiedergabe', silent: true, body: on ? 'Wird abgespielt' : 'Pausiert', icon: 'icon-192.png', actions: [{ action: on ? 'pause' : 'weiter', title: on ? 'Pause' : 'Weiter' }, { action: 'stopp', title: 'Stopp' }] });
  });
}
function note(ended) {
  if (!noteOn()) return;
  if (mixing()) return noteMix();
  if (!MS) return;
  const p = front(), s = p ? p.s : last; if (!s) return;
  if (!carrier) { if (!p) return; carrier = new Audio(silence()); carrier.loop = true; }
  const on = [...playing.values()].some(q => !q.paused), ms = navigator.mediaSession;
  ms.metadata = new MediaMetadata({ title: s.name, artist: 'Tonfang', artwork: [{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' }] });
  if (on) { if (carrier.paused) carrier.play().catch(() => {}); } else carrier.pause();
  ms.playbackState = on ? 'playing' : 'paused';
  const len = p ? p.len : s.dur || 1;
  try { ms.setPositionState({ duration: len, position: p ? clamp(posOf(p), 0, len) : 0, playbackRate: 1 }); } catch (e) {}
}
function noteOff() {
  clearTimeout(noteT); noteT = 0; if (noteKey) { noteKey = ''; clearNotes(); }
  if (!MS || !carrier) return;
  carrier.pause(); carrier.removeAttribute('src'); carrier.load(); carrier = null; navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none';
}
if (MS) for (const [a, f] of [['play', () => playing.size ? resume() : last && toggle(last)], ['pause', pauseAll], ['stop', () => haltAll()]]) try { navigator.mediaSession.setActionHandler(a, f); } catch (e) {}
if (canNotify) {
  navigator.serviceWorker.addEventListener('message', e => { const a = e.data && e.data.wiedergabe; if (a === 'pause') pauseAll(); if (a === 'weiter') resume(); if (a === 'stopp') haltAll(); });
  clearNotes(); addEventListener('pagehide', () => { if (noteKey) { noteKey = ''; clearNotes(); } });
}
/* Erlaubnis nur auf Wunsch abfragen, nie beim Start */
async function askNote() {
  if (!canNotify) { toast('Dieser Browser kann keine Benachrichtigungen zeigen.', null, true); return false; }
  const p = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (p !== 'granted') toast('Benachrichtigungen sind für Tonfang gesperrt. Erlaube sie in den Einstellungen deines Handys oder Browsers.', null, true);
  return p === 'granted';
}
function drawNote() {
  $('setMix').checked = mixing(); $('setNote').checked = noteOn();
  $('noteInfo').textContent = mixing() ? 'Pause und Stopp als Benachrichtigung. Dafür braucht Tonfang deine Erlaubnis.' : 'Pause und Stopp in der Mediensteuerung deines Handys.';
}
$('setNote').onchange = async e => {
  const on = e.target.checked; buzz(10); cfg.set('leiste', on ? '1' : '0');
  if (on && mixing()) await askNote();
  if (!on) noteOff(); else note();
  drawNote();
};
$('setMix').onchange = e => { buzz(10); noteOff(); cfg.set('mischen', e.target.checked ? '1' : '0'); session(); drawNote(); note(); };
drawNote();
/* einmaliger Hinweis nach dem ersten Abspielen */
function hintNote() {
  if (!mixing() || !canNotify || Notification.permission !== 'default' || cfg.get('leiste', '1') !== '1' || cfg.get('hinweis-leiste', '0') === '1') return;
  cfg.set('hinweis-leiste', '1');
  toast('Pause und Stopp auch in der Benachrichtigungsleiste?', async () => { await askNote(); drawNote(); note(); }, false, 'Erlauben');
}

/* ---- Suche ---- */
function setSearch(on) {
  const b = $('search'); b.classList.toggle('open', on); b.style.setProperty('--sx', -(b.clientWidth - 46) + 'px');
  $('sBtn').setAttribute('aria-expanded', on); $('sBtn').setAttribute('aria-label', on ? 'Suche schließen' : 'Suchen'); $('sBtn').querySelector('use').setAttribute('href', on ? '#i-x' : '#i-search'); $('q').tabIndex = on ? 0 : -1;
  if (on) { $('q').focus(); openLayer('search', () => setSearch(false)); } else { $('q').value = ''; $('q').blur(); if (query) { query = ''; render(); } }
}
$('sBtn').onclick = () => $('search').classList.contains('open') ? closeLayer('search') : setSearch(true);
$('q').oninput = () => { query = $('q').value.trim().toLowerCase(); flip(() => document.querySelectorAll('#pads .cell'), render); };
$('q').onkeydown = e => { if (e.key === 'Escape') { closeLayer('search'); $('sBtn').focus(); } };

/* ---- Bearbeiten-Blatt ---- */
function openEdit(s) {
  cur = s; $('pName').value = s.name;
  $('cols').replaceChildren(...COLORS.map(([n, c, h]) => {
    const i = el('input'); i.type = 'radio'; i.name = 'farbe'; i.setAttribute('aria-label', n); i.checked = c === s.color; i.style.setProperty('--h', h);
    i.onchange = () => { s.color = c; guard(put(s)); buzz(8); render(); }; return i;
  }));
  drawCredit(s.credit); sheet.open(); $('dlgX').focus();
}
function drawCredit(c) {
  $('pCred').hidden = !c; if (!c) return;
  const a = el('a', '', `„${c.t}“`); if (c.src) { a.href = c.src; a.target = '_blank'; a.rel = 'noopener'; }
  $('pCred').replaceChildren('Quelle: ', a, ` von ${c.by}, ${c.lic}.` + (c.must ? ' Nenne den Urheber, wenn du den Ton weitergibst.' : ''));
}
/* Quellenangabe aus fremden Dateien nur in bekannter Form übernehmen */
function readCredit(c) {
  if (!c || typeof c !== 'object') return undefined; const t = (k, n) => typeof c[k] === 'string' ? c[k].slice(0, n) : '', u = k => /^https:\/\//.test(t(k, 500)) ? t(k, 500) : '';
  return { t: t('t', 120), by: t('by', 120), lic: t('lic', 40), url: u('url'), src: u('src'), must: c.must === true };
}
function keepName() { const n = $('pName').value.trim(); if (cur && n && n !== cur.name) { cur.name = n; guard(put(cur)); render(); } }
$('pName').onchange = keepName;
// Das Ereignis kommt verzögert: Ist das Blatt schon wieder offen, gehört cur bereits zum nächsten Ton
$('dlg').onclose = () => { if ($('dlg').open) return; keepName(); cur = null; };
$('cut').onclick = () => { keepName(); const s = cur; closeSheet(); haltAll(); setSorting(false); editSound(s); };
$('pShare').onclick = () => { keepName(); shareFile(mp3File(cur.name, cur.mp3), cur.name, creditText(cur.credit)); };
$('pSave').onclick = () => { keepName(); download(mp3File(cur.name, cur.mp3)); const n = cur.name; closeSheet(); toast(`„${n}.mp3“ wurde gespeichert.`); };
$('del').onclick = () => { const s = cur; closeSheet(); setTimeout(() => remove(s), calm() ? 0 : 180); };

async function remove(s) {
  halt(s.id);
  try { await tx('readwrite', o => o.delete(s.id)); } catch (e) { return toast('Der Ton konnte nicht gelöscht werden.', null, true); }
  const q = sorting ? '#list li' : '#pads .cell';
  await trash(document.querySelector(sorting ? `#list li[data-id="${s.id}"] .front` : `#pads .cell[data-id="${s.id}"]`));
  flip(() => document.querySelectorAll(q), () => { sounds = sounds.filter(x => x !== s); if (last === s) { last = null; if (!playing.size) noteOff(); } render(); });
  toast(`„${s.name}“ gelöscht.`, async () => { await guard(put(s)); if (!sounds.includes(s)) sounds.push(s); flip(() => document.querySelectorAll(q), render); });
}
hold($('wipe'), () => { if (sounds.length) return true; shake($('wipe')); toast('Es gibt keine Töne zum Löschen.'); return false; }, async () => {
  const old = sounds; haltAll();
  try { await tx('readwrite', o => o.clear()); } catch (e) { return toast('Die Töne konnten nicht gelöscht werden.', null, true); }
  const g = el('div', 'grid'); g.style.cssText = 'position:fixed;left:16px;right:16px;top:30vh;margin:auto;max-width:360px'; g.append(...old.slice(0, 6).map(cell)); document.body.append(g);
  await trash(g); g.remove(); sounds = []; last = null; render();
  toast(old.length === 1 ? '1 Ton gelöscht.' : `${old.length} Töne gelöscht.`, async () => { await guard(tx('readwrite', o => { old.forEach(s => o.put(s)); })); sounds = [...old, ...sounds]; render(); });
});

/* ---- Sortieren und Wischen ---- */
function setSorting(on) {
  if (sorting === on) return; sorting = on; $('editDone').hidden = !on;
  if (on) { closeLayer('search'); openLayer('sort', () => setSorting(false)); } else closeLayer('sort', true);
  render();
}
$('editDone').onclick = () => setSorting(false);
onView.push(v => { if (v !== 'board') { closeLayer('search'); setSorting(false); } $('tools').hidden = v !== 'board' || !sounds.length || sorting; if (v === 'board') depth(); });
const OPEN = -150;
function row(s) {
  const li = el('li'), acts = el('div', 'acts'), f = el('div', 'front'), sh = el('button'), del = el('button', 'del'), b = el('button', 'open1'), grip = el('button', 'ic grip');
  li.dataset.id = s.id; li.style.setProperty('--h', hue(s));
  sh.append(icon('share'), 'Teilen'); sh.setAttribute('aria-label', `„${s.name}“ teilen`); sh.onclick = () => shareFile(mp3File(s.name, s.mp3), s.name, creditText(s.credit));
  del.append(icon('trash'), 'Löschen'); del.setAttribute('aria-label', `„${s.name}“ löschen`); del.onclick = () => remove(s);
  acts.append(sh, del); acts.style.visibility = 'hidden';
  b.append(el('i'), el('span', '', s.name)); b.setAttribute('aria-label', `„${s.name}“ bearbeiten`);
  grip.append(icon('grip')); grip.setAttribute('aria-label', `„${s.name}“ verschieben, Pfeil hoch oder runter`);
  f.append(b, grip); li.append(acts, f);
  const sp = new Spring(0, x => { f.style.transform = x ? `translateX(${x}px)` : ''; acts.style.visibility = x < -1 ? '' : 'hidden'; });
  li.shut = () => sp.to(0);
  let moved = false;
  b.onclick = () => { if (moved) return; if (sp.x < -5) return sp.to(0); openEdit(s); };
  b.onkeydown = e => { if (e.key === 'ArrowLeft') { sp.to(OPEN, { done: () => sh.focus() }); } if (e.key === 'ArrowRight') sp.to(0); };
  acts.onkeydown = e => { if (e.key === 'Escape' || e.key === 'ArrowRight') { sp.to(0); b.focus(); } };
  b.onpointerdown = e => {
    if (e.button) return; const x0 = e.clientX, y0 = e.clientY, base = sp.x, tr = tracker(); let on = false; moved = false;
    b.onpointermove = m => {
      const dx = m.clientX - x0;
      if (!on) { if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(m.clientY - y0)) return; on = moved = true; b.setPointerCapture(m.pointerId); for (const o of $('list').children) if (o !== li) o.shut(); }
      tr.add(m.clientX); const x = base + dx; sp.set(x > 0 ? rubber(x) : x < OPEN ? OPEN - rubber(OPEN - x) : x);
    };
    b.onpointerup = b.onpointercancel = () => { b.onpointermove = b.onpointerup = b.onpointercancel = null; if (!on) return; const v = tr.get(); sp.to(sp.x + v * 0.15 < OPEN / 2 ? OPEN : 0, { v, bounce: Math.abs(v) > 300 }); setTimeout(() => { moved = false; }, 0); };
  };
  grip.onpointerdown = e => { if (!e.button) drag(e, li, grip); };
  grip.onkeydown = e => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!d) return; e.preventDefault(); const i = sounds.indexOf(s); if (!sounds[i + d]) return shake(li); const o = [...sounds]; o.splice(i, 1); o.splice(i + d, 0, s); order(o); $('list').children[i + d].querySelector('.grip').focus(); };
  return li;
}
function order(list, animate = true) {
  list.forEach((s, i) => { s.pos = i + 1; }); guard(tx('readwrite', o => { list.forEach(s => o.put(s)); }));
  const q = sorting ? '#list li' : '#pads .cell'; if (animate) flip(() => document.querySelectorAll(q), render); else render();
}
function drag(e, li, grip) {
  const items = [...$('list').children], from = items.indexOf(li), step = li.offsetHeight + 8, y0 = e.clientY + scrollY, tr = tracker();
  let to = from, y = e.clientY, tilt = 0, live = true; items.forEach(o => o.shut()); grip.setPointerCapture(e.pointerId); li.classList.add('lift'); buzz(12);
  if (!calm()) items.forEach(o => { if (o !== li) o.style.transition = 'transform .25s cubic-bezier(.22,1,.36,1)'; });
  const f = () => {
    if (!live) return;
    if (y < 110) scrollBy({ top: -7, behavior: 'instant' }); else if (y > innerHeight - 150) scrollBy({ top: 7, behavior: 'instant' });
    let d = y + scrollY - y0; const lo = -from * step, hi = (items.length - 1 - from) * step; if (d < lo) d = lo - rubber(lo - d); if (d > hi) d = hi + rubber(d - hi);
    tilt += ((calm() ? 0 : clamp(tr.get() / 260, -5, 5)) - tilt) * 0.2; li.style.transform = `translateY(${d}px) rotate(${tilt}deg) scale(${calm() ? 1 : 1.03})`;
    const n = clamp(Math.round(d / step) + from, 0, items.length - 1);
    if (n !== to) { to = n; buzz(5); items.forEach((o, i) => { if (o !== li) o.style.transform = i > from && i <= to ? `translateY(${-step}px)` : i < from && i >= to ? `translateY(${step}px)` : ''; }); }
    requestAnimationFrame(f);
  };
  grip.onpointermove = m => { y = m.clientY; tr.add(y); };
  grip.onpointerup = grip.onpointercancel = () => {
    live = false; grip.onpointermove = grip.onpointerup = grip.onpointercancel = null;
    const end = () => { const l = [...sounds]; l.splice(to, 0, l.splice(from, 1)[0]); if (to !== from) order(l, false); else render(); };
    if (calm()) return end();
    li.animate([{ transform: li.style.transform }, { transform: `translateY(${(to - from) * step}px)` }], { duration: 220, easing: 'cubic-bezier(.34,1.3,.64,1)', fill: 'forwards' }).onfinish = end;
  };
  requestAnimationFrame(f);
}
$('mEdit').onclick = () => { closeMenu(); setSorting(true); };
$('mAz').onclick = () => { closeMenu(); const old = [...sounds]; order([...sounds].sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }))); toast('Nach Namen sortiert.', () => order(old.filter(s => sounds.includes(s)))); };
$('mShare').onclick = () => { closeMenu(); shareBoard(); };

/* ---- Soundboard als Datei: teilen, sichern, einspielen ---- */
const toB64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(new Blob([b])); });
async function boardFile() {
  const parts = ['{"app":"tonfang","version":1,"toene":['];
  for (const [i, s] of sounds.entries()) { const { mp3, ...meta } = s; parts.push((i ? ',' : '') + JSON.stringify({ ...meta, mp3: await toB64(mp3) })); }
  const d = new Date(), p = n => String(n).padStart(2, '0');
  // .txt, weil Android-Browser .json nicht zum Teilen zulassen
  return new File([...parts, ']}'], `tonfang-soundboard-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.txt`, { type: 'text/plain' });
}
const noSounds = b => { if (sounds.length) return false; if (b) shake(b); toast('Es gibt noch keine Töne. Füge zuerst einen über das Plus hinzu.'); return true; };
function parseBoard(text) {
  const j = JSON.parse(text); if (j.app !== 'tonfang' || !Array.isArray(j.toene)) throw 0;
  return j.toene.map(t => {
      if (!/^[\w-]{1,40}$/.test(t.id) || typeof t.name !== 'string') throw 0;
      const mp3 = Uint8Array.from(atob(t.mp3), c => c.charCodeAt(0)).buffer; if (!mp3.byteLength) throw 0;
      return { id: t.id, name: t.name.slice(0, 40) || 'Ton', mp3, dur: +t.dur > 0 ? +t.dur : undefined, fav: t.fav === true, credit: readCredit(t.credit), color: COLORS.some(c => c[1] === t.color) ? t.color : COLORS[0][1], pos: +t.pos || 0 };
    });
}
async function restore(file) {
  let list; try { list = parseBoard(await file.text()); } catch (e) { return toast('Das ist keine lesbare Soundboard-Datei von Tonfang.', null, true); }
  await addList(list);
}
async function addList(list) {
  const have = new Set(sounds.map(s => s.id)), fresh = list.filter(s => !have.has(s.id) && have.add(s.id)).sort((a, b) => a.pos - b.pos), top = sounds.reduce((m, x) => Math.max(m, x.pos), 0);
  fresh.forEach((s, i) => { s.pos = top + i + 1; });
  try { if (fresh.length) await tx('readwrite', o => { fresh.forEach(s => o.put(s)); }); } catch (e) { return toast('Die Töne konnten nicht gespeichert werden. Vielleicht ist der Speicher voll.', null, true); }
  sounds.push(...fresh); showView('board'); render();
  const old = list.length - fresh.length, n = x => x === 1 ? '1 Ton' : x + ' Töne';
  toast(fresh.length ? `${n(fresh.length)} eingespielt${old ? `, ${old} schon vorhanden` : ''}.` : 'Diese Töne sind alle schon auf deinem Soundboard.');
}
$('boardShare').onclick = e => shareBoard(e.currentTarget);
$('bakSave').onclick = async e => { if (noSounds(e.currentTarget)) return; try { download(await boardFile()); toast('Soundboard-Datei wurde gespeichert.'); } catch (x) { toast('Die Datei konnte nicht erstellt werden.', null, true); } };
$('bakLoad').onclick = $('firstLoad').onclick = $('fanLoad').onclick = () => { closeFan(); $('bakFile').click(); };
$('bakFile').onchange = e => { if (e.target.files[0]) restore(e.target.files[0]); e.target.value = ''; };

/* ---- Start ---- */
pill();
const started = (async () => {
  try { sounds = [...await tx('readonly', o => o.getAll()), ...sounds]; } catch (e) { toast('Das Soundboard kann in diesem Browser nicht gespeichert werden.', null, true); }
  render();
  if (!calm()) [...document.querySelectorAll('#pads .cell')].slice(0, 12).forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: Math.min(i, 6) * 50, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
  // Über das Android-Teilen-Menü empfangene Datei abholen
  if (!new URLSearchParams(location.search).has('geteilt')) return;
  history.replaceState(null, '', './');
  try {
    const c = await caches.open('tonfang-geteilt'), r = await c.match('datei');
    if (!r) return toast('Beim Teilen kam keine Datei an. Wähle sie bitte über das Plus aus.', null, true);
    const name = decodeURIComponent(r.headers.get('X-Name') || 'Ton'), blob = await r.blob(); await c.delete('datei'); take(new File([blob], name, { type: blob.type }));
  } catch (e) { toast('Die geteilte Datei konnte nicht gelesen werden.', null, true); }
})();
