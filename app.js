'use strict';
/* Neuer Ton und Bearbeiten: Datei lesen, zuschneiden, als MP3 ausgeben */
const RATE = 44100, MAX_MB = 300;
// lamejs setzt 1105 leere Abtastwerte an den Anfang, die werden beim Lesen eigener MP3s abgeschnitten
const LEAD = 1105;
let buf = null, peaks = [], ctx = null, src = null, gain = null, worker = null, loadNo = 0, head = null, editing = null, wasA = 0, wasB = 0, credit = null;

const say = (t, err) => { $('msg').textContent = t; $('msg').className = err ? 'err' : ''; if (err) { toast(t, null, true); shake($('msg')); } };
const fmt = (s, total) => {
  const d = total < 10 ? 2 : 1, f = 10 ** d, n = Math.floor(s * f + 1e-6) / f;
  return Math.floor(n / 60) + ':' + (n % 60).toFixed(d).padStart(d + 3, '0').replace('.', ',');
};
const cleanName = n => n.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim() || 'Ton';
const mp3File = (name, data) => new File([data], cleanName(name) + '.mp3', { type: 'audio/mpeg' });
const mixing = () => cfg.get('mischen', '1') === '1';
// iPhone: „ambient“ mischt sich mit anderer Musik, „playback“ pausiert sie. Android mischt Web Audio von selbst
const session = () => { try { if (navigator.audioSession) navigator.audioSession.type = mixing() ? 'ambient' : 'playback'; } catch (e) {} };
const audio = () => { session(); return ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); };
const decode = data => new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, RATE).decodeAudioData(data);

function resetNew() {
  ++loadNo; stop(); cancelEncode(); buf = null; editing = null; credit = null; say('');
  for (const id of ['edit', 'skel', 'outRow', 'addCopy']) $(id).hidden = true;
  $('pick').hidden = false; $('add').setAttribute('aria-disabled', 'true'); label('Aufs Soundboard');
}
const label = t => { $('add').querySelector('.lbl').textContent = t; };

