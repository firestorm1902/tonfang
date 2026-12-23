'use strict';
/* Aufnehmen: Mikrofon (überall) und Tab- oder Systemton (nur am PC). Das Ergebnis landet im normalen Zuschnitt */
const REC_MAX = 600;
const recSheet = makeSheet($('dlgR'), $('grabR'), 'rec');
const phone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canMic = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
const canSys = !phone && !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia && window.MediaRecorder);
let rec = null, recNo = 0;
const rSay = t => { $('rMsg').textContent = t || ''; if (t) shake($('rMsg')); };
const recPart = on => { $('rPick').hidden = on; $('rRun').hidden = !on; };
$('rSys').hidden = $('rSysInfo').hidden = !canSys; $('rPhone').hidden = !phone;

function openRec() { closeFan(); haltAll(); stop(); rSay(); recPart(false); recSheet.open(); $('rMic').focus(); }
$('fanRec').onclick = openRec;
$('dlgRX').onclick = $('rCancel').onclick = () => recSheet.close();
$('dlgR').onclose = () => { if (!$('dlgR').open) dropRec(); };

/* alles anhalten und freigeben, die Aufnahme wird verworfen */
function dropRec() { ++recNo; const r = rec; rec = null; if (r) { r.off = true; freeRec(r); } session(); }
function freeRec(r) {
  clearTimeout(r.max); try { if (r.mr.state !== 'inactive') r.mr.stop(); } catch (e) {}
  r.stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); try { r.node.disconnect(); } catch (e) {}
}
async function startRec(kind) {
  if (rec) return;
  if (kind === 'mic' && !canMic) return rSay('Dieser Browser kann nicht aufnehmen.');
  const no = ++recNo; rSay(); let stream;
  const raw = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  try {
    if (navigator.audioSession) try { navigator.audioSession.type = 'play-and-record'; } catch (e) {}
    stream = kind === 'mic' ? await navigator.mediaDevices.getUserMedia({ audio: { ...raw, autoGainControl: true } })
      : await navigator.mediaDevices.getDisplayMedia({ video: true, audio: raw, systemAudio: 'include' });
  } catch (e) {
    if (no !== recNo) return; session();
    if (kind === 'sys') return e.name === 'NotAllowedError' ? undefined : rSay('Der Systemsound lässt sich hier nicht aufnehmen.');
    return rSay(e.name === 'NotFoundError' ? 'Es wurde kein Mikrofon gefunden.' : e.name === 'NotAllowedError' ? 'Tonfang darf dein Mikrofon nicht benutzen. Erlaube es in den Einstellungen deines Browsers.' : 'Das Mikrofon lässt sich nicht starten. Vielleicht nutzt es gerade eine andere App.');
  }
  const tracks = stream.getAudioTracks(), quit = () => stream.getTracks().forEach(t => t.stop());
  if (no !== recNo) return quit();
  if (!tracks.length) { quit(); session(); return rSay('Es kam kein Ton an. Setze im Auswahlfenster den Haken bei „Audio teilen“ und versuche es nochmal.'); }
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); await ctx.resume();
    if (no !== recNo) return quit();
    const only = new MediaStream(tracks), mr = new MediaRecorder(only, { audioBitsPerSecond: 256000 }), node = ctx.createMediaStreamSource(only), an = ctx.createAnalyser(), parts = [];
    an.fftSize = 1024; node.connect(an);
    const r = rec = { stream, mr, node, an, parts, t0: performance.now(), lv: [], off: false };
    mr.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    mr.onerror = () => endRec();
    mr.onstop = () => { if (!r.off) takeRec(r); };
    stream.getTracks().forEach(t => { t.onended = () => endRec(); });
    r.max = setTimeout(endRec, REC_MAX * 1000); mr.start(1000); buzz(20);
    $('rWhat').textContent = kind === 'mic' ? 'Mikrofon nimmt auf' : 'Systemsound wird aufgenommen'; recPart(true); $('rStop').focus(); recTick(r);
  } catch (e) { quit(); rec = null; session(); recPart(false); rSay('Die Aufnahme konnte nicht gestartet werden.'); }
}
function endRec() { const r = rec; if (!r) return; rec = null; buzz([15, 40, 15]); freeRec(r); }
function takeRec(r) {
  recSheet.close(); session(); const b = new Blob(r.parts, { type: r.mr.mimeType || 'audio/webm' });
  if (!b.size) return toast('Es wurde nichts aufgenommen.', null, true);
  load(new File([b], 'Aufnahme', { type: b.type }));
}
/* Pegelverlauf und Zeit */
function recTick(r) {
  if (rec !== r) return;
  const d = new Float32Array(r.an.fftSize); r.an.getFloatTimeDomainData(d);
  let m = 0; for (const x of d) m = Math.max(m, Math.abs(x));
  const t = (performance.now() - r.t0) / 1000, n = Math.floor(t * 12);
  while (r.lv.length <= n) r.lv.push(0); r.lv[n] = Math.max(r.lv[n], m);
  $('rTime').textContent = `${fmt(t, 60)} / ${Math.floor(REC_MAX / 60)}:00`;
  const c = $('rWave'), q = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight; if (w) {
    c.width = w * q; c.height = h * q; const g = c.getContext('2d'); g.scale(q, q); g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accline').trim();
    const k = Math.floor(w / 6), l = r.lv.slice(-k); l.forEach((v, i) => { const y = Math.max(2, Math.min(1, v * 1.4) * h); g.fillRect(w - (l.length - i) * 6, (h - y) / 2, 4, y); });
  }
  requestAnimationFrame(() => recTick(r));
}
$('rMic').onclick = () => startRec('mic');
$('rSys').onclick = () => startRec('sys');
$('rStop').onclick = endRec;
