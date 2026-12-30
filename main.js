// ================= ここを かえると あそびかたが かわる =================
// beat: ペンとペンのあいだの秒数（小さいほど速いリズム）  speed: みんなの速さ  len: コースの長さ
// goal: ライバルがゴールする秒数のめやす [黄色, 青, 赤]   gap: 障害物と障害物のあいだ
const LEVELS = [
  { name: '簡単',   beat: .46, speed: 1,    len: 300, goal: [40, 37, 34], gap: 24 },
  { name: '難しい', beat: .40, speed: 1.1,  len: 440, goal: [47, 43, 40], gap: 20 },
  { name: '鬼',     beat: .35, speed: 1.2,  len: 730, goal: [71, 67, 63], gap: 17 },
  { name: '悪魔',   beat: .30, speed: 1.35, len: 800, goal: [60, 56, 52], gap: 14 },
];
const ONI_TIME = 60;            // 鬼を何秒以内に1位でゴールすると、悪魔が出るか
const NICE = .2;                // リズムがどれくらい合えば「ナイス」か（拍の何割までずれていいか）
const HEAT = 14;                // 1回のペンで、馬がどれくらい熱くなるか
const RED = 70;                 // ここから「やばい」（障害物にぶつかりだす）。100で大暴走
const CRASH = 3;                // やばいときに何回ぶつかると ぶっ飛ぶか
const CARROT = 16;              // ナイスを何回つづけると ニンジンダッシュか
const CARROT_TIME = 2;          // ニンジンダッシュの秒数

// 服の色。スタートのときは 赤が1位、青が2位、黄色が3位、緑（あなた）が4位
const RIVALS = [
  { id: 'ki',  name: '黄色', c: '#ffcf1f', d: '#d99a00', coat: '#f0e3cf', mane: '#c9a77a' },
  { id: 'ao',  name: '青',   c: '#2f86e8', d: '#1b559f', coat: '#6b5a55', mane: '#2b2220' },
  { id: 'aka', name: '赤',   c: '#ea3b36', d: '#a81f22', coat: '#8a4b2a', mane: '#3d1e10' },
];
const MINE = { id: 'me', name: '緑', c: '#25b05f', d: '#137a3d', coat: '#c98445', mane: '#6b3a17', me: true };

// 1つのペンで進む力など
const GAIN = { nice: .26, ok: .14 }, WRONG = .12;

// ================= 準備 =================
const $ = id => document.getElementById(id);
const stage = $('stage'), cv = $('cv'), ctx = cv.getContext('2d');
let g = ctx;
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const INK = '#3a2418', TAU = Math.PI * 2, { sin, cos, abs, min, max, floor, PI, hypot } = Math;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[floor(Math.random() * a.length)];
const mix = (a, b, t) => a + (b - a) * t;
const lim = (v, a = 0, b = 1) => max(a, min(b, v));

// 記録（その端末のブラウザに残る）。open: 遊べるレベルの数、best: 1位のときの一番いい秒数
const KEY = 'iori-uma-penpen';
const save = Object.assign({ open: 2, best: [0, 0, 0, 0], niji: 0, last: 0 }, (() => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } })());
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} };

// ================= 音（声のほかは、ぜんぶその場で合成） =================
let ac, out, noise, mute = false, talking, wanted = '';
const clips = {};
function audioOn() {
  try {
    if (ac) { ac.resume(); return; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}  // マナーモードでも鳴るように
    out = ac.createGain(); out.gain.value = mute ? 0 : .7; out.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    if (typeof VOICE !== 'undefined') for (const k in VOICE) {
      const b = Uint8Array.from(atob(VOICE[k]), c => c.charCodeAt(0));
      ac.decodeAudioData(b.buffer, a => { clips[k] = a; if (k === wanted) voice(k); }, () => {});
    }
  } catch (e) { ac = null; }
}
function voice(k) {
  if (!ac) return;
  if (!clips[k]) { wanted = k; return; }
  wanted = '';
  if (talking) try { talking.stop(); } catch (e) {}
  const s = ac.createBufferSource(), v = ac.createGain(); v.gain.value = 1.3; s.buffer = clips[k]; s.connect(v); v.connect(out); s.start(); talking = s;
}
// 1つの音。f0 から f1 へ高さが変わる。at 秒あとに鳴る
function tone(type, f0, f1, len, vol, at = 0) {
  if (!ac) return;
  const t = ac.currentTime + max(0, at), o = ac.createOscillator(), v = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
  v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(.001, t + len);
  o.connect(v); v.connect(out); o.start(t); o.stop(t + len);
}
function hiss(freq, len, vol, end = .35, at = 0) {
  if (!ac) return;
  const t = ac.currentTime + max(0, at), s = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain();
  s.buffer = noise; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(freq * end, t + len);
  v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(.001, t + len);
  s.connect(f); f.connect(v); v.connect(out); s.start(t); s.stop(t + len);
}
const sound = {
  // ペン！ 左は少し低く、右は少し高く。ナイスだと はっきり鳴る
  pen: (side, nice) => { const k = side ? 1.22 : 1; hiss(2600 * k, .07, nice ? 1.5 : .9, .5); tone('triangle', 620 * k, 210 * k, .09, nice ? .75 : .5); if (nice) tone('sine', 1240 * k, 1240 * k, .1, .12); },
  miss: () => tone('square', 170, 120, .1, .12),
  hoof: () => tone('sine', rnd(150, 180), 70, .05, .28),
  jump: () => tone('triangle', 300, 900, .22, .14),
  crash: k => { hiss(900, .3, 1.1, .2); tone('square', 210, 60, .2, .3); if (k === 'bucket') [1900, 2300, 1500, 2100].forEach((f, i) => tone('square', f, f * .9, .09, .1, i * .06)); if (k === 'cow') tone('sawtooth', 190, 120, .5, .25, .05); if (k === 'chick') [900, 1200, 1000].forEach((f, i) => tone('square', f, f * 1.4, .07, .12, i * .09)); if (k === 'unchi' || k === 'mud') { hiss(380, .3, 1); tone('sine', 190, 80, .25, .4); } },
  neigh: () => { if (!ac) return; const t = ac.currentTime, o = ac.createOscillator(), l = ac.createOscillator(), lg = ac.createGain(), v = ac.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(700, t); o.frequency.linearRampToValueAtTime(1250, t + .15); o.frequency.exponentialRampToValueAtTime(420, t + .8); l.frequency.value = 17; lg.gain.value = 110; l.connect(lg); lg.connect(o.frequency); v.gain.setValueAtTime(.001, t); v.gain.linearRampToValueAtTime(.12, t + .06); v.gain.exponentialRampToValueAtTime(.001, t + .85); o.connect(v); v.connect(out); o.start(t); l.start(t); o.stop(t + .9); l.stop(t + .9); },
  carrot: () => [523, 659, 784, 1047].forEach((f, i) => tone('square', f, f, .1, .12, i * .06)),
  pass: () => [784, 1175].forEach((f, i) => tone('triangle', f, f, .14, .3, i * .09)),
  warn: () => [880, 660].forEach((f, i) => tone('square', f, f, .1, .12, i * .12)),
  fly: () => tone('sine', 400, 2200, 1.3, .25),
  twinkle: () => [2093, 2637, 3136].forEach((f, i) => tone('sine', f, f, .3, .16, i * .07)),
  tick: () => tone('square', 700, 700, .07, .1),
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone('triangle', f, f, i > 4 ? .6 : .16, .32, i * .11)),
  lose: () => [392, 370, 349, 262].forEach((f, i) => tone('triangle', f, i > 2 ? f * .8 : f, i > 2 ? .7 : .2, .3, i * .2)),
};
// 馬の曲：ロッシーニ「ウィリアム・テル序曲」（1829年）。数字はミから数えた半音、_ は休み。4つで1拍＝ペン1回
const _ = null;
const TELL = [-5,_,-5,-5, -5,_,-5,-5,  0,_,2,_, 4,_,-5,-5,  -5,_,-5,-5, -5,_,0,4,  2,_,-1,_, -5,_,-5,-5,
              -5,_,-5,-5, -5,_,-5,-5,  0,_,2,_, 4,_,0,4,    7,_,_,_, _,5,4,2,      0,_,4,_, 0,_,-5,-5];