async function load(file, from) {
  resetNew(); showView('new'); const no = loadNo;
  if (file.size > MAX_MB * 1048576) return say(`Die Datei ist zu groß (höchstens ${MAX_MB} MB).`, true);
  $('skel').hidden = false;
  let d;
  try { d = await decode(await file.arrayBuffer()); }
  catch (e) { if (no === loadNo) { $('skel').hidden = true; say('In dieser Datei wurde kein lesbarer Ton gefunden. Probiere MP4, M4A oder WAV.', true); } return; }
  if (no === loadNo) { credit = from || null; ready(d, file.name.replace(/\.[^.]+$/, '') || 'Ton'); }
}
async function editSound(s) {
  resetNew(); editing = s; $('pick').hidden = true; showView('new'); $('skel').hidden = false; const no = loadNo;
  try { const d = await soundBuffer(s); if (no === loadNo) { ready(d, s.name); $('addCopy').hidden = false; label('Änderungen speichern'); } }
  catch (e) { if (no === loadNo) { $('skel').hidden = true; say('Dieser Ton lässt sich nicht öffnen.', true); } }
}
function ready(d, name) {
  buf = d;
  for (const k of ['a', 'b']) $(k).max = buf.duration;
  $('a').value = 0; $('b').value = buf.duration; $('vol').value = 100; $('name').value = name.slice(0, 40);
  wasA = +$('a').value; wasB = +$('b').value;
  makePeaks(); $('skel').hidden = true; $('edit').hidden = $('outRow').hidden = false;
  $('edit').classList.remove('in'); void $('edit').offsetWidth; $('edit').classList.add('in');
  $('add').removeAttribute('aria-disabled'); say(''); draw();
}
function makePeaks() {
  const d = buf.getChannelData(0), n = 120, step = Math.max(1, Math.floor(d.length / n));
  peaks = Array.from({ length: n }, (_, i) => { let m = 0; for (let j = i * step; j < Math.min(d.length, (i + 1) * step); j += 8) m = Math.max(m, Math.abs(d[j])); return m; });
  const top = Math.max(...peaks, 0.01); peaks = peaks.map(p => p / top);
}
function draw() {
  if (!buf || $('edit').hidden || view !== 'new') return;
  const c = $('wave'), r = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight; if (!w) return;
  c.width = w * r; c.height = h * r;
  const g = c.getContext('2d'); g.scale(r, r);
  const css = getComputedStyle(document.documentElement), bw = w / peaks.length, on = css.getPropertyValue('--accline').trim(), off = css.getPropertyValue('--wave').trim(), v = Math.min(1, $('vol').value / 100);
  peaks.forEach((p, i) => {
    const t = (i + 0.5) / peaks.length * buf.duration, bh = Math.max(2, p * h * v);
    g.fillStyle = t >= +$('a').value && t <= +$('b').value ? on : off; g.fillRect(i * bw, (h - bh) / 2, bw * 0.65, bh);
  });
  if (head !== null) { g.fillStyle = css.getPropertyValue('--ink').trim(); g.fillRect(Math.min(w - 3, head / buf.duration * w), 0, 3, h); }
  $('aOut').textContent = fmt(+$('a').value, buf.duration); $('bOut').textContent = fmt(+$('b').value, buf.duration); $('volOut').textContent = $('vol').value + ' %';
}
function trim(moved) {
  const gap = Math.min(0.1, buf.duration);
  if (+$('b').value - +$('a').value < gap) {
    if (moved === 'a') $('a').value = Math.max(0, +$('b').value - gap); else $('b').value = Math.min(buf.duration, +$('a').value + gap);
    if (+$('b').value - +$('a').value < gap) $('b').value = +$('a').value + gap;
  }
  stop(); draw();
}
function stop() {
  if (src) { src.onended = null; try { src.stop(); } catch (e) {} src = null; }
  $('playT').textContent = 'Ausschnitt anhören'; $('play').classList.remove('on');
  if (head !== null) { head = null; draw(); }
}
async function play() {
  if (src) return stop();
  audio(); haltAll();
  const me = src = ctx.createBufferSource(); gain = ctx.createGain(); gain.gain.value = $('vol').value / 100;
  me.buffer = buf; me.connect(gain).connect(ctx.destination); me.onended = stop; $('play').classList.add('on');
  await ctx.resume(); if (src !== me) return;
  const from = +$('a').value, len = +$('b').value - from, t0 = ctx.currentTime; me.start(0, from, len);
  (function step() {
    if (src !== me) return; const t = clamp(ctx.currentTime - t0, 0, len); head = from + t;
    $('playT').textContent = `Stopp · ${fmt(t, len)} / ${fmt(len, len)}`; draw(); requestAnimationFrame(step);
  })();
}

