'use strict';
/* Freie Sounds suchen: Wikimedia Commons, ohne Schlüssel. Angezeigt werden nur Töne mit klarer freier Lizenz.
   Quelle, Urheber und Lizenz bleiben am Ton gespeichert und gehen beim Teilen mit. */
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const freeSheet = makeSheet($('dlgF'), $('grabF'), 'frei');
// Commons ist überwiegend englisch beschriftet: häufige Begriffe zusätzlich auf Englisch suchen
const EN = { applaus: 'applause', klatschen: 'clapping', hupe: 'horn', autohupe: '"car horn"', lachen: 'laughter', gelächter: 'laughter', trommelwirbel: '"drum roll"', trommel: 'drum', donner: 'thunder', gewitter: 'thunderstorm', regen: 'rain', wind: 'wind', hund: 'dog bark', bellen: 'bark', katze: 'cat meow', miau: 'meow', kuh: 'cow', hahn: 'rooster', huhn: 'chicken', ente: 'duck', schwein: 'pig', schaf: 'sheep', pferd: 'horse', vogel: 'bird', biene: 'bee', wespe: 'wasp', frosch: 'frog', löwe: 'lion', wolf: 'wolf', klingel: 'doorbell', türklingel: 'doorbell', glocke: 'bell', glocken: 'bells', wecker: '"alarm clock"', sirene: 'siren', alarm: 'alarm', pfeife: 'whistle', pfiff: 'whistle', trillerpfeife: 'whistle', furz: 'fart', pups: 'fart', rülpser: 'burp', niesen: 'sneeze', husten: 'cough', schnarchen: 'snoring', schrei: 'scream', schuss: 'gunshot', explosion: 'explosion', knall: 'bang', feuerwerk: 'fireworks', tür: 'door', schritte: 'footsteps', wasser: 'water', welle: 'waves', wellen: 'waves', telefon: 'telephone', tastatur: 'keyboard typing', motor: 'engine', auto: 'car', zug: 'train', traktor: 'tractor', flugzeug: 'airplane', trompete: 'trumpet', fanfare: 'fanfare', gong: 'gong', jubel: 'cheering', menge: 'crowd', uhr: 'clock', glas: 'glass', flasche: 'bottle', herzschlag: 'heartbeat', kuss: 'kiss', roboter: 'robot', säge: 'saw', hammer: 'hammer', bohrer: 'drill', feuer: 'fire', säugling: 'baby', baby: 'baby' };
const F_MAX = 20 * 1048576;
let fNo = 0, fCtl = null, fPlay = null, fList = [];
const fSay = (t, bad) => { $('fMsg').textContent = t || ''; $('fMsg').className = bad ? 'err' : 'mut'; };
const plain = h => (new DOMParser().parseFromString(String(h || ''), 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim();
const safeUrl = (u, host) => { try { const x = new URL(u); return x.protocol === 'https:' && (!host || x.hostname === host) ? x.href : ''; } catch (e) { return ''; } };

function openFree() { closeFan(); haltAll(); stop(); freeSheet.open(); $('fQ').focus({ preventScroll: true }); }
$('fanFree').onclick = openFree;
// aus der Suche im eigenen Soundboard heraus weitersuchen
$('noneFree').onclick = () => { const w = $('q').value.trim(); closeLayer('search'); openFree(); $('fQ').value = w; search(); };
$('dlgFX').onclick = () => freeSheet.close();
$('dlgF').onclose = () => { if ($('dlgF').open) return; ++fNo; if (fCtl) fCtl.abort(); fStop(); };

async function ask(q, by, sig) {
  const word = q.toLowerCase().trim(), en = EN[word], clean = q.replace(/["():\\]/g, ' ').trim();
  const p = new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, origin: '*', generator: 'search', gsrnamespace: 6, gsrlimit: 40,
    gsrsearch: `${en && en !== word ? `(${clean} OR (${en}))` : clean} filetype:audio haslicense:${by ? 'attribution' : 'unrestricted'} -intitle:"LL-Q"`,
    prop: 'videoinfo', viprop: 'url|size|mime|extmetadata|derivatives', viextmetadatafilter: 'LicenseShortName|License|Artist|LicenseUrl' });
  for (let i = 0; ; i++) {
    const r = await fetch(COMMONS + '?' + p, { signal: sig }), j = await r.json().catch(() => null);
    if (r.ok && j && !j.error) return (j.query && j.query.pages) || [];
    if (i >= 2) throw new Error('busy');
    await wait(1500 * (i + 1)); if (sig.aborted) throw new DOMException('', 'AbortError');
  }
}
function pick1(x, by) {
  const v = x.videoinfo && x.videoinfo[0]; if (!v) return null;
  const m = v.extmetadata || {}, val = k => plain(m[k] && m[k].value), lic = val('License').toLowerCase(), free = /^(cc0|pd|cc-pd|cc-zero|publicdomain)/.test(lic);
  // nur eindeutige Lizenzen: gemeinfrei/CC0 oder reines CC BY (ohne „Weitergabe unter gleichen Bedingungen“)
  if (!(free || (by && /^cc-by-\d/.test(lic)))) return null;
  const raw = x.title.replace(/^[^:]+:/, '').replace(/\.\w+$/, ''); if (/^(LL-Q|[A-Z][a-z]{1,2}(-[a-z]{2})?-)/.test(raw)) return null;   // Wörterbuch-Aussprachen
  const d = (v.derivatives || []).find(d => /mp3/.test(d.transcodekey || d.type || '')), url = safeUrl(d && d.src, 'upload.wikimedia.org') || safeUrl(v.url, 'upload.wikimedia.org');
  if (!url || !(v.duration > 0) || v.duration > 600) return null;
  const name = raw.replace(/_/g, ' ').replace(/^\d{3,} +\S+ +/, '').replace(/[-–]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Ton';
  return { id: x.pageid, i: x.index, name: name[0].toUpperCase() + name.slice(1), dur: v.duration, url, credit: { t: raw.slice(0, 120), by: (val('Artist') || 'unbekannt').slice(0, 120), lic: (free ? (lic.startsWith('cc0') || lic === 'cc-zero' ? 'CC0' : 'gemeinfrei') : val('LicenseShortName') || 'CC BY').slice(0, 40), url: safeUrl(val('LicenseUrl')).slice(0, 200), src: safeUrl(v.descriptionurl, 'commons.wikimedia.org').slice(0, 500), must: !free } };
}
async function search() {
  const q = $('fQ').value.trim(), by = $('fBy').checked; if (!q) { shake($('fQ')); return fSay('Gib ein, was du suchst, zum Beispiel „Applaus“.'); }
  const no = ++fNo; if (fCtl) fCtl.abort(); fCtl = new AbortController(); fStop(); $('fQ').blur();
  $('fRes').replaceChildren(...[1, 2, 3].map(() => { const l = el('li'); l.append(el('i', 'sk')); return l; })); fSay('Suche läuft …'); $('fBody').scrollTop = 0;
  try {
    const sig = fCtl.signal, all = by ? (await Promise.all([ask(q, false, sig), ask(q, true, sig)])).flat() : await ask(q, false, sig);
    if (no !== fNo) return;
    const seen = new Set(); fList = all.map(x => pick1(x, by)).filter(x => x && !seen.has(x.id) && seen.add(x.id)).sort((a, b) => a.i - b.i);
    $('fRes').replaceChildren(...fList.map(fRow));
    fSay(fList.length ? `${fList.length === 1 ? '1 Ton' : fList.length + ' Töne'} gefunden` : 'Nichts gefunden. Probiere ein anderes Wort, am besten auf Englisch.');
  } catch (e) {
    if (e.name === 'AbortError' || no !== fNo) return; $('fRes').replaceChildren();
    fSay(e.message === 'busy' ? 'Die Suche ist gerade überlastet. Versuche es in einer Minute nochmal.' : 'Keine Verbindung. Prüfe dein Internet und versuche es nochmal.', true);
  }
}
function fRow(x) {
  const li = el('li'), b = el('button', 'ic'), t = el('div', 'ft'), take = el('button', 'pillbtn'), sub = el('small', 'mut', `${fmt(x.dur, 60)} · ${x.credit.lic}${x.credit.must ? ' · ' + x.credit.by : ''}`);
  b.append(swapIcon('play', 'stop')); b.setAttribute('aria-label', `„${x.name}“ anhören`); t.append(el('b', '', x.name), sub);
  take.append(el('span', '', 'Nehmen')); take.setAttribute('aria-label', `„${x.name}“ nehmen`);
  b.onclick = () => fHear(x, li, b); take.onclick = () => fTake(x, take); li.append(b, t, take); return li;
}
async function fData(x) {
  if (x.data) return x.data;
  const r = await fetch(x.url); if (!r.ok) throw new Error('load');
  if (+r.headers.get('content-length') > F_MAX) throw new Error('big');
  const d = await r.arrayBuffer(); if (d.byteLength > F_MAX) throw new Error('big'); return x.data = d;
}
const fErr = e => fSay(e.message === 'big' ? 'Dieser Ton ist zu groß.' : 'Dieser Ton lässt sich gerade nicht laden.', true);
function fStop() { const p = fPlay; fPlay = null; if (!p) return; p.li.classList.remove('on'); if (p.node) { p.node.onended = null; try { p.node.stop(); } catch (e) {} } }
async function fHear(x, li) {
  const same = fPlay && fPlay.li === li; fStop(); if (same) return;
  const p = fPlay = { li, node: null }; li.classList.add('on'); audio();
  try {
    await ctx.resume(); x.buf = x.buf || await ctx.decodeAudioData((await fData(x)).slice(0)); if (fPlay !== p) return;
    p.node = ctx.createBufferSource(); p.node.buffer = x.buf; p.node.connect(ctx.destination); p.node.onended = () => { if (fPlay === p) fStop(); }; p.node.start();
  } catch (e) { if (fPlay === p) { fStop(); fErr(e); } }
}
async function fTake(x, b) {
  if (b.dataset.s) return; fStop(); b.dataset.s = 'load'; b.firstChild.textContent = 'Lädt …'; const no = fNo;
  try { const d = await fData(x); if (no !== fNo) return; freeSheet.close(); buzz(12); load(new File([d], x.name + '.mp3'), x.credit); }
  catch (e) { if (no === fNo) fErr(e); }
  finally { b.dataset.s = ''; b.firstChild.textContent = 'Nehmen'; }
}
$('fForm').onsubmit = e => { e.preventDefault(); search(); };
$('fBy').onchange = () => { if ($('fQ').value.trim()) search(); };
$('fTips').replaceChildren(...['Applaus', 'Lachen', 'Hupe', 'Trommelwirbel', 'Donner', 'Hund', 'Klingel', 'Feuerwerk'].map(w => { const b = el('button', '', w); b.type = 'button'; b.onclick = () => { $('fQ').value = w; search(); }; return b; }));
