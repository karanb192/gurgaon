// The picture people send to the family group: a real frame of the flood on top, the board below.
import { SITES } from './storms.js';
import { FULL, SHUT, SLOW } from './ui.js';

const wrap = (g, t, w) => { const o = []; let l = ''; for (const x of t.split(' ')) { if (g.measureText(l + ' ' + x).width > w && l) { o.push(l); l = x; } else l = l ? l + ' ' + x : x; } o.push(l); return o; };
export const squares = R => R.sites.map(s => !s.shut ? '🟩' : s.shut < 45 ? '🟨' : '🟦').join('');
export const place = () => (/^(localhost|127\.|\[)/.test(location.host) ? 'gurgaon.aidojo.si/baarish' : location.host + location.pathname).replace(/index\.html$/, '').replace(/\/$/, '');
export const text = (R, drive) => `Baarish, ${R.storm.label ? R.storm.label + ': ' : ''}${R.storm.name}\n${squares(R)}\n${R.open} of 9 chowks open. ₹${R.cost} crore spent.${drive ? '\n' + drive : ''}\n${location.protocol}//${place()}/`;

export async function card(photo, R, drive) {
  await Promise.all([document.fonts.load('600 90px Khand'), document.fonts.load('400 30px Mukta'), document.fonts.load('600 30px MuktaD', 'असुविधा'), document.fonts.load('600 30px Mukta')]);
  const c = document.createElement('canvas'), W = c.width = 1080, H = c.height = 1350, g = c.getContext('2d'), Y = '#f4c31c', K = '#17191a', T = 610; g.drawImage(photo, 0, 0, W, T); let q = g.createLinearGradient(0, 0, 0, 130); q.addColorStop(0, 'rgba(0,0,0,.55)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, W, 130);
  g.fillStyle = '#fff'; g.font = '600 44px Khand'; g.fillText(R.where, 48, 66); g.textAlign = 'right'; g.fillText(`${R.storm.label ? R.storm.label + ', ' : ''}${R.storm.name}`, W - 48, 66); g.textAlign = 'left';
  g.fillStyle = Y; g.fillRect(0, T, W, H - T); g.save(); g.beginPath(); g.rect(0, T, W, 44); g.clip(); g.fillStyle = K; for (let x = -60; x < W; x += 88) { g.beginPath(); g.moveTo(x, T + 44); g.lineTo(x + 44, T); g.lineTo(x + 88, T); g.lineTo(x + 44, T + 44); g.fill(); } g.restore(); g.strokeStyle = K; g.lineWidth = 5; g.strokeRect(18, T + 62, W - 36, H - T - 80);
  g.fillStyle = K; g.font = '600 32px MuktaD, Mukta'; g.fillText('असुविधा के लिए खेद है', 52, T + 116); g.font = '600 82px Khand'; let y = T + 192; for (const l of wrap(g, R.head, W - 104).slice(0, 2)) { g.fillText(l, 52, y); y += 76; }
  g.font = '600 34px Mukta'; g.fillText(`${R.open} of 9 chowks stayed open, for ₹${R.cost} crore`, 52, y - 14); y += 8;
  const sw = 38, sh = 150, gap = (W - 104) / 9; SITES.forEach((s, i) => { const x = 52 + gap * (i + .5), v = R.sites[i], top = y + 14; g.fillStyle = '#fff'; g.fillRect(x - sw / 2, top, sw, sh); g.fillStyle = '#d43a26'; for (let k = 1; k < 6; k += 2) g.fillRect(x - sw / 2, top + sh - (k + 1) * sh / 6, sw, sh / 6); const h = Math.min(1, v.peak / FULL) * sh; g.fillStyle = 'rgba(30,92,150,.88)'; g.fillRect(x - sw / 2, top + sh - h, sw, h); g.strokeStyle = K; g.lineWidth = 3; g.strokeRect(x - sw / 2, top, sw, sh); g.textAlign = 'center'; g.fillStyle = v.shut ? '#9a1d0f' : K; g.font = '600 25px Khand'; g.fillText(s.short, x, top + sh + 32); g.font = '400 22px Mukta'; g.fillText(v.shut ? `shut ${v.shut}m` : v.peak > SLOW ? 'slow' : 'open', x, top + sh + 58); g.textAlign = 'left'; });
  y += 14 + sh + 100; g.fillStyle = K; if (drive) { g.font = '600 31px Mukta'; for (const l of wrap(g, drive, W - 104).slice(0, 2)) { g.fillText(l, 52, y); y += 38; } }
  g.font = '600 34px Khand'; g.textAlign = 'right'; g.fillText(place(), W - 52, T + 116); g.textAlign = 'left'; g.font = '400 19px Mukta'; g.fillText('A toy, not a forecast. Map data © OpenStreetMap contributors, Overture Maps Foundation.', 52, H - 42);
  return new Promise(r => c.toBlob(r, 'image/png'));
}