const BASS = [0, 0, 0, 0, 0, 0, 7, 7, 0, 0, 0, 0, 0, 7, 0, 0];   // 1拍ごとの低い音
const hz = n => 659.25 * 2 ** (n / 12);
let songT = 0, note = 0;       // 曲の時間と、次の音の番号
function music(dt, beat, up = 0) {
  songT += dt;
  const q = beat / 4;
  while (note * q < songT + .06) {
    const i = note % TELL.length, n = TELL[i], a = note * q - songT; note++;
    if (a < -.1) continue;
    if (n !== _) { tone('square', hz(n + up), hz(n + up), q * 1.1, .05, a); tone('triangle', hz(n + up), hz(n + up), q * 1.3, .12, a); }
    if (i % 4 === 0) { const b = hz(BASS[i >> 2] + up - 36); tone('triangle', b, b, q * 1.6, .32, a); }
    else if (i % 4 === 2) [0, 4, 7].forEach(c => { const f = hz(BASS[i >> 2] % 7 + c + up - 24); tone('triangle', f, f, q * .7, .05, a); });
  }
}

// ================= 絵の道具 =================
let W = 0, H = 0, dpr = 1, time = 0;
const oval = (x, y, a, b, c, line, r = 0) => { g.beginPath(); g.ellipse(x, y, max(0, a), max(0, b), r, 0, TAU); if (c) { g.fillStyle = c; g.fill(); } if (line) g.stroke(); };
const box = (x, y, w, h, r, c, line) => { g.beginPath(); g.roundRect(x, y, w, h, r); if (c) { g.fillStyle = c; g.fill(); } if (line) g.stroke(); };
const poly = (c, line, ...p) => { g.beginPath(); p.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); if (c) { g.fillStyle = c; g.fill(); } if (line) g.stroke(); };
const seg = (...p) => { g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); };
// 太い棒（足や腕）。ふちどりつき
const limb = (c, w, ...p) => { const l = g.lineWidth, s = g.strokeStyle; g.lineWidth = w + l * 2; seg(...p); g.strokeStyle = c; g.lineWidth = w; seg(...p); g.strokeStyle = s; g.lineWidth = l; };
// (x, y) を中心に、大きさ s ピクセルで描く。線の太さも 大きさに合わせる（絵の中の部品は s が小さいので、線はそのまま）
const at = (x, y, s, f, rot = 0, sx = 1, sy = 1) => { g.save(); g.translate(x, y); g.rotate(rot); g.scale(s * sx, s * sy); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = s < 4 ? g.lineWidth / s : lim(s * .03, .6, 5) / s; f(); g.restore(); };
const words = (t, x, y, size, col, edge = INK) => { g.font = `${size}px "Mochiy Pop One","Hiragino Maru Gothic ProN",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = size * .24; g.strokeStyle = edge; g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y); };
const starPath = (n, r) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i / n * PI - PI / 2, q = i % 2 ? r : 1; g.lineTo(cos(a) * q, sin(a) * q); } g.closePath(); };
const twinkle = (x, y, s, c, rot = 0) => at(x, y, s, () => { starPath(4, .3); g.fillStyle = c; g.fill(); }, rot);
const horns = (y, w, h) => [-1, 1].forEach(d => poly('#ffe9a8', true, [d * w, y], [d * (w + .13), y - h], [d * (w - .13), y - .06]));

// ================= 馬（うしろから見た絵。足もとが 0,0。高さは 2 くらい） =================
// o.ph 足の動き / o.pL o.pR ペンしたばかりなら1→0 / o.heat 熱さ0〜1 / o.wild 目がぐるぐる / o.lv レベル / o.cheer ばんざい
function horse(k, o = {}) {
  const ph = o.ph || 0, run = o.run ?? 1, pL = o.pL || 0, pR = o.pR || 0, heat = o.heat || 0, lv = o.lv || 0;
  const bob = -abs(sin(ph)) * .07 * run, coat = k.coat, dark = k.mane;
  // 前足（おくに見える）と うしろ足
  const foot = (x, a, w, c) => { const up = max(0, sin(ph + a)) * .3 * run, out = cos(ph + a) * .05 * run; limb(c, w, [x, -.62 + bob], [x * 1.1 + out, -.32 - up * .5], [x * 1.12 + out, -.06 - up]); oval(x * 1.12 + out, -.05 - up, w * .68, .075, INK); };
  if (!o.noLegs) { foot(-.13, 2.2, .11, dark); foot(.13, 2.8, .11, dark); foot(-.25, 0, .17, coat); foot(.25, .6, .17, coat); }
  g.save(); g.translate(0, bob);
  // 首と顔。ペンされると ふりむく
  const look = o.look ?? -1, turn = max(pL, pR);
  g.save(); g.translate(look * .4, -1.36 - turn * .06); g.rotate(look * (.12 + turn * .12) + sin(ph) * .04 * run);
  limb(coat, .27, [-look * .14, .36], [0, .02]);
  limb(dark, .09, [-look * .2, .22], [-look * .13, -.12]);
  [-.1, .13].forEach(x => poly(coat, true, [x - .06, -.16], [x + .01, -.4], [x + .08, -.15]));     // 耳
  if (lv > 1) { g.save(); g.scale(.7, .7); horns(-.2, .1, .28); g.restore(); }
  oval(0, -.05, .2, .19, coat, true);
  oval(look * .2, .06, .17, .13, '#f3d3b0', true, look * .15);                                       // 鼻
  oval(look * .26, .02, .02, .03, INK); 
  const mouth = turn > .2 || o.wild ? .055 : .012; oval(look * .2, .12, .07, mouth, '#a3332f', mouth > .03);
  const e = look * .02;
  if (o.wild) { [[-.07], [.11]].forEach(([x]) => { oval(e + x, -.1, .08, .09, '#fff', true); g.beginPath(); for (let i = 0; i < 22; i++) { const a = i * .55 + time * 12, r = i * .0032; g.lineTo(e + x + cos(a) * r, -.1 + sin(a) * r); } g.stroke(); }); }
  else [[-.06], [.1]].forEach(([x]) => { const big = 1 + turn * .5; oval(e + x, -.1, .055 * big, .065 * big, '#fff', true); oval(e + x + look * .015, -.09, .026, .032, INK); });
  if (heat > .5 || o.wild) { g.globalAlpha = lim(heat * 2 - 1); oval(look * .09, .02, .06, .035, '#ff5a4d'); g.globalAlpha = 1; }
  if (o.bucket) at(0, -.24, 1, () => { poly('#9fb2bf', true, [-.2, .06], [.2, .06], [.15, -.26], [-.15, -.26]); }, look * -.2);
  g.restore();
  // のっている人（服の色で だれかわかる）
  const sit = -1.12, hand = o.cheer ? 1 : 0;
  [-1, 1].forEach(d => limb('#fff', .15, [d * .16, sit], [d * .4, sit + .18], [d * .42, sit + .42]));
  [-1, 1].forEach(d => limb('#4a2d1c', .13, [d * .42, sit + .42], [d * .42, sit + .56]));
  const arm = (d, p) => {       // うでと手。p が1なら お尻に当たっている
    const sh = [d * .19, sit - .42], rest = k.me ? [d * .62, sit - .62] : [d * .34, sit - .08], hit = [d * .3, sit + .3];
    const h = hand ? [d * (.5 + sin(time * 12) * .05), sit - 1.05] : [mix(rest[0], hit[0], p), mix(rest[1], hit[1], p)];
    limb(k.c, .13, sh, [(sh[0] + h[0]) / 2 + d * .08, (sh[1] + h[1]) / 2 + .04], h);
    const s = k.me ? .13 : .075; oval(h[0], h[1], s, s * 1.1, '#fff', true);
    if (k.me) for (let i = -1; i < 2; i++) limb('#fff', .055, [h[0] + i * .06, h[1] + (p > .5 ? .05 : -.05)], [h[0] + i * .085, h[1] + (p > .5 ? .17 : -.17)]);
  };
  const late = [];
  [[-1, pL], [1, pR]].forEach(([d, p]) => { const t = p > .45 ? 1 : p / .45; t > .3 ? late.push([d, t]) : arm(d, t); });
  if (lv > 2) [-1, 1].forEach(d => { const f = sin(time * 9) * .06; poly('#3a1d5c', true, [d * .12, sit - .36], [d * .5, sit - .72 + f], [d * .66, sit - .42 + f], [d * .48, sit - .4 + f], [d * .38, sit - .22 + f], [d * .26, sit - .26]); });
  box(-.22, sit - .54, .44, .58, .13, k.c, true); box(-.22, sit - .22, .44, .1, 0, k.d); box(-.22, sit - .54, .44, .58, .13, null, true);
  if (lv > 1) { g.save(); g.translate(0, sit - .86); horns(0, .12, .2); g.restore(); }
  oval(0, sit - .7, .21, .2, k.c, true);                                                             // ぼうし
  g.beginPath(); g.ellipse(0, sit - .7, .21, .2, 0, .15, PI - .15); g.closePath(); g.fillStyle = k.d; g.fill(); g.stroke();
  if (o.hay) [-.14, 0, .13].forEach((x, i) => limb('#f0c33c', .035, [x, sit - .86], [x + (i - 1) * .1, sit - 1.02]));
  // お尻！ ペンされると ぷるんとゆがむ
  const cheek = (d, p) => { const w = sin(p * 9) * p * .09; at(d * .205, -.82, 1, () => {
    oval(0, 0, .3 - w, .36 + w, coat, true);
    g.globalAlpha = .28 + heat * .55; oval(d * .06, .05, .17, .15, '#ff6b5c'); g.globalAlpha = 1;
    oval(d * -.02, -.2, .1, .05, 'rgba(255,255,255,.35)', false, d * .4);
    if (p > .05) { g.globalAlpha = min(1, p * 2); oval(d * .06, .06, .075, .07, '#e8322f'); for (let i = -2; i < 3; i++) oval(d * .06 + i * .042, -.05 + abs(i) * .02, .017, .05, '#e8322f', false, i * .22); g.globalAlpha = 1; }   // もみじ
  }); };
  cheek(-1, pL); cheek(1, pR);
  // しっぽ
  const sw = sin(ph * .5 + time * 2) * .16 + (pR - pL) * .3;
  g.beginPath(); g.moveTo(-.05, -1.13); g.quadraticCurveTo(sw - .16, -.75, sw * 1.7 - .06, -.42); g.quadraticCurveTo(sw * 1.4 + .08, -.5, sw + .1, -.76); g.quadraticCurveTo(.08, -1, .05, -1.13); g.closePath(); g.fillStyle = dark; g.fill(); g.stroke();
  late.forEach(([d, t]) => arm(d, t));
  if (o.unchi) at(.1, -1.02, .5, unchiArt);
  g.restore();
}

// ================= 障害物と まわりの物 =================
function unchiArt() { oval(0, -.12, .34, .14, '#8a5426', true); oval(0, -.32, .25, .13, '#8a5426', true); poly('#8a5426', true, [-.14, -.42], [.03, -.68], [.14, -.42]); oval(-.09, -.3, .04, .05, '#fff'); oval(.09, -.3, .04, .05, '#fff'); oval(-.09, -.29, .02, .03, INK); oval(.09, -.29, .02, .03, INK); }
const cowArt = () => { [-.32, -.14, .16, .34].forEach(x => limb('#fff', .1, [x, -.4], [x, -.06])); oval(0, -.58, .5, .28, '#fff', true); oval(-.14, -.64, .15, .11, '#3b3331'); oval(.24, -.5, .1, .08, '#3b3331'); at(-.52, -.78, 1, () => { [-1, 1].forEach(d => oval(d * .2, -.08, .1, .05, '#fff', true, d * .3)); oval(0, 0, .17, .19, '#fff', true); oval(0, .1, .15, .1, '#ffb3b0', true); oval(-.06, -.05, .025, .035, INK); oval(.06, -.05, .025, .035, INK); }); };
const chickArt = () => [[-.28, 0], [.02, .06], [.3, -.02]].forEach(([x, y], i) => at(x, -y * .5 - .02, .95, () => { const b = abs(sin(time * 9 + i * 2)) * -.06; [-.05, .06].forEach(q => limb('#f0a030', .02, [q, -.12], [q, 0])); oval(0, -.22 + b, .15, .14, '#fff', true); oval(.09, -.38 + b, .08, .09, '#fff', true); oval(.09, -.48 + b, .05, .04, '#e8433f', true); poly('#f5a623', true, [.15, -.4 + b], [.24, -.36 + b], [.15, -.34 + b]); oval(.11, -.39 + b, .015, .02, INK); }));
const ART = {
  hay: () => { box(-.5, -.62, 1, .62, .12, '#eebf43', true); g.strokeStyle = '#c08d1f'; [-.42, -.22, .02, .2, .36].forEach((x, i) => seg([x, -.5 + i % 3 * .1], [x + .13, -.42 + i % 3 * .1])); g.strokeStyle = INK; seg([-.24, -.62], [-.24, 0]); seg([.24, -.62], [.24, 0]); },
  fence: () => { [-.46, .46].forEach(x => box(x - .06, -.72, .12, .72, .04, '#fff', true)); [-.62, -.36].forEach((y, i) => { box(-.58, y, 1.16, .15, .04, '#fff', true); [-.36, 0, .36].forEach(x => box(x - .09, y, .18, .15, 0, i ? '#2f86e8' : '#ea3b36')); box(-.58, y, 1.16, .15, .04, null, true); }); },
  mud: () => { oval(0, -.05, .62, .15, '#7a4f2b', true); oval(-.18, -.08, .2, .04, '#a3754a'); oval(.26, -.03, .1, .025, '#a3754a'); },
  bucket: () => { const b = (x, y) => at(x, y, 1, () => { poly('#a9bcc9', true, [-.17, -.3], [.17, -.3], [.13, 0], [-.13, 0]); oval(0, -.3, .17, .05, '#dfe9ef', true); }); b(-.32, 0); b(.02, 0); b(.36, 0); b(-.15, -.3); b(.19, -.3); b(.02, -.6); },
  unchi: () => at(0, 0, 1.05, unchiArt), cow: cowArt, chick: chickArt,
};
const BANG = { hay: 'ボフッ！', fence: 'バキッ！', mud: 'ベチャ！', bucket: 'ガシャーン！', unchi: 'ブリッ！', cow: 'モー！', chick: 'コケー！' };
const BITS = { hay: ['#eebf43', '#f7dc85'], fence: ['#fff', '#ea3b36', '#2f86e8'], mud: ['#7a4f2b', '#a3754a'], bucket: ['#a9bcc9', '#dfe9ef'], unchi: ['#8a5426', '#b57a45'], cow: ['#fff', '#3b3331'], chick: ['#fff', '#fff', '#ffe08a'] };
const tree = c => { box(-.13, -.9, .26, .9, .05, '#8a5a34', true); oval(-.42, -1.2, .5, .44, c, true); oval(.42, -1.2, .5, .44, c, true); oval(0, -1.65, .62, .55, c, true); oval(0, -1.25, .6, .42, c); };
const barn = () => { poly('#c8453a', true, [-1.5, 0], [-1.5, -1.5], [0, -2.5], [1.5, -1.5], [1.5, 0]); poly('#f6efe2', true, [-1.75, -1.35], [0, -2.6], [1.75, -1.35], [1.55, -1.15], [0, -2.25], [-1.55, -1.15]); box(-.55, -1.1, 1.1, 1.1, 0, '#8d2d26', true); seg([-.55, -1.1], [.55, 0]); seg([.55, -1.1], [-.55, 0]); oval(0, -1.6, .24, .24, '#f6efe2', true); };

// ================= 奥行きのある牧場 =================
// x: 左右（道のまん中が0）、z: 進む向き、y: 高さ。P() で画面の場所と、そこでの1の大きさにする
let S = 1, HY = 0, camH = 1, F = 1, wide = false;
const NEAR = 4, cam = { x: 0, z: -NEAR }, ROAD = 1.85, LANE = [-1.12, 0, 1.12];
const P = (x, z, y = 0) => { const d = max(.7, z - cam.z), s = F / d; return [W / 2 + (x - cam.x + bend * d * d) * s, HY + (camH - y) * s, s]; };
let bend = 0;
// 空と草の色 [空の上, 空の下, 山, 草, 草2, 道, 道2, 木]
const THEME = [
  ['#3aa5e6', '#c9efff', '#7cc48a', '#6ec04c', '#62b442', '#dcb27a', '#d3a76d', '#3f9a47'],
  ['#f0703a', '#ffd98a', '#a8706a', '#a9b04a', '#9da440', '#dca568', '#d19a5d', '#7d8a35'],
  ['#5c1020', '#e8502e', '#4a1420', '#7d5238', '#734a32', '#b57a5c', '#aa6f52', '#6b2b2b'],
  ['#160a33', '#6a2f9a', '#241046', '#3f3a78', '#38336c', '#7d6aa8', '#735f9d', '#2c2160'],
];
const STARS = Array.from({ length: 40 }, () => [Math.random(), Math.random(), rnd(.6, 1.8)]);
function scene(lv) {
  const T = THEME[lv], gr = g.createLinearGradient(0, 0, 0, HY + 10); gr.addColorStop(0, T[0]); gr.addColorStop(1, T[1]); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  if (lv === 3) STARS.forEach(([x, y, r], i) => { g.globalAlpha = .5 + .5 * sin(time * 3 + i); oval(x * W, y * HY, r, r, '#fff'); }); g.globalAlpha = 1;
  const sx = W * .8 - bend * 9000, sy = HY * [.42, .82, .6, .45][lv], r = HY * .2;
  oval(sx, sy, r, r, ['#fff3b0', '#fff0b8', '#ffb02e', '#f5e9a8'][lv]); if (lv === 3) oval(sx - r * .4, sy - r * .15, r * .85, r * .85, '#2c1350');
  if (lv < 2) for (let i = 0; i < 4; i++) { const x = ((i * .31 * W + time * (4 + i)) - bend * 9000) % (W + 160) - 80, y = HY * (.3 + (i * .37 % .4)), s = HY * .1 + i * 2; g.globalAlpha = .9; [[-1, .2, .7], [0, 0, 1], [1, .2, .75]].forEach(([a, b, c]) => oval(x + a * s, y + b * s, s * c, s * c * .72, lv ? '#ffe9cc' : '#fff')); g.globalAlpha = 1; }
  g.fillStyle = T[2]; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W + 20; x += 20) { const q = (x + cam.x * 6) / W * 5 - bend * 700; g.lineTo(x, HY + 8 - HY * (lv > 1 ? .2 * abs(sin(q * 1.3) + .4 * sin(q * 3.1)) : .1 * (1.3 + sin(q) + .5 * sin(q * 2.3)))); } g.lineTo(W, H); g.fill();
  // 草と道を、遠くから近くへ しましまに
  const step = 3, z0 = floor(cam.z / step) * step;
  for (let i = 26; i >= 0; i--) {
    const a = max(z0 + i * step, cam.z + .7), b = z0 + (i + 1) * step; if (b <= a) continue;
    const odd = (z0 / step + i) & 1, p = P(0, a), q = P(0, b);
    g.fillStyle = T[odd ? 3 : 4]; g.fillRect(0, q[1], W, p[1] - q[1] + 1);
    g.fillStyle = T[odd ? 5 : 6]; g.beginPath(); g.moveTo(p[0] - ROAD * p[2], p[1] + 1); g.lineTo(q[0] - ROAD * q[2], q[1]); g.lineTo(q[0] + ROAD * q[2], q[1]); g.lineTo(p[0] + ROAD * p[2], p[1] + 1); g.fill();
  }
}
// 道のわきの さくと木。z から決まるので、おぼえておかなくていい
function sides(lv, put) {
  for (let z = floor(cam.z / 3) * 3 + 78; z > cam.z + 1; z -= 3) {
    const n = z / 3;
    [-1, 1].forEach(d => {
      put(z, () => { const a = P(d * 2.25, z), b = P(d * 2.25, z + 3); g.strokeStyle = INK; g.lineCap = 'round'; [.62, .36].forEach(h => { g.strokeStyle = INK; g.lineWidth = a[2] * .13; seg([a[0], a[1] - h * a[2]], [b[0], b[1] - h * b[2]]); g.strokeStyle = lv > 1 ? '#c9b6d8' : '#fff'; g.lineWidth = a[2] * .08; seg([a[0], a[1] - h * a[2]], [b[0], b[1] - h * b[2]]); }); at(a[0], a[1], a[2], () => box(-.07, -.8, .14, .8, .04, lv > 1 ? '#c9b6d8' : '#fff', true)); });
      const q = ((n * 7 + (d > 0 ? 3 : 0)) % 11 + 11) % 11;
      if (q === 1 || q === 5) put(z + .5, () => { const a = P(d * (3.7 + q * .2), z + .5); at(a[0], a[1], a[2] * 1.1, () => tree(THEME[lv][7])); });
      if (q === 8) put(z + .5, () => { const a = P(d * 3.6, z + .5); at(a[0], a[1], a[2], cowArt, 0, -d, 1); });
      if (((n % 23) + 23) % 23 === (d > 0 ? 4 : 15)) put(z + 1, () => { const a = P(d * 5.4, z + 1); at(a[0], a[1], a[2] * 1.2, barn); });
    });
  }
}

// ================= レース =================
let mode = 'title', modeT = 0, lv = 0, L = LEVELS[0], me, rivals = [], things = [], bits = [], pops = [], falls = [], shake = 0, count = 0, clock = 0, rank = 4, sayT = 0, drift = 0;
const say = (t, sec = 1.2, cls = '') => { $('say').innerHTML = ''; if (t) { const s = document.createElement('span'); s.textContent = t; s.className = cls; $('say').append(s); } sayT = sec; };
const pop = (t, x, y, c = '#fff', s = 1, side) => { pops.push({ t, x, y, c, s, side, a: 0 }); if (pops.length > 7) pops.shift(); };
const spray = (x, z, y, c, n = 10, v = 2) => { for (let i = 0; i < n; i++) bits.push({ x, z, y, vx: rnd(-v, v), vz: rnd(0, v * 2.5), vy: rnd(1, v * 1.9), c: pick(c), r: rnd(.03, .09), t: rnd(.4, .9) }); };
const runner = (k, lane, z) => ({ k, lane, x: LANE[lane], z, y: 0, v: 0, ph: rnd(0, 6), jump: 0, trip: 0, pL: 0, pR: 0, look: 1, end: 0 });
const order = () => [me, ...rivals].sort((a, b) => (a.end || 1e9) - (b.end || 1e9) || b.z - a.z);

function show(m) { mode = m; modeT = 0; stage.className = m; say(''); }
function race(n) {
  lv = n; L = LEVELS[n]; save.last = n; store();
  // せまい順に 黄色（3位）、青（2位）、赤（1位）
  rivals = RIVALS.map((k, i) => { const r = runner(k, [2, 0, 1][i], 5 + i * 4); r.want = (L.len - r.z) / L.goal[i]; r.passed = false; return r; });
  me = Object.assign(runner(MINE, 1, 0), { pw: 0, heat: 0, hits: 0, calmT: 0, combo: 0, dash: 0, last: null, st: 'run', t: 0, lx: 1, look: -1 });
  things = []; for (let z = 34, last = ''; z < L.len - 12; z += L.gap * rnd(.75, 1.2)) { let k; do k = pick(Object.keys(ART)); while (k === last); last = k; things.push({ k, z, lane: floor(rnd(0, 3)), off: 0 }); }
  bits = []; pops = []; falls = []; shake = 0; clock = 0; rank = 4; drift = 0; songT = 0; note = 0; cam.x = 0; warned = false;
  count = L.beat * 4; show('race'); say('よーい', count, 'big'); voice('go'); hud();
}
let warned = false;

// ペン！ side 0=左 1=右
function pen(side) {
  if (mode !== 'race' || me.end || me.st !== 'run') return;
  me[side ? 'pR' : 'pL'] = 1;
  const b = $(side ? 'R' : 'L'); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 80);
  const c = P(me.x + (side ? .85 : -.85), me.z, .75 + me.y); pops = pops.filter(p => p.side !== side);
  if (count > 0) { sound.pen(side, false); me.last = side; return; }
  // 曲の拍と、どれくらい合っているか（-0.5〜0.5拍）。人によるずれは少しずつ おぼえて直す
  const now = songT + (performance.now() - frameAt) / 1000;
  let d = now / L.beat - drift; d -= Math.round(d);
  if (abs(d) < .35) drift += d * .12;
  drift = lim(drift, -.3, .3);
  const same = side === me.last && now - lastPen < L.beat * 1.6, quick = now - lastPen < L.beat * .62; me.last = side; lastPen = now;
  if (same) {               // 左右こうたいじゃないと、うまく走れない
    me.pw = max(0, me.pw - WRONG); me.combo = 0; me.heat += HEAT * 1.1; sound.pen(side, false); sound.miss(); pop('左右こうたい！', c[0], c[1] - S * .5, '#ffd0c8', .7, side);
  } else if (quick) {       // 速すぎる：力は出るけど 熱くなる
    me.pw += GAIN.ok * .7; me.combo = 0; me.heat += HEAT * 1.25; sound.pen(side, false); pop('ペン！', c[0], c[1], '#ffb1a6', .8, side);
  } else if (abs(d) < NICE) {
    me.pw += GAIN.nice; me.heat += HEAT * .8; me.combo++; sound.pen(side, true); pop(me.combo > 3 ? `ナイス${me.combo}！` : 'ナイス！', c[0], c[1], '#ffd23f', 1, side);
    spray(me.x + (side ? .3 : -.3), me.z - .3, .9 + me.y, ['#ffd23f', '#fff'], 4, 1);
    if (me.combo >= CARROT) { me.combo = 0; me.dash = CARROT_TIME; me.heat = min(me.heat, 20); say('ニンジンダッシュ！', 1.3); voice('umai'); sound.carrot(); }
  } else { me.pw += GAIN.ok; me.heat += HEAT * 1.05; me.combo = 0; sound.pen(side, false); pop('ペン！', c[0], c[1], '#fff', .8, side); }
  me.pw = min(1, me.pw);
  if (me.dash > 0) me.heat = min(me.heat, 40);
  if (me.heat >= 100) wild();
}
let lastPen = -9, frameAt = 0;

// 大暴走！ 前に障害物がずらっと並んで、ぜんぶぶつかって、ぶっ飛ぶ
function wild() {
  if (me.st !== 'run') return;
  me.st = 'wild'; me.t = 0; me.dash = 0; me.jump = 0; say('止まらなーい！', 9, 'hot'); voice('bou'); sound.neigh();
  things = things.filter(o => o.z < me.z || o.z > me.z + 75);
  const k = Object.keys(ART).sort(() => Math.random() - .5);
  for (let i = 0; i < 6; i++) things.push({ k: k[i], z: me.z + 7 + i * 7.5, lane: i % 2 ? pick([0, 1]) : 2 - i % 3, off: 0, wild: i + 1 });
}
function fly() { me.st = 'fly'; me.t = 0; say(''); voice('tobu'); sound.fly(); shake = .5; spray(me.x, me.z, .5, ['#fff', '#eebf43', '#dcb27a'], 40, 5); }
function bang(o) {
  o.gone = 1; o.vx = rnd(-3, 3) || 1; o.vy = rnd(4, 7); o.y = 0; o.rot = 0; shake = .3; const c = P(me.x, me.z, 1.2); pop(BANG[o.k], c[0] + rnd(-40, 40), c[1] - S * .5, '#ff7a5c', 1.5);
  sound.crash(o.k); spray(LANE[o.lane], o.z, .4, BITS[o.k], 16, 3); if (o.k === 'bucket') me.bucket = 1; if (o.k === 'hay') me.hay = 1; if (o.k === 'unchi') me.unchi = 1;
}

function stepRace(dt) {
  if (count > 0) { count -= dt; if (count <= 0) { say('ドン！', .7, 'big'); music(0, L.beat); lastPen = -9; sound.neigh(); } }
  else { clock += dt; if (me.st !== 'fly') music(dt, L.beat * (me.st === 'wild' ? .6 : 1), lv > 1 ? -2 : 0); }
  const go = count <= 0;
  // --- 自分 ---
  me.pL = max(0, me.pL - dt * 4); me.pR = max(0, me.pR - dt * 4);
  if (me.st === 'run' && go) {
    me.pw = max(0, me.pw - me.pw * .2 / L.beat * dt);
    me.heat = max(0, me.heat - (HEAT / L.beat + 3) * dt * .97); me.dash = max(0, me.dash - dt);
    const red = me.heat >= RED;
    if (red && !warned) { warned = true; say('ペンペンしすぎ！', 1, 'hot'); voice('yaba'); sound.warn(); }
    if (me.heat < RED * .6) warned = false;
    let v = (5 + me.pw * 6.5 + (me.dash > 0 ? 4 : 0) + (red ? 1.5 : 0)) * L.speed; if (me.end) v = 9;
    me.v += (v - me.v) * min(1, dt * 3.5);
    // 前がふさがっていたら となりへ。やばいときは 障害物に すいよせられる
    const next = things.find(o => !o.gone && o.z > me.z + .3 && o.z < me.z + 9);
    if (red && next) me.lane = next.lane;
    else { const block = l => rivals.some(r => abs(r.x - LANE[l]) < .8 && r.z > me.z - 1.3 && r.z < me.z + 4.5); if (block(me.lane)) { const a = [0, 1, 2].filter(l => abs(l - me.lane) === 1 && !block(l)); if (a.length) me.lane = pick(a); else if (me.lane !== 1 && !block(2 - me.lane)) me.lane = 2 - me.lane; } }
    if (!red && !me.jump && next && next.lane === me.lane && next.z - me.z < me.v * .26 + .4 && next.k !== 'x') { me.jump = .001; sound.jump(); }
    for (const o of things) if (!o.gone && !o.done && o.z < me.z + .35) { o.done = 1; if (me.y < .25 && abs(me.x - LANE[o.lane]) < .75 && red) { bang(o); me.hits++; me.calmT = 0; me.pw *= .6; me.v *= .6; if (me.hits >= CRASH) fly(); } }
    if (!red && me.hits && (me.calmT += dt) > 5) { me.hits--; me.calmT = 0; me.bucket = me.hay = me.unchi = 0; }
  } else if (me.st === 'wild') {
    me.t += dt; me.v += (19 - me.v) * min(1, dt * 4); me.heat = 100;
    const next = things.find(o => o.wild && !o.gone); if (next) me.lane = next.lane;
    if (floor(me.t * 9) !== floor((me.t - dt) * 9)) me[floor(me.t * 9) % 2 ? 'pL' : 'pR'] = .4;
    for (const o of things) if (o.wild && !o.gone && o.z < me.z + .5) { bang(o); if (o.wild === 6) fly(); }
    if (me.t > 6) fly();
  } else if (me.st === 'fly') { me.t += dt; me.v = 7; if (me.t > 1.35 && !me.star) { me.star = 1; sound.twinkle(); } if (me.t > 2.3) return crashed(); }
  if (go) me.z += me.v * dt;
  if (me.jump) { me.jump += dt / .5; if (me.jump >= 1) { me.jump = 0; me.y = 0; spray(me.x, me.z, .05, ['#e8cfa0', '#fff'], 5, 1); } else me.y = 4 * .85 * me.jump * (1 - me.jump); }
  me.x += (LANE[me.lane] - me.x) * min(1, dt * (me.st === 'wild' ? 9 : 6));
  gait(me, dt, true);
  // --- ライバル ---
  for (const r of rivals) {
    let v = go ? r.want : 0; const d = r.z - me.z;
    if (lv < 3) { if (d > 26) v *= .8; else if (d < -14) v *= 1.08; }                                  // はなれすぎないように（悪魔は手かげんなし）
    v *= 1 + sin(time * .7 + r.want * 9) * .05; if (r.trip > 0) { r.trip -= dt; v *= .55; }
    if (r.end) v = 9; r.v += (v - r.v) * min(1, dt * 2.5); r.z += r.v * dt;
    if (r.jump) { r.jump += dt / .5; r.y = r.jump >= 1 ? (r.jump = 0) : 3.4 * r.jump * (1 - r.jump); }
    const next = things.find(o => !o.gone && o.lane === r.lane && o.z > r.z && o.z < r.z + r.v * .26 + .4); if (next && !r.jump) r.jump = .001;
    const near = rivals.find(q => q !== r && q.lane === r.lane && abs(q.z - r.z) < 1.8); if (near && r.want < near.want) { const a = [0, 1, 2].filter(l => abs(l - r.lane) === 1); r.lane = pick(a); }
    r.x += (LANE[r.lane] - r.x) * min(1, dt * 4); gait(r, dt);
    if (r.v > 1 && floor(time * 2.6 + r.want) !== floor((time - dt) * 2.6 + r.want)) r[(floor(time * 2.6) & 1) ? 'pL' : 'pR'] = 1; r.pL = max(0, r.pL - dt * 4); r.pR = max(0, r.pR - dt * 4);
    if (!r.end && r.z >= L.len) r.end = clock;
    // 追い抜いた！
    if (!r.passed && me.z > r.z + .6 && me.st === 'run') { r.passed = true; const top = order()[0] === me; pop(`${r.k.name}を抜いた！`, W / 2, HY + 44, r.k.c, 1.25); voice(top ? 'top' : r.k.id); sound.pass(); }
    if (r.passed && me.z < r.z - 1) r.passed = false;
  }
  if (!me.end && me.z >= L.len && me.st === 'run') { me.end = clock; rank = order().indexOf(me) + 1; hud(); say(rank === 1 ? '1位でゴール！' : 'ゴール！', 1.2, 'big'); $('say').firstChild.style.fontSize = 'clamp(34px,11vw,80px)'; sound.win(); if (rank === 1) shower(60); me.doneT = 0; }
  if (me.end && (me.doneT += dt) > 1.3) return finish();
  if (!me.end) { const n = order().indexOf(me) + 1; if (n !== rank) { rank = n; hud(); } }
  for (const o of things) if (o.gone) { o.vy -= 14 * dt; o.y += o.vy * dt; o.off += o.vx * dt; o.z += me.v * .9 * dt; o.rot += dt * 9; }
  things = things.filter(o => o.z > cam.z - 1 && o.y !== undefined ? o.y > -2 : o.z > cam.z - 1);
  cam.z = me.z - NEAR; cam.x += (me.x * .55 - cam.x) * min(1, dt * 5); bend = sin(me.z * .02) * .0022;
}
function gait(r, dt, mine) { const b = r.ph; r.ph += dt * (r.v ? 5 + r.v * .75 : 0) * (r.jump ? .2 : 1); if (mine && r.v > 2 && !r.jump && floor(r.ph / 2.1) !== floor(b / 2.1) && r.st !== 'fly') sound.hoof(); }
function hud() { $('num').textContent = rank; $('rank').className = rank === 1 ? 'top' : ''; }

// ================= 終わり =================
let result = {};
const fmt = t => t.toFixed(1) + '秒';
// キラキラが降る
function shower(n, c = ['#ffd23f', '#fff', '#ffe98a', '#ff9ad5', '#8fe3ff']) { for (let i = 0; i < n; i++) falls.push({ x: rnd(0, W), y: rnd(-H, 0), v: rnd(90, 240), s: rnd(6, 20), c: pick(c), p: rnd(0, 6) }); }
function crashed() { show('lose'); result = { fly: true }; $('word').innerHTML = '<span style="font-size:.86em">ぶっ飛んだ！</span>'; $('note').innerHTML = 'ペンペンしすぎて<br>牧草にドーン！'; button('もう1回！', lv, true); sound.lose(); }
function finish() {
  const t = me.end, places = order(), i = places.indexOf(me) + 1; let note = `タイム ${fmt(t)}`, word = '1位！', v = 'win', next = lv < save.open - 1 ? lv + 1 : lv, medal = '', label;
  if (lv === 3 && i <= 2) {
    if (i === 1) { medal = 'akuma'; word = '悪魔メダル！'; v = 'maou'; const neu = !save.best[3] || t < save.best[3]; note = (neu ? 'ハイスコア新記録！<br>' : '') + `タイム ${fmt(t)}`; if (!neu) v = 'win'; }
    else { medal = 'niji'; save.niji = 1; word = '<span style="font-size:.62em">レインボーメダル！</span>'; v = 'niji'; note = `2位！ ${fmt(t)}<br>1位なら悪魔メダル！`; }
    next = 3;
  } else if (i === 1) {
    medal = 'kin';
    if (lv === 1 && save.open < 3) { save.open = 3; note += '<br>鬼が出たぞー！'; v = 'oni'; next = 2; }
    else if (lv === 2 && t <= ONI_TIME && save.open < 4) { save.open = 4; note += '<br>悪魔ハイスコアレベルが出た！'; v = 'akuma'; next = 3; }
    else if (lv === 2 && save.open < 4) { note += `<br>${ONI_TIME}秒より速いと、何か出る…`; next = 2; }
  }
  if (i === 1 && (!save.best[lv] || t < save.best[lv])) save.best[lv] = t;
  store(); result = { places, i, medal };
  if (medal) { show('win'); shower(110, medal === 'niji' ? ['#ff5a5a', '#ffb02e', '#ffe14d', '#5fd36a', '#4db4ff', '#b07bff'] : medal === 'akuma' ? ['#c78bff', '#ff5a7a', '#ffd23f', '#fff'] : undefined); sound.win(); setTimeout(() => mode === 'win' && voice(v), 500); }
  else { show('lose'); word = `${i}位！`; note = lv === 3 ? '悪魔はめちゃくちゃむずい！' : `おしい！ ${fmt(t)}`; next = lv; sound.lose(); setTimeout(() => mode === 'lose' && voice('oshii'), 500); }
  $('word').innerHTML = word; $('note').innerHTML = note;
  button(next === lv ? 'もう1回！' : `${LEVELS[next].name}に進む！`, next, next === lv);
}
function button(t, n, only) { $('next').textContent = t; $('next').onclick = () => { audioOn(); race(n); }; $('again').hidden = !!only; }
function medalArt(k) {
  poly('#e8433f', true, [-.42, -1.5], [-.1, -1.5], [.16, -.7], [-.2, -.6]); poly('#2f86e8', true, [.42, -1.5], [.1, -1.5], [-.16, -.7], [.2, -.6]);
  if (k === 'akuma') { [-1, 1].forEach(d => { poly('#5a2a94', true, [d * .6, -.1], [d * 1.35, -.65], [d * 1.45, -.1], [d * 1.15, -.15], [d * 1.0, .15], [d * .8, .05]); poly('#ffd23f', true, [d * .3, -.68], [d * .72, -1.15], [d * .66, -.5]); }); }
  oval(0, 0, .78, .78, { kin: '#ffc928', niji: '#ff5a5a', akuma: '#7b35c9' }[k], true);
  if (k === 'niji') ['#ff9a2e', '#ffe14d', '#5fd36a', '#4db4ff', '#8f6bff'].forEach((c, i) => oval(0, 0, .67 - i * .11, .67 - i * .11, c));
  if (k === 'kin') { oval(0, 0, .6, .6, '#ffe27a', true); g.save(); g.scale(.45, .45); starPath(5, .45); g.fillStyle = '#ff9d1e'; g.fill(); g.restore(); }
  if (k === 'akuma') { oval(0, 0, .6, .6, '#a865ef', true); [-1, 1].forEach(d => { poly('#fff', true, [d * .4, -.24], [d * .1, -.08], [d * .34, .02]); oval(d * .26, -.08, .05, .06, INK); }); g.beginPath(); g.arc(0, .12, .28, .15, PI - .15); g.closePath(); g.fillStyle = '#a3132f'; g.fill(); g.stroke(); poly('#fff', false, [-.18, .16], [-.06, .16], [-.12, .28]); poly('#fff', false, [.18, .16], [.06, .16], [.12, .28]); }
  g.globalAlpha = .55; oval(-.38, -.42, .16, .08, '#fff', false, -.7); g.globalAlpha = 1;
}

// ================= 画面をかく =================
function drawRace() {
  scene(lv); const list = [], put = (z, f) => { if (z > cam.z + .9 && z < cam.z + 80) list.push([z, f]); };
  sides(lv, put);
  put(L.len + .2, () => { const p = P(0, L.len), s = p[2]; at(p[0], p[1], s, () => { [-1, 1].forEach(d => box(d * 2 - .1, -3.3, .2, 3.3, .05, '#fff', true)); box(-2.15, -3.7, 4.3, .8, .1, '#ea3b36', true); }); if (s > 6) words('ゴール', p[0], p[1] - s * 3.28, s * .55, '#fff'); });
  // ゴールの線
  { const a = P(0, L.len), b = P(0, L.len + .8); if (L.len > cam.z + .9 && L.len < cam.z + 78) for (let i = 0; i < 10; i++) for (let j = 0; j < 2; j++) { const x = -ROAD + i * ROAD / 5, y0 = mix(a[1], b[1], j / 2), y1 = mix(a[1], b[1], (j + 1) / 2); g.fillStyle = (i + j) & 1 ? '#fff' : INK; g.fillRect(a[0] + x * a[2], y1, a[2] * ROAD / 5 + 1, y0 - y1 + 1); } }
  for (const o of things) put(o.z, () => { const q = P(LANE[o.lane] + (o.off || 0), o.z, o.y || 0); at(q[0], q[1] - (o.gone ? q[2] * .3 : 0), q[2] * 1.05, () => { if (o.gone) g.translate(0, .3); ART[o.k](); }, o.rot || 0); });
  for (const r of rivals) if (r.z > me.z - 2.4) put(r.z, () => { const q = P(r.x, r.z); shadow(q, 1); g.globalAlpha = lim((r.z - me.z + 2.4) / 1); at(q[0], q[1] - r.y * q[2], q[2], () => horse(r.k, { ph: r.ph, pL: r.pL, pR: r.pR, look: r.look, lv, run: r.v > 1 ? 1 : 0 })); g.globalAlpha = 1; });
  for (const b of bits) put(b.z, () => { const q = P(b.x, b.z, b.y); oval(q[0], q[1], b.r * q[2], b.r * q[2], b.c); });
  if (me.st !== 'fly') put(me.z - .01, mineArt);
  list.sort((a, b) => b[0] - a[0]).forEach(e => e[1]());
  if (me.st === 'fly') flying();
  if ((me.st === 'wild' || me.dash > 0) && !calm) { g.globalAlpha = .55; g.strokeStyle = '#fff'; g.lineCap = 'round'; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + floor(time * 14) * 1.7, r = hypot(W, H) * .5; g.lineWidth = 3 + i % 3 * 2; seg([W / 2 + cos(a) * r * .72, H * .5 + sin(a) * r * .72], [W / 2 + cos(a) * r, H * .5 + sin(a) * r]); } g.globalAlpha = 1; }
  meter(); popArt();
}
const shadow = (q, k) => { g.globalAlpha = .22; oval(q[0], q[1], q[2] * .55 * k, q[2] * .13 * k, '#000'); g.globalAlpha = 1; };
function mineArt() {
  const q = P(me.x, me.z), hot = lim(me.heat / 100), w = me.heat >= RED || me.st === 'wild', j = w && !calm ? sin(time * 60) * S * .02 : 0;
  shadow(q, 1 - me.y * .4);
  if (me.dash > 0) at(q[0], q[1] - S * (1.1 + me.y), S * (1.35 + sin(time * 20) * .05), () => { g.globalAlpha = .4; g.rotate(time * 3); starPath(12, .75); g.fillStyle = '#ffb02e'; g.fill(); g.globalAlpha = 1; });
  if (w) for (let i = 0; i < 5; i++) { const a = (time * 1.6 + i / 5) % 1; g.globalAlpha = .7 * (1 - a); oval(q[0] + (i - 2) * S * .2 + sin(time * 5 + i) * 6, q[1] - S * (1.6 + a * .9), S * .13 * (1 + a), S * .13 * (1 + a), '#fff'); g.globalAlpha = 1; }   // ゆげ
  at(q[0] + j, q[1] - me.y * q[2], q[2], () => {
    horse(MINE, { ph: me.ph, pL: me.pL, pR: me.pR, heat: hot, wild: w, look: -1, run: me.v > 1 ? 1 : 0, bucket: me.bucket, hay: me.hay, unchi: me.unchi, cheer: me.end });
    if (me.dash > 0) { const s = sin(time * 8) * .06; g.lineWidth *= .8; seg([.1, -1.9], [-.5, -2.45], [-.75, -2.4], [-.78 + s, -2.02]); at(-.78 + s, -1.85, 1, () => { poly('#ff8a1f', true, [-.1, -.14], [.1, -.14], [0, .24]); limb('#3fae4c', .04, [0, -.16], [-.06, -.27]); limb('#3fae4c', .04, [0, -.16], [.06, -.27]); }); }
  });
}
function flying() {    // 空のかなたへ。最後に キラーン
  const t = me.t / 1.35, a = P(me.x, me.z), x = mix(a[0], W * .7, lim(t)), y = mix(a[1] - S, HY * .55, 1 - (1 - lim(t)) ** 2) - sin(lim(t) * PI) * HY * .3, s = S * mix(1, .06, lim(t) ** .7);
  if (t < 1) at(x, y, s, () => { g.translate(0, 1); horse(MINE, { ph: time * 20, heat: 1, wild: 1, cheer: 1, bucket: me.bucket, hay: me.hay, unchi: me.unchi }); }, me.t * 11);
  else { const q = sin(lim((me.t - 1.35) / .6) * PI); twinkle(x, y, S * .7 * q, '#fff', .2); twinkle(x, y, S * .4 * q, '#ffe98a', .2 + PI / 4); if (me.t > 1.4) words('キラーン', x - S * .1, y + S * .55, S * .2, '#fff'); }
}
// 上のメーター：どれくらい熱いか と、みんながどこにいるか
function meter() {
  const w = min(W - 28, 460), x = (W - w) / 2, y = 72, h = 24, k = lim(me.heat / 100), red = me.heat >= RED;
  g.lineWidth = 3; g.strokeStyle = INK; box(x, y, w, h, 12, '#fffaf0', true); g.save(); g.beginPath(); g.roundRect(x, y, w, h, 12); g.clip();
  g.fillStyle = '#ffc9bf'; g.fillRect(x + w * RED / 100, y, w, h); g.fillStyle = red ? '#ea3b36' : k > .45 ? '#ff9d2e' : '#4fbf63'; g.fillRect(x, y, w * k, h); g.restore(); box(x, y, w, h, 12, null, true);
  words('やばい', x + w * (1 + RED / 100) / 2, y + h / 2 + 1, 13, '#fff', '#a81f22');
  for (let i = 0; i < me.hits; i++) at(x + 18 + i * 26, y + h / 2, 12, () => { starPath(8, .55); g.fillStyle = '#ffd23f'; g.fill(); g.stroke(); });
  // コースのどこにいるか
  const y2 = y + 44; g.strokeStyle = INK; g.lineWidth = 9; g.lineCap = 'round'; seg([x + 12, y2], [x + w - 12, y2]); g.strokeStyle = '#fffaf0'; g.lineWidth = 4; seg([x + 12, y2], [x + w - 12, y2]);
  g.strokeStyle = INK; g.lineWidth = 2.5; const fx = x + w - 10; seg([fx, y2 + 8], [fx, y2 - 14]); poly('#ea3b36', true, [fx, y2 - 14], [fx - 14, y2 - 9], [fx, y2 - 4]);
  [...rivals, me].forEach(r => { const u = lim(r.z / L.len), q = r === me ? 10 : 7.5; oval(x + 12 + u * (w - 34), y2, q, q, r.k.c, true); });
}
function popArt() { for (const p of pops) { const s = S * .27 * p.s * min(1, .6 + p.a * 5); g.globalAlpha = lim(2.2 - p.a * 2.6); words(p.t, lim(p.x, s * p.t.length * .5 + 6, W - s * p.t.length * .5 - 6), p.y - p.a * S * .7, s, p.c); g.globalAlpha = 1; } }
function fallArt() { for (const f of falls) twinkle(f.x + sin(time * 2 + f.p) * 14, f.y, f.s * (.6 + .4 * abs(sin(time * 6 + f.p))), f.c, time + f.p); }

let poke = { L: 0, R: 0 };      // タイトルと1位の画面でも お尻をペンできる
function drawTitle() {
  lv = 0; cam.x = 0; cam.z = time * 2.4 - NEAR; bend = 0; scene(0); const list = [], put = (z, f) => z > cam.z + .9 && list.push([z, f]); sides(0, put); list.sort((a, b) => b[0] - a[0]).forEach(e => e[1]());
  const y = wide ? H * .95 : H * .665, s = wide ? min(H * .33, W * .24) : min(W * .52, H * .19), X = wide ? W * .28 : W / 2;
  RIVALS.slice().reverse().forEach((k, i) => { const d = [0, -1, 1][i], q = s * .55, x = X + d * s * 1.05 + (i ? 0 : s * .55); if (wide || i) at(x, y - s * (wide ? .3 : .62), q, () => horse(k, { ph: time * 9 + i * 2, look: d || 1, pL: max(0, sin(time * 5 + i)), pR: max(0, -sin(time * 5 + i)) })); });
  g.globalAlpha = .22; oval(X, y, s * .55, s * .12, '#000'); g.globalAlpha = 1;
  const auto = time % .92 / .92; at(X, y, s, () => horse(MINE, { ph: time * 10, pL: max(poke.L, 1 - auto * 3.5), pR: max(poke.R, auto > .5 ? 1 - (auto - .5) * 3.5 : 0), heat: .2 }));
  hot = [X, y - s * .8, s]; popArt();
}
let hot = [0, 0, 1];
function drawWin() {
  cam.x = 0; cam.z = 0; bend = 0; scene(lv); const by = wide ? H * .92 : H * .69, bx = wide ? W * .26 : W / 2, u = wide ? min(W * .1, H * .19) : min(W * .21, H * .12);
  podium(bx, by, u, true); fallArt();
  at(bx - u * .4, wide ? H * .2 : H * .3, min(H * .052, W * .12) * (1 + sin(time * 5) * .04), () => medalArt(result.medal), sin(time * 2) * .12);
  popArt();
}
// 表彰台。赤・青・黄・緑が 着いた順にのる
function podium(bx, by, u, happy) {
  bx -= u * .4;
  const spots = [[0, 1.0], [-1.25, .6], [1.25, .4], [0, 0]];
  result.places.slice(0, 3).forEach((r, i) => { const [x, h] = spots[i]; at(bx + x * u, by, u, () => { box(-.6, -h, 1.2, h + .1, .06, ['#ffd23f', '#d9e2ea', '#e0a36a'][i], true); }); words(i + 1, bx + x * u, by - h * u * .5, u * .42, '#fff'); });
  result.places.forEach((r, i) => { const [x, h] = spots[i], mine = r === me, d = i === 3, s = u * (mine ? .85 : .72); if (d) return at(bx + u * 2.35, by + u * .1, s, () => horse(r.k, { run: 0, look: 1, lv, pL: mine ? poke.L : 0, pR: mine ? poke.R : 0 })); at(bx + x * u, by - h * u, s, () => horse(r.k, { ph: happy ? time * 8 + i : 0, run: happy ? .6 : 0, look: i === 1 ? 1 : -1, cheer: mine && happy && !poke.L && !poke.R, lv, pL: mine ? poke.L : 0, pR: mine ? poke.R : 0 }), mine && happy ? sin(time * 7) * .07 : 0); if (mine) hot = [bx + x * u, by - h * u - s * .8, s]; });
}
function drawLose() {
  cam.x = 0; cam.z = 0; bend = 0; scene(lv); const y = wide ? H * .9 : H * .66, x = wide ? W * .26 : W / 2;
  if (!result.fly) return podium(x, y, wide ? min(W * .1, H * .2) : min(W * .21, H * .15), false), popArt();
  const s = wide ? H * .3 : min(W * .42, H * .2), k = sin(time * 9) * .06;
  // 牧草の山から お尻と足だけ出ている
  at(x, y - s * .62, s, () => { limb(MINE.coat, .17, [-.24, -.5], [-.34 + k, -.9], [-.3 - k, -1.2]); limb(MINE.coat, .17, [.24, -.5], [.36 + k, -.88], [.28 - k, -1.22]); oval(-.3 - k, -1.24, .12, .08, INK); oval(.28 - k, -1.26, .12, .08, INK); [-1, 1].forEach(d => { oval(d * .2, -.2, .3, .36, MINE.coat, true); g.globalAlpha = .7; oval(d * .24, -.16, .17, .15, '#ff6b5c'); g.globalAlpha = 1; }); g.beginPath(); g.moveTo(-.05, -.42); g.quadraticCurveTo(k * 3 - .2, -.75, k * 6 - .12, -.95); g.quadraticCurveTo(k * 4 + .12, -.7, .05, -.42); g.closePath(); g.fillStyle = MINE.mane; g.fill(); g.stroke(); });
  at(x, y, s, () => { g.beginPath(); g.moveTo(-1.15, 0); g.quadraticCurveTo(-.95, -.85, 0, -.88); g.quadraticCurveTo(.95, -.85, 1.15, 0); g.closePath(); g.fillStyle = '#eebf43'; g.fill(); g.stroke(); g.strokeStyle = '#c08d1f'; for (let i = 0; i < 26; i++) { const a = -1 + (i * .37 % 2), b = -.08 - (i * .23 % .6) * (1 - abs(a) * .8); seg([a * .9, b], [a * .9 + .12, b - .06 + (i % 3) * .05]); } g.strokeStyle = INK; });
  // のっていた人は、となりで目をまわしている
  at(x + s * .92, y + s * .08, s * .8, () => { limb('#fff', .15, [-.1, -.1], [-.36, 0]); limb('#fff', .15, [.1, -.1], [.36, 0]); limb('#4a2d1c', .13, [-.36, 0], [-.44, -.1]); limb('#4a2d1c', .13, [.36, 0], [.44, -.1]); box(-.22, -.55, .44, .52, .13, MINE.c, true); g.rotate(sin(time * 4) * .06); oval(0, -.74, .22, .21, '#ffdcb8', true); g.beginPath(); g.ellipse(0, -.78, .24, .22, 0, PI, 0); g.closePath(); g.fillStyle = MINE.c; g.fill(); g.stroke(); [-.08, .08].forEach(e => { g.beginPath(); for (let i = 0; i < 18; i++) { const a = i * .6 + time * 6, r = i * .0034; g.lineTo(e + cos(a) * r, -.7 + sin(a) * r); } g.stroke(); }); oval(0, -.61, .04, .03, '#a3332f', true); for (let i = 0; i < 3; i++) { const a = time * 4 + i * TAU / 3; twinkle(cos(a) * .3, -1.1 + sin(a) * .07, .1, '#ffd23f'); } });
}

// ================= ボタンと指 =================
function title() { show('title'); menu(); pops = []; falls = []; }
function menu() {
  const b = $('best'); b.hidden = !(save.best[3] || save.niji); b.textContent = save.best[3] ? `悪魔ハイスコア ${fmt(save.best[3])}` : 'レインボーメダル ゲット！';
  const w = $('courses'); w.innerHTML = '';
  LEVELS.forEach((c, i) => { const e = document.createElement('button'), ok = i < save.open; e.type = 'button'; e.disabled = !ok; e.innerHTML = `<b>${ok ? c.name : '？'}</b><span>${!ok ? (i === 2 ? '難しいで1位になると…' : '鬼を1分でクリアすると…') : i === 3 ? 'ハイスコアレベル' : save.best[i] ? '1位 ' + fmt(save.best[i]) : ''}</span>`; if (ok && !e.lastChild.textContent) e.lastChild.remove(); if (ok && i === min(save.last, save.open - 1)) e.className = 'now'; e.addEventListener('click', () => { audioOn(); race(i); }); w.append(e); });
}
$('home').addEventListener('click', title); $('home2').addEventListener('click', title);
$('again').addEventListener('click', () => { audioOn(); race(lv); });
$('mute').addEventListener('click', () => { mute = !mute; if (out) out.gain.value = mute ? 0 : .7; $('mute').setAttribute('aria-pressed', mute); $('mute').setAttribute('aria-label', mute ? '音を出す' : '音を消す'); });

// ペンペンの勢いで、終わりの画面のボタンを押してしまわないように（1秒だけ待つ）
$('end').addEventListener('click', e => { if (modeT < 1) { e.stopPropagation(); e.preventDefault(); } }, true);

stage.addEventListener('pointerdown', e => {
  if (e.target.closest('button')) return; audioOn();
  const r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (mode === 'race') { e.preventDefault(); pen(x < W / 2 ? 0 : 1); }
  else if ((mode === 'title' || mode === 'win') && hypot(x - hot[0], y - hot[1]) < hot[2] * .8) { const s = x > hot[0]; poke[s ? 'R' : 'L'] = 1; sound.pen(s ? 1 : 0, true); pop('ペン！', x, y, '#ffd23f', .9); if (Math.random() < .3) sound.neigh(); }
});
// パソコンなら ←→ か F と J
addEventListener('keydown', e => { const s = { ArrowLeft: 0, ArrowRight: 1, f: 0, j: 1 }[e.key]; if (mode !== 'race' || s === undefined) return; e.preventDefault(); if (!e.repeat) { audioOn(); pen(s); } });
addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
document.addEventListener('visibilitychange', () => { if (ac) document.hidden ? ac.suspend() : ac.resume(); });

function resize() {
  W = stage.clientWidth; H = stage.clientHeight; dpr = min(2, devicePixelRatio || 1); cv.width = W * dpr; cv.height = H * dpr; wide = W / H > 1.1;
  S = wide ? min(W * .2, H * .27) : min(W * .36, H * .19); F = S * NEAR; HY = H * (wide ? .34 : .29); camH = (H * (wide ? .93 : .75) - HY) / S;
}
function step(dt) {
  time += dt; modeT += dt; shake = max(0, shake - dt); poke.L = max(0, poke.L - dt * 4); poke.R = max(0, poke.R - dt * 4);
  if (sayT > 0 && (sayT -= dt) <= 0) $('say').innerHTML = '';
  for (const p of pops) p.a += dt; pops = pops.filter(p => p.a < .85);
  for (const b of bits) { b.t -= dt; b.vy -= 9 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; } bits = bits.filter(b => b.t > 0 && b.y > -.1);
  for (const f of falls) { f.y += f.v * dt; if (f.y > H + 20 && mode === 'win') { f.y = -20; f.x = rnd(0, W); } }
  if (mode === 'race') { stepRace(dt); guide(); }
}
// 「次はこっち」と、拍に合わせて縮む輪
function guide() {
  if (mode !== 'race') return;
  const on = me.st === 'run' && !me.end, next = me.last === null ? 0 : 1 - me.last, t = count > 0 ? 1 - (count / L.beat) % 1 : ((songT / L.beat - drift) % 1 + 1) % 1;
  stage.classList.toggle('hot', me.heat >= RED);
  ['L', 'R'].forEach((k, i) => { const b = $(k); b.classList.toggle('next', on && i === next); b.firstChild.style.transform = `scale(${1.32 - t * .32},${1.5 - t * .5})`; b.firstChild.style.opacity = on && i === next ? .25 + t * .75 : 0; });
}
function draw() {
  g = ctx; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.save(); if (shake > 0 && !calm) g.translate(rnd(-1, 1) * shake * 24, rnd(-1, 1) * shake * 24);
  ({ title: drawTitle, race: drawRace, win: drawWin, lose: drawLose })[mode](); if (mode === 'race') fallArt(); g.restore();
}
let last = 0;
function loop(now) { const dt = min(.05, (now - last) / 1000 || 0); last = now; frameAt = performance.now(); step(dt); draw(); requestAnimationFrame(loop); }
new ResizeObserver(resize).observe(stage); resize(); title();
if (document.fonts) document.fonts.load('20px "Mochiy Pop One"', 'ゴールナイスペン！').catch(() => {});
requestAnimationFrame(loop);
