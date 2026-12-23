'use strict';
const $ = id => document.getElementById(id);
const RATE = 44100, MAX_MB = 300;
let buf = null, peaks = [], ctx = null, src = null, worker = null, loadNo = 0, head = null;

const say = (t, err) => { $('msg').textContent = t; $('msg').className = err ? 'err' : ''; if (err) toast(t); };
// Kurze Töne (unter 10 Sekunden) mit Hundertsteln anzeigen
const fmt = (s, total) => {
  const d = total < 10 ? 2 : 1, f = 10 ** d, n = Math.floor(s * f + 1e-6) / f;
  return Math.floor(n / 60) + ':' + (n % 60).toFixed(d).padStart(d + 3, '0').replace('.', ',');
};

async function load(file) {
  const no = ++loadNo;
  showView('new');
  stop(); cancelEncode();
  buf = null; $('edit').hidden = true;
  if (file.size > MAX_MB * 1048576) return say(`Die Datei ist zu groß (höchstens ${MAX_MB} MB).`, true);
  say('Ton wird gelesen …');
  let decoded;
  try {
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    decoded = await new Off(1, 1, RATE).decodeAudioData(await file.arrayBuffer());
  } catch (e) {
    if (no === loadNo) say('In dieser Datei wurde kein lesbarer Ton gefunden. Probiere MP4, M4A oder WAV.', true);
    return;
  }
  if (no !== loadNo) return;
  buf = decoded;
  for (const k of ['a', 'b']) $(k).max = buf.duration;
  $('a').value = 0; $('b').value = buf.duration;
  $('name').value = file.name.replace(/\.[^.]+$/, '') || 'Ton';
  makePeaks();
  $('edit').hidden = false;
  say(''); draw();
}

function makePeaks() {
  const d = buf.getChannelData(0), n = 120, step = Math.max(1, Math.floor(d.length / n));
  peaks = Array.from({ length: n }, (_, i) => {
    let m = 0;
    for (let j = i * step; j < Math.min(d.length, (i + 1) * step); j += 8) m = Math.max(m, Math.abs(d[j]));
    return m;
  });
  const top = Math.max(...peaks, 0.01);
  peaks = peaks.map(p => p / top);
}

function draw() {
  if (!buf) return;
  const c = $('wave'), r = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
  c.width = w * r; c.height = h * r;
  const g = c.getContext('2d'); g.scale(r, r);
  const css = getComputedStyle(document.documentElement), bw = w / peaks.length;
  peaks.forEach((p, i) => {
    const t = (i + 0.5) / peaks.length * buf.duration, bh = Math.max(2, p * h);
    g.fillStyle = css.getPropertyValue(t >= +$('a').value && t <= +$('b').value ? '--acc' : '--wave');
    g.fillRect(i * bw, (h - bh) / 2, bw * 0.65, bh);
  });
  if (head !== null) {
    g.fillStyle = css.getPropertyValue('--ink');
    g.fillRect(Math.min(w - 3, head / buf.duration * w), 0, 3, h);
  }
  $('aOut').textContent = fmt(+$('a').value, buf.duration);
  $('bOut').textContent = fmt(+$('b').value, buf.duration);
}

function trim(moved) {
  const gap = Math.min(0.2, buf.duration);
  if (+$('b').value - +$('a').value < gap) {
    if (moved === 'a') $('a').value = Math.max(0, +$('b').value - gap);
    else $('b').value = Math.min(buf.duration, +$('a').value + gap);
    if (+$('b').value - +$('a').value < gap) $('b').value = +$('a').value + gap;
  }
  stop(); draw();
}

function stop() {
  if (src) { src.onended = null; try { src.stop(); } catch (e) {} src = null; }
  $('play').textContent = 'Ausschnitt anhören';
  if (head !== null) { head = null; draw(); }
}

async function play() {
  if (src) return stop();
  ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
  src = ctx.createBufferSource();
  src.buffer = buf; src.connect(ctx.destination); src.onended = stop;
  $('play').textContent = 'Stopp';
  const me = src;
  await ctx.resume();
  if (src !== me) return;
  const from = +$('a').value, len = +$('b').value - from, t0 = ctx.currentTime;
  me.start(0, from, len);
  (function step() {
    if (src !== me) return;
    const t = Math.min(len, Math.max(0, ctx.currentTime - t0));
    head = from + t;
    $('play').textContent = `Stopp · ${fmt(t, len)} / ${fmt(len, len)}`;
    draw(); requestAnimationFrame(step);
  })();
}

