'use strict';
importScripts('lame.js');
onmessage = e => {
  const { ch, rate, kbps, gain = 1 } = e.data;
  const enc = new lamejs.Mp3Encoder(ch.length, rate, kbps), out = [], N = 1152, len = ch[0].length;
  const to16 = f => {
    const o = new Int16Array(f.length);
    for (let i = 0; i < f.length; i++) { const s = Math.max(-1, Math.min(1, f[i] * gain)); o[i] = s < 0 ? s * 32768 : s * 32767; }
    return o;
  };
  for (let i = 0, k = 0; i < len; i += N, k++) {
    const part = ch.map(c => to16(c.subarray(i, i + N)));
    const d = enc.encodeBuffer(part[0], part[1]);
    if (d.length) out.push(new Uint8Array(d));
    if (k % 100 === 0) postMessage({ progress: i / len });
  }
  // Stille anhängen, damit das Ende trotz Encoder-Verzögerung vollständig ist
  { const z = new Int16Array(N), d = enc.encodeBuffer(z, ch.length > 1 ? z : undefined); if (d.length) out.push(new Uint8Array(d)); }
  const d = enc.flush();
  if (d.length) out.push(new Uint8Array(d));
  postMessage({ mp3: new Blob(out, { type: 'audio/mpeg' }) });
};
