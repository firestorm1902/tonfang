'use strict';
const COLORS = [['Koralle', '#ff8a65'], ['Gelb', '#f4c84a'], ['Grün', '#7fcf8e'], ['Türkis', '#5cc8c8'], ['Blau', '#8db8f5'], ['Rosa', '#f29ac0']];
const calm = matchMedia('(prefers-reduced-motion:reduce)');
let sounds = [], editing = false, cur = null, toastT = 0;
const playing = new Map(), decoded = new Map();

const dbReady = new Promise((ok, no) => {
  const r = indexedDB.open('tonfang', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('toene', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
dbReady.catch(() => {});
async function tx(mode, fn) {
  const db = await dbReady;
  return new Promise((ok, no) => {
    const t = db.transaction('toene', mode), q = fn(t.objectStore('toene'));
    t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error);
  });
}
const put = s => tx('readwrite', o => o.put(s));
const guard = p => p.catch(() => toast('Die Änderung konnte nicht gespeichert werden.'));

async function addSound(name, mp3) {
  const s = {
    id: Date.now() + '-' + Math.random().toString(36).slice(2, 8), name: name.slice(0, 40), mp3,
    color: COLORS[sounds.length % COLORS.length][1], pos: sounds.reduce((m, x) => Math.max(m, x.pos), 0) + 1
  };
  await put(s);
  sounds.push(s); render();
  toast(`„${s.name}“ ist auf dem Soundboard.`);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

function render() {
  sounds.sort((a, b) => a.pos - b.pos);
  $('empty').hidden = sounds.length > 0;
  $('tools').hidden = !sounds.length;
  if (!sounds.length) editing = false;
  $('hint').hidden = !editing;
  $('editMode').textContent = editing ? 'Fertig' : 'Bearbeiten';
  $('editMode').setAttribute('aria-pressed', editing);
  $('pads').className = editing ? 'editing' : '';
  $('pads').replaceChildren(...sounds.map(s => {
    const li = document.createElement('li'), b = document.createElement('button'), bar = document.createElement('i'), t = document.createElement('span'), time = document.createElement('b');
    b.className = 'pad'; b.dataset.id = s.id; b.style.setProperty('--p', s.color);
    t.textContent = s.name; time.className = 'time'; b.append(bar, t, time); li.append(b);
    b.onclick = () => editing ? openEdit(s) : toggle(s);
    if (playing.has(s.id)) b.classList.add('on');
    return li;
  }));
}
const padOf = id => document.querySelector(`.pad[data-id="${id}"]`);

async function toggle(s) {
  if (playing.has(s.id)) return halt(s.id);
  ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
  const p = { node: null, start: 0, len: 1 };
  playing.set(s.id, p); padOf(s.id).classList.add('on');
  try {
    await ctx.resume();
    if (!decoded.has(s.id)) decoded.set(s.id, await ctx.decodeAudioData(s.mp3.slice(0)));
  } catch (e) { halt(s.id); return toast('Dieser Ton lässt sich nicht abspielen.'); }
  if (playing.get(s.id) !== p) return;
  p.node = ctx.createBufferSource(); p.node.buffer = decoded.get(s.id);
  p.node.connect(ctx.destination);
  p.node.onended = () => { if (playing.get(s.id) === p) halt(s.id); };
  p.start = ctx.currentTime; p.len = p.node.buffer.duration; p.node.start();
  if (playing.size === 1) requestAnimationFrame(tick);
}
function halt(id) {
  const p = playing.get(id); playing.delete(id);
  if (p && p.node) try { p.node.stop(); } catch (e) {}
  const b = padOf(id);
  if (b) { b.classList.remove('on'); b.firstChild.style.transform = ''; b.lastChild.textContent = ''; }
}
const haltAll = () => [...playing.keys()].forEach(halt);
function tick() {
  for (const [id, p] of playing) {
    const b = padOf(id);
    if (!b || !p.node) continue;
    const t = Math.min(p.len, Math.max(0, ctx.currentTime - p.start));
    b.firstChild.style.transform = `scaleX(${t / p.len})`;
    b.lastChild.textContent = `${fmt(t, p.len)} / ${fmt(p.len, p.len)}`;
  }
  if (playing.size) requestAnimationFrame(tick);
}

function openEdit(s) {
  cur = s; $('pName').value = s.name;
  $('cols').replaceChildren(...COLORS.map(([n, c]) => {
    const i = document.createElement('input');
    i.type = 'radio'; i.name = 'farbe'; i.setAttribute('aria-label', n); i.checked = c === s.color;
    i.style.setProperty('--p', c);
    i.onchange = () => { s.color = c; guard(put(s)); render(); };
    return i;
  }));
  moveState(); $('dlg').showModal();
}
function moveState() {
  const i = sounds.indexOf(cur);
  $('mvL').disabled = i <= 0; $('mvR').disabled = i === sounds.length - 1;
}
function move(d) {
  const o = sounds[sounds.indexOf(cur) + d];
  if (!o) return;
  [cur.pos, o.pos] = [o.pos, cur.pos];
  guard(tx('readwrite', st => { st.put(cur); st.put(o); }));
  render(); moveState();
}
$('dlg').onclose = () => {
  if (!cur) return;
  const n = $('pName').value.trim();
  if (n && n !== cur.name) { cur.name = n; guard(put(cur)); }
  cur = null; render();
};
$('mvL').onclick = () => move(-1);
$('mvR').onclick = () => move(1);
$('pSave').onclick = () => {
  const name = ($('pName').value.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim() || 'Ton') + '.mp3';
  download(new File([cur.mp3], name, { type: 'audio/mpeg' })); say('');
};
$('del').onclick = async () => {
  const s = cur; cur = null; $('dlg').close(); halt(s.id);
  try { await tx('readwrite', o => o.delete(s.id)); } catch (e) { return toast('Der Ton konnte nicht gelöscht werden.'); }
  await trash(padOf(s.id));
  sounds = sounds.filter(x => x !== s); render();
  toast(`„${s.name}“ gelöscht.`, async () => { await guard(put(s)); if (!sounds.includes(s)) sounds.push(s); render(); });
};

// Mülleimer-Animation: Deckel auf, Taste fliegt hinein, Deckel zu
async function trash(el) {
  if (!el || calm.matches || !el.animate) return;
  const bin = document.createElement('div');
  bin.id = 'bin'; bin.setAttribute('aria-hidden', 'true');
  bin.innerHTML = '<svg viewBox="0 0 64 72" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 24l4 42h32l4-42M26 36v18M38 36v18"/><path class="lid" d="M6 18h52M24 18v-8h16v8"/></svg>';
  document.body.append(bin);
  const r = el.getBoundingClientRect(), x = innerWidth / 2 - (r.left + r.width / 2), y = innerHeight - 128 - (r.top + r.height / 2);
  el.style.zIndex = 6;
  el.animate([
    { transform: 'none', opacity: 1 },
    { transform: `translate(${x * 0.6}px,${y - 90}px) scale(.5) rotate(-12deg)`, opacity: 1, offset: 0.6 },
    { transform: `translate(${x}px,${y}px) scale(.08) rotate(20deg)`, opacity: 0 }
  ], { duration: 420, delay: 180, easing: 'ease-in', fill: 'both' });
  await new Promise(r => setTimeout(r, 900));
  bin.remove();
}

function toast(text, undo) {
  const t = $('toast'), b = t.lastElementChild;
  t.firstElementChild.textContent = text; b.hidden = !undo;
  b.onclick = () => { t.hidden = true; if (undo) undo(); };
  t.hidden = false; clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; }, undo ? 7000 : 3000);
}

// Sicherung: eine JSON-Datei mit allen Tönen (MP3 als Base64)
const toB64 = b => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error);
  r.readAsDataURL(new Blob([b]));
});
async function backupFile() {
  const parts = ['{"app":"tonfang","version":1,"toene":['];
  for (const [i, s] of sounds.entries()) {
    const { mp3, ...meta } = s;
    parts.push((i ? ',' : '') + JSON.stringify({ ...meta, mp3: await toB64(mp3) }));
  }
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return new File([...parts, ']}'], `tonfang-sicherung-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`, { type: 'application/json' });
}
async function restore(file) {
  let list;
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'tonfang' || !Array.isArray(j.toene)) throw 0;
    list = j.toene.map(t => {
      if (!/^[\w-]{1,40}$/.test(t.id) || typeof t.name !== 'string') throw 0;
      const mp3 = Uint8Array.from(atob(t.mp3), c => c.charCodeAt(0)).buffer;
      if (!mp3.byteLength) throw 0;
      return { id: t.id, name: t.name.slice(0, 40) || 'Ton', mp3, fav: t.fav === true, color: COLORS.some(c => c[1] === t.color) ? t.color : COLORS[0][1], pos: +t.pos || 0 };
    });
  } catch (e) { return toast('Das ist keine lesbare Tonfang-Sicherung.', null, true); }
  const have = new Set(sounds.map(s => s.id)), fresh = list.filter(s => !have.has(s.id) && have.add(s.id)).sort((a, b) => a.pos - b.pos);
  const top = sounds.reduce((m, x) => Math.max(m, x.pos), 0);
  fresh.forEach((s, i) => { s.pos = top + i + 1; });
  try { if (fresh.length) await tx('readwrite', o => { fresh.forEach(s => o.put(s)); }); }
  catch (e) { return toast('Die Töne konnten nicht gespeichert werden. Vielleicht ist der Speicher voll.', null, true); }
  sounds.push(...fresh); render();
  const old = list.length - fresh.length, n = x => x === 1 ? '1 Ton' : x + ' Töne';
  toast(fresh.length ? `${n(fresh.length)} eingespielt${old ? `, ${old} schon vorhanden` : ''}.` : 'Alle Töne aus der Sicherung sind schon da.');
}
$('bakSave').onclick = async () => {
  if (!sounds.length) return toast('Es gibt noch keine Töne zum Sichern.');
  try { download(await backupFile()); say(''); toast('Sicherung wurde erstellt.'); }
  catch (e) { toast('Die Sicherung konnte nicht erstellt werden.', null, true); }
};
$('bakLoad').onclick = () => $('bakFile').click();
$('bakFile').onchange = e => { if (e.target.files[0]) restore(e.target.files[0]); e.target.value = ''; };

$('tabBoard').onclick = () => showView('board');
$('tabNew').onclick = $('first').onclick = () => { haltAll(); showView('new'); };
$('stopAll').onclick = haltAll;
$('editMode').onclick = () => { editing = !editing; haltAll(); render(); };

render();
tx('readonly', o => o.getAll()).then(list => {
  sounds = [...list, ...sounds.filter(s => !list.some(x => x.id === s.id))]; render();
  if (sounds.length && !buf && !$('msg').textContent) showView('board');
}).catch(() => toast('Das Soundboard kann in diesem Browser nicht gespeichert werden.'));