function cancelEncode() { if (worker) worker.terminate(); worker = null; busy(false); }
function showView(v) {
  $('board').hidden = v !== 'board'; $('new').hidden = v !== 'new';
  $('tabBoard').setAttribute('aria-pressed', v === 'board'); $('tabNew').setAttribute('aria-pressed', v === 'new');
  if (v === 'board') stop(); else draw();
  scrollTo(0, 0);
}
function busy(on) {
  $('prog').hidden = !on; $('prog').value = 0;
  for (const id of ['add', 'save', 'share', 'a', 'b', 'kbps']) $(id).disabled = on;
}

function encode() {
  return new Promise((ok, no) => {
    const from = Math.floor(+$('a').value * RATE), to = Math.ceil(+$('b').value * RATE);
    const ch = [];
    for (let i = 0; i < Math.min(2, buf.numberOfChannels); i++) ch.push(buf.getChannelData(i).slice(from, to));
    busy(true);
    worker = new Worker('encoder.js');
    worker.onerror = () => { cancelEncode(); no(new Error('encoder')); };
    worker.onmessage = e => {
      if (e.data.progress !== undefined) { $('prog').value = e.data.progress; return; }
      cancelEncode();
      const name = $('name').value.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim() || 'Ton';
      ok(new File([e.data.mp3], name + '.mp3', { type: 'audio/mpeg' }));
    };
    worker.postMessage({ ch, rate: RATE, kbps: +$('kbps').value }, ch.map(c => c.buffer));
  });
}

function download(f) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f); a.download = f.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  say(`„${f.name}“ wurde erstellt (${(f.size / 1048576).toFixed(1).replace('.', ',')} MB).`);
}

async function run(mode) {
  stop(); say('MP3 wird erstellt …');
  let f;
  try { f = await encode(); } catch (e) { return say('Die MP3 konnte nicht erstellt werden. Bitte nochmal versuchen.', true); }
  if (mode === 'board') {
    try { await addSound($('name').value.trim() || 'Ton', await f.arrayBuffer()); say(''); showView('board'); }
    catch (e) { say('Der Ton konnte nicht gespeichert werden. Vielleicht ist der Speicher voll.', true); }
    return;
  }
  if (mode === 'save') return download(f);
  try { await navigator.share({ files: [f] }); say(''); }
  catch (e) { if (e.name === 'AbortError') say(''); else download(f); }
}

$('file').onchange = e => { if (e.target.files[0]) load(e.target.files[0]); e.target.value = ''; };
$('a').oninput = () => trim('a');
$('b').oninput = () => trim('b');
$('play').onclick = play;
$('save').onclick = () => run('save');
$('add').onclick = () => run('board');
$('share').onclick = () => run('share');
addEventListener('resize', draw);
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', draw);
addEventListener('dragover', e => { e.preventDefault(); $('pick').classList.add('over'); });
addEventListener('dragleave', () => $('pick').classList.remove('over'));
addEventListener('drop', e => {
  e.preventDefault(); $('pick').classList.remove('over');
  if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]);
});

try { $('share').hidden = !navigator.canShare({ files: [new File([''], 'a.mp3', { type: 'audio/mpeg' })] }); } catch (e) {}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// Über das Android-Teilen-Menü empfangene Datei abholen
(async () => {
  const q = new URLSearchParams(location.search);
  if (!q.has('geteilt')) return;
  history.replaceState(null, '', './');
  try {
    const c = await caches.open('tonfang-geteilt'), r = await c.match('datei');
    if (!r) return say('Beim Teilen kam keine Datei an. Wähle das Video bitte hier aus.', true);
    const name = decodeURIComponent(r.headers.get('X-Name') || 'Ton');
    const blob = await r.blob();
    await c.delete('datei');
    load(new File([blob], name));
  } catch (e) { say('Die geteilte Datei konnte nicht gelesen werden.', true); }
})();
