'use strict';
/* Soundboard per Link: Daten werden auf dem Gerät gepackt und verschlüsselt (AES-GCM) und in Teilen bei Firestore abgelegt.
   Der Schlüssel steht nur hinter dem # im Link und wird nie an einen Server geschickt. */
const FB_KEY = 'AIzaSyAnNipndzNRd1jmZf_bJ0f4EqcQv5h6wBg';
const FB_DOCS = 'https://firestore.googleapis.com/v1/projects/wexhainis-getraenkestrichliste/databases/(default)/documents/tfShare';
const PART = 900000, PARTS = 12, DAYS = 30;
const b64u = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const pipe = (data, via) => new Response(new Blob([data]).stream().pipeThrough(via)).arrayBuffer();
class LinkError extends Error {}
const TXT = {
  net: 'Keine Verbindung. Prüfe dein Internet und versuche es nochmal.', off: 'Links sind noch nicht freigeschaltet. Teile das Soundboard solange als Datei.',
  big: 'Das Soundboard ist zu groß für einen Link. Teile es als Datei.', gone: 'Dieser Link ist abgelaufen oder wurde gelöscht. Lass dir einen neuen schicken.', bad: 'Der Link ist unvollständig oder beschädigt. Kopiere ihn nochmal ganz.', any: 'Das hat nicht geklappt. Versuche es später nochmal.'
};
async function call(url, opt) {
  let r; try { r = await fetch(url, opt); } catch (e) { throw new LinkError('net'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new LinkError('any'); e.status = r.status; throw e; } return j;
}
/* anonymes Konto, damit nur du deine Links wieder löschen kannst */
let tok = null;
async function token() {
  if (tok && tok.until > Date.now()) return tok;
  let a = null; try { a = JSON.parse(cfg.get('konto', 'null')); } catch (e) {}
  const post = (u, t, b) => call(u + '?key=' + FB_KEY, { method: 'POST', headers: { 'Content-Type': t }, body: b });
  if (a && a.refresh) try {
    const j = await post('https://securetoken.googleapis.com/v1/token', 'application/x-www-form-urlencoded', new URLSearchParams({ grant_type: 'refresh_token', refresh_token: a.refresh }));
    return tok = { id: j.id_token, uid: j.user_id, until: Date.now() + 3e6 };
  } catch (e) { if (!e.status || e.status >= 500) throw e; }
  const j = await post('https://identitytoolkit.googleapis.com/v1/accounts:signUp', 'application/json', '{"returnSecureToken":true}');
  cfg.set('konto', JSON.stringify({ refresh: j.refreshToken })); return tok = { id: j.idToken, uid: j.localId, until: Date.now() + 3e6 };
}
const myLinks = () => { try { return JSON.parse(cfg.get('links', '[]')); } catch (e) { return []; } };
const linkUrl = l => `${location.origin}${location.pathname}#s=${l.id}.${l.key}`;

async function makeLink(progress) {
  const raw = crypto.getRandomValues(new Uint8Array(16)), id = b64u(crypto.getRandomValues(new Uint8Array(16))), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const enc = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await pipe(await (await boardFile()).arrayBuffer(), new CompressionStream('gzip'))));
  const all = new Uint8Array(12 + enc.length); all.set(iv); all.set(enc, 12);
  const n = Math.ceil(all.length / PART); if (n > PARTS) throw new LinkError('big');
  const t = await token(), bis = Date.now() + DAYS * 864e5, l = { id, key: b64u(raw), n, bis, toene: sounds.length };
  try {
    for (let i = 0; i < n; i++) {
      const fields = { uid: { stringValue: t.uid }, n: { integerValue: String(n) }, bis: { timestampValue: new Date(bis).toISOString() }, d: { bytesValue: await toB64(all.subarray(i * PART, (i + 1) * PART)) } };
      await call(`${FB_DOCS}?documentId=${id}_${i}&key=${FB_KEY}&mask.fieldPaths=n`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t.id }, body: JSON.stringify({ fields }) });
      progress((i + 1) / n);
    }
  } catch (e) { dropLink(l).catch(() => {}); if (e.status === 403) throw new LinkError('off'); throw e; }
  cfg.set('links', JSON.stringify([...myLinks(), l])); drawLinks(); return l;
}
async function readLink(id, k) {
  const part = async i => { try { return (await call(`${FB_DOCS}/${id}_${i}?key=${FB_KEY}`)).fields; } catch (e) { if (e.status === 403 || e.status === 404) throw new LinkError('gone'); throw e; } };
  const first = await part(0), n = clamp(+first.n.integerValue || 1, 1, PARTS), rest = await Promise.all(Array.from({ length: n - 1 }, (_, i) => part(i + 1)));
  const all = new Uint8Array(await new Blob([first, ...rest].map(f => unb64u(f.d.bytesValue))).arrayBuffer());
  try {
    const key = await crypto.subtle.importKey('raw', unb64u(k), 'AES-GCM', false, ['decrypt']);
    const zip = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, key, all.subarray(12));
    return parseBoard(new TextDecoder().decode(await pipe(zip, new DecompressionStream('gzip'))));
  } catch (e) { throw new LinkError('bad'); }
}
async function dropLink(l) {
  const t = await token();
  for (let i = 0; i < l.n; i++) try { await call(`${FB_DOCS}/${l.id}_${i}?key=${FB_KEY}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + t.id } }); } catch (e) { if (e.status !== 404 && e.status !== 403) throw e; }
}

/* ---- Fenster zum Teilen und Empfangen ---- */
const linkSheet = makeSheet($('dlgL'), $('grabL'), 'link');
$('dlgLX').onclick = () => linkSheet.close();
let ready1 = null, got = null, busyLink = false, openNo = 0;
const part = v => { for (const p of ['lOffer', 'lReady', 'lWait', 'lGot']) $(p).hidden = p !== v; };
const lSay = t => { $('lMsg').textContent = t || ''; if (t) { $('lMsg').classList.remove('shake'); shake($('lMsg')); } };
const day = t => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
const count = n => n === 1 ? '1 Ton' : n + ' Töne';
function shareBoard(b) {
  if (noSounds(b)) return; openNo++; $('dlgLT').textContent = 'Soundboard teilen'; lSay(); part('lOffer'); linkSheet.open(); $('lMake').focus();
}
$('lFile').onclick = async () => { try { await shareFile(await boardFile(), 'Tonfang-Soundboard'); } catch (e) { lSay(TXT.any); } };
$('lMake').onclick = async () => {
  if (busyLink) return; busyLink = true; const b = $('lMake'), fill = b.querySelector('.fill'), no = openNo; lSay(); b.dataset.s = 'load'; b.querySelector('.lbl').textContent = 'Wird hochgeladen …';
  try {
    const l = await makeLink(p => { fill.style.transform = `scaleX(${p})`; }); b.dataset.s = 'done'; buzz(15); await wait(calm() ? 150 : 550);
    if (no === openNo) { ready1 = l; $('lUrl').value = linkUrl(l); $('lUntil').textContent = `${count(l.toene)}, gültig bis ${day(l.bis)}.`; part('lReady'); $('lSend').focus(); }
  } catch (e) { if (no === openNo) lSay(e instanceof LinkError ? TXT[e.message] : TXT.any); }
  finally { busyLink = false; b.dataset.s = ''; fill.style.transform = ''; b.querySelector('.lbl').textContent = 'Link erstellen'; }
};
async function copyLink(l, btn) {
  try { await navigator.clipboard.writeText(linkUrl(l)); const old = btn.textContent; btn.textContent = 'Kopiert ✓'; buzz(10); setTimeout(() => { btn.textContent = old; }, 1600); } catch (e) { $('lUrl').select(); }
}
$('lCopy').onclick = e => { if (e.currentTarget.textContent === 'Kopieren') copyLink(ready1, e.currentTarget); };
$('lSend').onclick = async () => {
  if (!navigator.share) return copyLink(ready1, $('lCopy'));
  try { await navigator.share({ title: 'Tonfang-Soundboard', text: 'Mein Soundboard für Tonfang:', url: linkUrl(ready1) }); } catch (e) { if (e.name !== 'AbortError') lSay(TXT.any); }
};
$('lUrl').onfocus = () => $('lUrl').select();

async function receive() {
  const m = location.hash.match(/^#s=(.*)$/); if (!m) return;
  history.replaceState(history.state, '', location.pathname);
  const no = ++openNo, k = m[1].match(/^([\w-]{22})\.([\w-]{22})$/); got = null; $('dlgLT').textContent = 'Soundboard erhalten'; lSay(); part('lWait'); linkSheet.open(); $('dlgLX').focus();
  try {
    if (!k) throw new LinkError('bad');
    const list = await readLink(k[1], k[2]); if (no !== openNo) return;
    got = list; const names = list.slice(0, 5).map(s => `„${s.name}“`).join(', ');
    $('lNames').textContent = names + (list.length > 5 ? ` und ${list.length - 5} weitere` : ''); $('lTake').firstElementChild.textContent = `${count(list.length)} übernehmen`; part('lGot'); $('lTake').focus();
  } catch (e) { if (no === openNo) { part(''); lSay(e instanceof LinkError ? TXT[e.message] : TXT.any); } }
}
$('lTake').onclick = async () => { const l = got; got = null; if (!l) return; linkSheet.close(); await addList(l); };
addEventListener('hashchange', receive);

/* ---- Liste eigener Links in den Einstellungen ---- */
function drawLinks() {
  const l = myLinks(); $('links').hidden = !l.length;
  $('linkList').replaceChildren(...l.map(x => {
    const li = el('li'), t = el('span', '', count(x.toene)), row = el('div', 'row'), c = el('button', '', 'Kopieren'), d = el('button', 'hold'); li.dataset.id = x.id;
    t.append(el('small', 'mut', 'gültig bis ' + day(x.bis))); d.append(el('i', 'fill'), el('span', 'lbl', 'Löschen (halten)')); c.onclick = () => { if (c.textContent === 'Kopieren') copyLink(x, c); };
    hold(d, () => true, async () => {
      try { await dropLink(x); } catch (e) { return toast('Der Link konnte nicht gelöscht werden. ' + (TXT[e.message] || TXT.any), null, true); }
      await trash(li); flip(() => document.querySelectorAll('#linkList li'), () => { cfg.set('links', JSON.stringify(myLinks().filter(y => y.id !== x.id))); drawLinks(); }); toast('Der Link ist gelöscht und funktioniert nicht mehr.');
    });
    row.append(c, d); li.append(t, row); return li;
  }));
}
/* abgelaufene eigene Links aufräumen */
(async () => {
  for (const l of myLinks().filter(x => x.bis < Date.now())) try { await dropLink(l); cfg.set('links', JSON.stringify(myLinks().filter(y => y.id !== l.id))); } catch (e) { break; }
  drawLinks();
})();
drawLinks();
started.then(receive);