function cancelEncode() { if (worker) worker.terminate(); worker = null; busy(false); }
function busy(on) {
  for (const id of ['a', 'b', 'vol', 'kbps']) $(id).disabled = on;
  if (!on) $('add').querySelector('.fill').style.transform = '';
}
function encode() {
  return new Promise((ok, no) => {
    const from = Math.floor(+$('a').value * RATE), to = Math.min(buf.length, Math.ceil(+$('b').value * RATE)), ch = [];
    for (let i = 0; i < Math.min(2, buf.numberOfChannels); i++) ch.push(buf.getChannelData(i).slice(from, to));
    const dur = ch[0].length / RATE;
    busy(true); worker = new Worker('encoder.js?v=2.4.1');
    worker.onerror = () => { cancelEncode(); no(new Error('encoder')); };
    worker.onmessage = e => {
      if (e.data.progress !== undefined) { $('add').querySelector('.fill').style.transform = `scaleX(${e.data.progress})`; return; }
      cancelEncode(); ok({ mp3: e.data.mp3, dur });
    };
    worker.postMessage({ ch, rate: RATE, kbps: +$('kbps').value, gain: $('vol').value / 100 }, ch.map(c => c.buffer));
  });
}
function download(f) {
  const a = el('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
/* Quellenangabe für Töne, deren Urheber genannt werden muss */
const creditText = c => c && c.must ? `„${c.t}“ von ${c.by}, ${c.lic}${c.url ? ' (' + c.url + ')' : ''}, bearbeitet. Quelle: ${c.src}` : '';
async function shareFile(f, text, note) {
  let can = false; try { can = navigator.canShare({ files: [f] }); } catch (e) {}
  if (!can) { download(f); return toast('Teilen geht in diesem Browser nicht. Die Datei wurde stattdessen gespeichert.'); }
  try { await navigator.share(note ? { files: [f], title: text, text: note } : { files: [f], title: text }); }
  catch (e) { if (e.name !== 'AbortError') { download(f); toast('Teilen hat nicht geklappt. Die Datei wurde stattdessen gespeichert.', null, true); } }
}

/* ein Lauf für alle Knöpfe: Ladezustand, dann Haken */
let running = false;
async function run(mode, btn) {
  if (running) return;
  if (!buf) { shake($('add')); return toast('Wähle zuerst ein Video oder eine Audiodatei aus.'); }
  const name = $('name').value.trim(); if (!name) { shake($('name')); $('name').focus(); return toast('Gib dem Ton noch einen Namen.', null, true); }
  running = true; stop(); btn.dataset.s = 'load'; const no = loadNo, target = editing;
  try {
    const same = target && +$('a').value === wasA && +$('b').value === wasB && $('vol').value === '100';
    const r = same ? { mp3: new Blob([target.mp3]), dur: target.dur } : await encode();
    if (no !== loadNo) return;
    if (mode === 'save') { download(mp3File(name, r.mp3)); toast(`„${cleanName(name)}.mp3“ wurde gespeichert.`); }
    if (mode === 'share') { btn.dataset.s = ''; return await shareFile(mp3File(name, r.mp3), name, creditText((target && target.credit) || credit)); }
    if (mode === 'board') { const data = await r.mp3.arrayBuffer(); if (target) await changeSound(target, name, data, r.dur); else await addSound(name, data, r.dur, credit); }
    if (mode === 'copy') await addSound(name === target.name ? (name + ' (Kopie)').slice(0, 40) : name, await r.mp3.arrayBuffer(), r.dur, target.credit);
    btn.dataset.s = 'done'; buzz(15); await wait(calm() ? 200 : 650);
    if ((mode === 'board' || mode === 'copy') && no === loadNo) showView('board');
  } catch (e) { say(mode === 'save' || mode === 'share' ? 'Die MP3 konnte nicht erstellt werden. Bitte nochmal versuchen.' : 'Der Ton konnte nicht gespeichert werden. Vielleicht ist der Speicher voll.', true); }
  finally { running = false; btn.dataset.s = ''; }
}
const pickFile = from => { const r = from && from.getBoundingClientRect(); resetNew(); showView('new'); growFrom($('pick'), r); setTimeout(() => $('file').click(), calm() ? 0 : 260); };

onView.push((v, from) => { if (from === 'new') resetNew(); });
$('file').onchange = e => { if (e.target.files[0]) load(e.target.files[0]); e.target.value = ''; };
$('fanNew').onclick = e => pickFile(e.currentTarget);
$('first').onclick = e => pickFile(e.currentTarget);
$('a').oninput = () => trim('a');
$('b').oninput = () => trim('b');
$('vol').oninput = () => { if (src) gain.gain.value = $('vol').value / 100; draw(); };
$('play').onclick = play;
$('add').onclick = () => run('board', $('add'));
$('addCopy').onclick = () => run('copy', $('addCopy'));
$('save').onclick = () => run('save', $('save'));
$('share').onclick = () => run('share', $('share'));
addEventListener('resize', draw);
new MutationObserver(draw).observe(document.documentElement, { attributeFilter: ['data-theme'] });
addEventListener('dragover', e => { if (![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); $('pick').classList.add('over'); });
addEventListener('dragleave', () => $('pick').classList.remove('over'));
addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (!f) return; e.preventDefault(); $('pick').classList.remove('over'); take(f); });
const take = f => /\.(json|txt)$/i.test(f.name) || /json|^text\//.test(f.type) ? restore(f) : load(f);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
