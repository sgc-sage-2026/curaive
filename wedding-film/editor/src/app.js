import { Engine, W, H, FPS, layout, totalFrames, cropRect, splitText } from './engine.js';
import { exportMP4, exportSupport } from './export.js';
const $ = s => document.querySelector(s), el = (t, p = {}, ...c) => { const e = Object.assign(document.createElement(t), p); e.append(...c.filter(x => x != null)); return e; };
const uid = () => Math.random().toString(36).slice(2, 9), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const IMG = /\.(jpe?g|png|webp)$/i, VID = /\.(mp4|m4v|mov|webm)$/i, AUD = /\.(mp3|wav|m4a|aac|flac|ogg)$/i, RAW = /\.(arw|cr[23]|nef|raf|dng|orf|rw2|heic|heif)$/i;

// ── 기본값 ──
const newSlot = () => ({ id: uid(), name: null, fx: .5, fy: .5, scale: 1, in: 0, sound: false });
const newScene = (key = '', dur = 3) => ({ id: uid(), key, dur, trans: 'cut', transDur: .4, zoom: false, zoomAmt: 3, bright: 0, slots: [newSlot()] });
const defaults = () => ({
  v: 1, seed: 7, hold: 0, endFade: 0, scenes: [['001', 3.5], ['002', 2], ['003', 2], ['004', 2], ['005', 3], ['006', 4]].map(a => newScene(...a)),
  title: { on: true, x: 960, y: 230, size: 170, start: .6, write: 4.5, hold: 1.4, fade: .8, color: '#C5E5F5', shadow: .55 },
  subs: [], subStyle: { size: 55, bottom: 80, color: '#C5E5F5', fade: .4, shadow: .7 },
  fx: { grainOn: true, grain: .065, scratchOn: true, scratchMax: 3, gapMin: 1.2, gapMax: 3, durMin: .1, durMax: .35, scratchOpacity: .34, dustOn: true, dust: 1, moveOn: true, move: 2.5, frameOn: true, frame: 9, rough: 1, radius: 44, gap: 14, haloOn: true, halo: .35, snowOn: false, snowCount: 90, snowOpacity: .7 },
  color: { on: true, warm: .55, fade: .5, contrast: .12, sat: .93 }, music: { name: null, vol: 1 },
});
let P = defaults(), sel = P.scenes[0].id, tab = 'scene', range = null, curSub = null;
const media = new Map(), vids = new Map(); let music = null;   // music: {name, buf, peaks}
const eng = new Engine($('#cv'));
const embedded = (() => { try { return JSON.parse($('#embedded').textContent); } catch { return null; } })();

// ── 저장소(새로고침해도 유지) ──
const DB = 'film-editor-' + (embedded?.id || 'blank'); let db = null;
const idb = (store, mode, fn) => db ? new Promise((ok, no) => { const t = db.transaction(store, mode), r = fn(t.objectStore(store)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }) : Promise.resolve();
const openDB = () => new Promise(ok => { try { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => { r.result.createObjectStore('files'); r.result.createObjectStore('kv'); }; r.onsuccess = () => { db = r.result; ok(); }; r.onerror = () => ok(); } catch { ok(); } });
let warned = false; const keepFail = () => { if (!warned) { warned = true; toast('브라우저 저장 공간이 부족해 자동 저장이 안 돼요. 작업을 마치기 전에 [프로젝트 저장]을 눌러 주세요.', 1); } };

// ── 되돌리기 ──
const past = []; let snap = JSON.stringify(P), tSave;
function changed() { refresh(); clearTimeout(tSave); tSave = setTimeout(commit, 350); }
function commit() { clearTimeout(tSave); const s = JSON.stringify(P); if (s === snap) return; past.push(snap); if (past.length > 80) past.shift(); snap = s; $('#bUndo').disabled = false; idb('kv', 'readwrite', o => o.put(s, 'project')).catch(keepFail); }
function undo() { commit(); if (!past.length) return; snap = past.pop(); P = JSON.parse(snap); $('#bUndo').disabled = !past.length; idb('kv', 'readwrite', o => o.put(snap, 'project')).catch(keepFail); rebuild(); }
const act = fn => { commit(); fn(); rebuild(); commit(); };

function toast(msg, err, ms = err ? 14000 : 5000) { const t = el('div', { className: 'toast' + (err ? ' err' : '') }, el('span', { textContent: msg })); t.append(el('button', { textContent: '✕', ariaLabel: '닫기', onclick: () => t.remove() })); $('#toasts').append(t); if (ms) setTimeout(() => t.remove(), ms); return t; }

// ── 파일 읽기 ──
const once = (t, ev, ms = 8000) => new Promise((ok, no) => { const k = setTimeout(() => no(new Error('시간 초과')), ms); t.addEventListener(ev, () => { clearTimeout(k); ok(); }, { once: true }); t.addEventListener('error', () => { clearTimeout(k); no(t.error || new Error('읽기 실패')); }, { once: true }); });
let ver = 0;
async function loadMedia(name, file) {
  const m = { name, file, url: URL.createObjectURL(file), ver: ++ver, kind: VID.test(name) || file.type.startsWith('video/') ? 'video' : 'image' };
  const th = el('canvas', { width: 224, height: 126 }), thumb = (e, w, h) => { const c = cropRect({ fx: .5, fy: .4, scale: 1 }, w, h, 224, 126); th.getContext('2d').drawImage(e, c.x, c.y, c.w, c.h, 0, 0, 224, 126); m.thumb = th.toDataURL('image/jpeg', .75); };
  if (m.kind === 'image') {
    let b = await createImageBitmap(file, { imageOrientation: 'from-image' }); const k = 3840 / Math.max(b.width, b.height);
    if (k < 1) { const s = await createImageBitmap(b, { resizeWidth: Math.round(b.width * k), resizeHeight: Math.round(b.height * k), resizeQuality: 'high' }); b.close(); b = s; }
    Object.assign(m, { el: b, w: b.width, h: b.height }); thumb(b, m.w, m.h);
  } else {
    const v = mkVideo(m.url); await once(v, 'loadeddata', 20000); if (!v.videoWidth) throw new Error('영상 화면을 읽을 수 없음');
    Object.assign(m, { w: v.videoWidth, h: v.videoHeight, dur: v.duration }); thumb(v, m.w, m.h); v.removeAttribute('src'); v.load();
  }
  const old = media.get(name); if (old) URL.revokeObjectURL(old.url); media.set(name, m); return m;
}
const mkVideo = url => { const v = el('video', { muted: true, playsInline: true, preload: 'auto' }); v.src = url; return v; };
const actx = () => actx.c ||= new AudioContext({ sampleRate: 48000 });
async function loadMusic(name, file) {
  const buf = await actx().decodeAudioData(await file.arrayBuffer()), d = buf.getChannelData(0), n = 3000, k = Math.floor(d.length / n), peaks = new Float32Array(n);
  for (let i = 0; i < n; i++) { let m = 0; for (let j = i * k; j < (i + 1) * k; j += 8) m = Math.max(m, Math.abs(d[j])); peaks[i] = m; }
  music = { name, buf, peaks }; P.music.name = name;
}
const natural = (a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true });
// 파일명 앞쪽 번호와 A/B: "★004A.jpg", "_004B.jpg" → 004 + A/B
export function parseKey(name) { const m = name.replace(/\.[^.]+$/, '').match(/^\D*?(\d+)\s*[-_]?\s*([ab])?(?![a-z0-9])/i); return m ? { key: m[1].padStart(3, '0'), ab: (m[2] || '').toUpperCase() } : null; }
async function store(name, file) { await idb('files', 'readwrite', o => o.put(file, name)).catch(keepFail); }
async function readFile(name, file) {
  if (RAW.test(name)) { toast(`${name}\n카메라 원본(RAW/HEIC) 파일은 이 편집기에서 열 수 없어요. JPG로 변환한 뒤 같은 번호로 넣어 주세요.\n맥: 미리보기 앱 → 파일 → 내보내기 → JPEG\n윈도우: Sony Imaging Edge 또는 라이트룸에서 JPG로 내보내기`, 1, 0); return null; }
  if (!IMG.test(name) && !VID.test(name)) { toast(`${name}\n지원하지 않는 형식이에요. JPG, PNG, WEBP, MP4를 넣어 주세요.`, 1); return null; }
  try { const m = await loadMedia(name, file); await store(name, file); return m; }
  catch (e) { toast(VID.test(name) ? `${name}\n이 브라우저가 영상을 읽지 못했어요. 휴대폰의 HEVC(고효율) 영상이면 최신 크롬·엣지에서 열거나, H.264 MP4로 변환해 넣어 주세요.` : `${name}\n사진을 읽지 못했어요. 파일이 손상되지 않았는지 확인해 주세요.`, 1); return null; }
}
async function addFiles(list) {
  const fs = [...list].sort(natural); if (!fs.length) return; commit(); let n = 0; const need = missing(), relink = fs.some(f => need.includes(f.name)), skipped = []; const wait = toast('파일을 읽는 중이에요…', 0, 0);
  for (const f of fs) {
    if (/\.json$/i.test(f.name)) { await loadProject(f); continue; }
    if (/\.srt$/i.test(f.name)) { importSRT(await f.text()); continue; }
    if (AUD.test(f.name) || f.type.startsWith('audio/')) { await setMusic(f); continue; }
    const m = await readFile(f.name, f); if (!m) continue; n++;
    const using = P.scenes.flatMap(s => s.slots).filter(q => q.name === f.name); if (using.length) { using.forEach(q => fit(q, m)); continue; }
    const k = parseKey(f.name); let s = k && P.scenes.find(s => s.key && +s.key === +k.key);
    if (!s) { s = newScene(k?.key || '', m.kind === 'video' ? Math.min(5, Math.max(.5, Math.floor(m.dur * 10) / 10)) : 3); const at = k ? P.scenes.findIndex(q => q.key && +q.key > +k.key) : -1; at < 0 ? P.scenes.push(s) : P.scenes.splice(at, 0, s); }
    const i = k?.ab === 'B' ? 1 : 0; if (relink && s.slots[i]?.name) { skipped.push(f.name); n--; continue; }   // 저장한 프로젝트를 복원하는 중에는 다른 파일이 자리를 뺏지 않게
    while (s.slots.length <= i) s.slots.push(newSlot());
    s.slots[i].name = f.name; fit(s.slots[i], m);
  }
  wait.remove(); rebuild(); commit(); if (n) toast(`${n}개를 ${relink ? '제자리에' : '번호 순서대로'} 넣었어요.` + (skipped.length ? `\n이 프로젝트에서 쓰지 않는 파일은 건너뛰었어요: ${skipped.join(', ')}` : ''));
}
function fit(q, m) { if (m.kind === 'video') q.in = clamp(q.in, 0, Math.max(0, m.dur - .1)); }   // 교체해도 길이·효과·크롭은 유지
async function replaceSlot(q, f) {
  let name = f.name; if (P.scenes.some(s => s.slots.some(o => o !== q && o.name === name)) && media.get(name)?.file.size !== f.size) name = name.replace(/(\.[^.]+)$/, `-${uid().slice(0, 3)}$1`);
  const m = await readFile(name, f); if (m) act(() => { const o = P.scenes.flatMap(s => s.slots).find(o => o.id === q.id); if (o) { o.name = name; fit(o, m); } });
}
async function setMusic(f) { stop(); try { await loadMusic(f.name, f); await store(f.name, f); rebuild(); commit(); } catch { toast(`${f.name}\n음악 파일을 읽지 못했어요. MP3, WAV, M4A 파일을 넣어 주세요.`, 1); } }

// ── 화면에 쓸 그림 가져오기 ──
function vid(q, m) { let v = vids.get(q.id); if (!v || v.ver !== m.ver) { v?.e.removeAttribute('src'); v = { e: mkVideo(m.url), ver: m.ver, tick: 0 }; v.e.addEventListener('seeked', () => { v.tick++; if (!playing && !exporting) refresh(); }); v.e.addEventListener('loadeddata', () => { v.tick++; if (!playing && !exporting) refresh(); }); vids.set(q.id, v); } return v; }
function source(q) { const m = q.name && media.get(q.name); if (!m) return q.name ? { msg: `${q.name} 파일을 다시 넣어주세요`, ver: 'x' } : null; if (m.kind === 'image') return { el: m.el, w: m.w, h: m.h, ver: m.ver }; const v = vid(q, m); return v.e.readyState >= 2 ? { el: v.e, w: m.w, h: m.h, ver: m.ver + ':' + v.e.currentTime + ':' + v.tick } : { msg: '영상을 불러오는 중…', ver: 'l' }; }
const vTime = (q, m, local) => Math.min(q.in + (local + .5) / FPS, m.dur - .02);
function videosAt(n) { const a = Engine.at(P, n), out = []; if (!a) return out; for (const [s, l] of [[a.s, a.local], [a.prev, a.prevLen - 1]]) if (s) for (const q of s.slots) { const m = media.get(q.name); if (m?.kind === 'video') out.push({ q, m, v: vid(q, m), t: vTime(q, m, l), held: s !== a.s }); } return out; }
async function prepare(n) {   // 정확한 프레임으로 맞춘 뒤 그리기(정지 화면·내보내기 공용)
  await Promise.all(videosAt(n).map(async ({ v, t }) => { if (v.e.readyState < 1) await once(v.e, 'loadedmetadata', 20000); if (!v.e.paused) v.e.pause(); if (Math.abs(v.e.currentTime - t) > .001) { const p = once(v.e, 'seeked', 20000); v.e.currentTime = t; await p; } else if (v.e.seeking) await once(v.e, 'seeked', 20000); if (v.e.readyState < 2) await once(v.e, 'canplay', 20000); }));
}
// ── 재생 ──
let frame = 0, playing = null, exporting = false, drawing = false, again = false;
const total = () => totalFrames(P), span = () => range ? [clamp(Math.round(range[0] * FPS), 0, total()), Math.min(Math.round(range[1] * FPS), total())] : [0, total()];
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
async function refresh() {
  if (playing || exporting) return; frame = clamp(frame, 0, Math.max(0, total() - 1)); paint();
  if (drawing) { again = true; return; } drawing = true; try { await prepare(frame); } catch { } drawing = false; if (!playing && !exporting) paint(); if (again) { again = false; refresh(); }
}
function paint() { eng.render(P, frame, source); $('#clock').textContent = `${fmt(frame / FPS)} / ${fmt(total() / FPS)}`; drawTL(); }
async function play() {
  if (playing || exporting) return; const [a, b] = span(); if (b <= a) return; if (frame < a || frame >= b - 1) frame = a;
  const c = actx(), tok = playing = { nodes: [], end: b }; await c.resume(); await prepare(frame).catch(() => { }); if (playing !== tok) return;
  const t0 = c.currentTime + .06, off = frame / FPS, gain = tok.gain = c.createGain(); gain.gain.value = +$('#vol').value; gain.connect(c.destination);
  if (music && off < music.buf.duration) { const s = c.createBufferSource(), g = c.createGain(); g.gain.value = P.music.vol; s.buffer = music.buf; s.connect(g).connect(gain); s.start(t0, off, (b - frame) / FPS); tok.nodes.push(s); }  // 음악은 항상 전체 시간축 위치에서 시작
  $('#bPlay').textContent = '❚❚ 멈춤';
  const step = () => {
    if (playing !== tok) return; const t = off + Math.max(0, c.currentTime - t0 - (c.outputLatency || 0)), n = Math.floor(t * FPS + 1e-6); if (n >= b) { frame = b - 1; stop(); return; }
    if (n !== tok.n) {
      tok.n = frame = n; const now = videosAt(n), live = new Set();
      for (const { q, m, v, t: vt, held } of now) { live.add(v); v.e.muted = !q.sound; v.e.volume = +$('#vol').value; if (held || vt >= m.dur - .05) { if (!v.e.paused) v.e.pause(); } else { if (Math.abs(v.e.currentTime - vt) > .15) v.e.currentTime = vt; if (v.e.paused) v.e.play().catch(() => { }); } }
      for (const v of vids.values()) if (!live.has(v) && !v.e.paused) v.e.pause();
      const L = layout(P), i = Engine.at(P, n).i, nx = L[i + 1]; if (nx && tok.pre !== i && nx.from - n < FPS) { tok.pre = i; for (const q of nx.s.slots) { const m = media.get(q.name); if (m?.kind === 'video') vid(q, m).e.currentTime = vTime(q, m, 0); } }
      paint();
    }
    requestAnimationFrame(step);
  }; step();
}
function stop() { const p = playing; if (!p) return; playing = null; p.nodes.forEach(s => { try { s.stop(); } catch { } }); p.gain?.disconnect(); for (const v of vids.values()) { v.e.pause(); v.e.muted = true; } $('#bPlay').textContent = '▶ 재생'; refresh(); }
function seek(n) { const was = playing; if (was) stop(); frame = clamp(Math.round(n), 0, Math.max(0, total() - 1)); refresh(); }

// ── 시간선 ──
const tl = $('#tl'), thumbs = new Map();
function drawTL() {
  const w = tl.clientWidth, h = tl.clientHeight, d = devicePixelRatio || 1; if (!w) return; if (tl.width !== Math.round(w * d)) { tl.width = Math.round(w * d); tl.height = Math.round(h * d); } const x = tl.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h);
  const T = Math.max(1, total()), X = n => n / T * w; x.font = '12px sans-serif'; x.textBaseline = 'middle';
  const sec = T / FPS, st = [1, 2, 5, 10, 20, 60].find(s => s / sec * w > 55) || 60; x.fillStyle = '#5d6f7d'; for (let s = 0; s < sec; s += st) { x.fillRect(X(s * FPS), 0, 1, 5); x.fillText(fmt(s).replace('.0', ''), X(s * FPS) + 3, 9); }
  for (const r of layout(P)) { const a = X(r.from) + 1, b = X(r.len) - 2, on = r.s.id === sel; const m = media.get(r.s.slots[0].name); x.save(); x.beginPath(); x.rect(a, 18, b, 40); x.clip(); x.fillStyle = '#cfdce5'; x.fillRect(a, 18, b, 40); if (m) { let i = thumbs.get(m.thumb); if (!i) { i = new Image; i.src = m.thumb; i.onload = drawTL; thumbs.set(m.thumb, i); } if (i.complete) for (let q = a; q < a + b; q += 71) x.drawImage(i, q, 18, 71, 40); } x.fillStyle = '#0d1b26b0'; x.fillRect(a, 44, b, 14); x.fillStyle = '#fff'; x.fillText(`${r.s.key || '·'} ${r.s.dur}초`, a + 4, 51.5); x.restore(); if (on) { x.strokeStyle = '#2f6f97'; x.lineWidth = 3; x.strokeRect(a + .5, 18.5, b - 1, 39); } }
  if (P.title.on) { const n = P.title; x.fillStyle = '#8fc3e0'; x.fillRect(X(n.start * FPS), 62, X((n.write + n.hold + n.fade) * FPS), 12); x.fillStyle = '#17384c'; x.fillText('제목', X(n.start * FPS) + 4, 68.5); }
  x.fillStyle = '#5b8d74'; for (const c of P.subs) x.fillRect(X(c.start * FPS), 62, Math.max(2, X((c.end - c.start) * FPS) - 1), 12);
  if (music) { x.fillStyle = '#7fa6bd'; for (let i = 0; i < w; i += 2) { const p = music.peaks[Math.floor(i / w * sec / music.buf.duration * music.peaks.length)] || 0; x.fillRect(i, 102 - p * 23, 1.4, p * 46 + 1); } } else { x.fillStyle = '#5d6f7d'; x.fillText('음악을 넣으면 여기에 파형이 보여요', 8, 102); }
  if (range) { const [a, b] = span(); x.fillStyle = '#f3f6f8c0'; x.fillRect(0, 0, X(a), h); x.fillRect(X(b), 0, w, h); }
  x.fillStyle = '#c2410c'; x.fillRect(X(frame) - 1, 0, 2, h);
}
const tlSeek = e => { const r = tl.getBoundingClientRect(); seek((e.clientX - r.left) / r.width * total()); const a = Engine.at(P, frame); if (a && a.s.id !== sel) { sel = a.s.id; rebuildList(); if (tab === 'scene') rebuildPanel(); } };
tl.onpointerdown = e => { tl.setPointerCapture(e.pointerId); tlSeek(e); tl.onpointermove = tlSeek; }; tl.onpointerup = tl.onpointercancel = () => tl.onpointermove = null; addEventListener('resize', drawTL);

// ── 미리보기 화면에서 직접 끌기(제목 위치 / 크롭 위치) ──
const cv = $('#cv');
cv.onpointerdown = e => {
  if (playing) return stop(); const a = Engine.at(P, frame); if (!a) return; const r = cv.getBoundingClientRect(), k = W / r.width; let px = e.clientX, py = e.clientY; cv.setPointerCapture(e.pointerId);
  const i = Math.min(a.s.slots.length - 1, Math.floor((e.clientX - r.left) / r.width * a.s.slots.length)), q = a.s.slots[i], m = media.get(q.name);
  if (tab === 'scene' && a.s.id !== sel) select(a.s.id, false);
  cv.onpointermove = v => {
    const dx = (v.clientX - px) * k, dy = (v.clientY - py) * k; px = v.clientX; py = v.clientY;
    if (tab === 'title') { P.title.x = Math.round(clamp(P.title.x + dx, 0, W)); P.title.y = Math.round(clamp(P.title.y + dy, 0, H)); }
    else if (m) { const c = cropRect(q, m.w, m.h, W / a.s.slots.length, H), sx = (m.w - c.w) * c.k, sy = (m.h - c.h) * c.k; if (sx > 1) q.fx = clamp(q.fx - dx / sx, 0, 1); if (sy > 1) q.fy = clamp(q.fy - dy / sy, 0, 1); } changed(); syncFields();
  };
};
cv.onpointerup = cv.onpointercancel = () => { cv.onpointermove = null; commit(); rebuildPanel(); };

// ── 입력 칸 ──
let syncs = []; const syncFields = () => syncs.forEach(f => f());
function F(label, get, key, min, max, step, o = {}) {
  const v = () => +(get()[key] * (o.mul || 1)).toFixed(3), set = (x, src) => { if (x === '' || !isFinite(x)) return; get()[key] = clamp(+x, min, max) / (o.mul || 1); o.on?.(); changed(); if (src !== n) n.value = v(); if (r && src !== r) r.value = v(); };
  const n = el('input', { type: 'number', min, max, step, value: v(), ariaLabel: label }), r = o.num ? null : el('input', { type: 'range', min, max, step, value: v(), ariaLabel: label });
  n.oninput = () => set(n.value, n); n.onchange = () => { n.value = v(); commit(); }; if (r) { r.oninput = () => set(r.value, r); r.onchange = commit; } syncs.push(() => { n.value = v(); if (r) r.value = v(); });
  return el('div', { className: 'f' + (r ? '' : ' n') }, el('span', { textContent: label }), r, n);
}
function C(label, get, key, re) { const i = el('input', { type: 'checkbox', checked: get()[key] }); i.onchange = () => { get()[key] = i.checked; changed(); commit(); if (re) rebuild(); }; return el('label', { className: 'ck' }, i, label); }
const B = (t, fn, c = '') => el('button', { textContent: t, className: c, onclick: fn }), G = (h, ...c) => el('div', { className: 'grp' }, h && el('h3', { textContent: h }), ...c), N = (t, w) => el('p', { className: 'note' + (w ? ' warn' : ''), textContent: t });
const color = (get) => { const i = el('input', { type: 'color', value: get().color }); i.oninput = () => { get().color = i.value; changed(); }; return el('div', { className: 'f n' }, el('span', { textContent: '글자 색' }), i); };
const pick = (id, fn) => { const i = $(id); i.value = ''; i.onchange = () => i.files.length && fn(i.files); i.click(); };

// ── 장면 목록 ──
function select(id, go = true) { sel = id; if (go) { const r = layout(P).find(r => r.s.id === id); if (r) { stop(); frame = r.from + Math.min(Math.round(r.s.trans === 'dissolve' ? r.s.transDur * FPS : 0), r.len - 1); refresh(); } } rebuildList(); if (tab !== 'scene' && go) tab = 'scene'; rebuildTabs(); rebuildPanel(); }
let dragId = null; const move = (id, to) => act(() => { const i = P.scenes.findIndex(s => s.id === id), [s] = P.scenes.splice(i, 1); P.scenes.splice(clamp(to > i ? to - 1 : to, 0, P.scenes.length), 0, s); });
function rebuildList() {
  const box = $('#scenes'), top = box.parentElement.scrollTop; box.replaceChildren(...P.scenes.map((s, i) => {
    const d = el('input', { type: 'number', min: .1, max: 600, step: .1, value: s.dur, ariaLabel: `${s.key} 길이(초)` }); d.onchange = () => act(() => { s.dur = clamp(+d.value || s.dur, .1, 600); }); d.onclick = e => e.stopPropagation(); d.onmousedown = () => { c.draggable = false; }; d.onblur = () => { c.draggable = true; }; d.onfocus = () => { if (sel === s.id) return; sel = s.id; document.querySelectorAll('.sc').forEach(q => q.classList.toggle('on', q === c)); if (tab === 'scene') rebuildPanel(); drawTL(); };
    const up = B('↑', e => { e.stopPropagation(); move(s.id, i - 1); }, 'mini'), dn = B('↓', e => { e.stopPropagation(); move(s.id, i + 2); }, 'mini'); up.ariaLabel = '위로'; dn.ariaLabel = '아래로'; up.disabled = !i; dn.disabled = i === P.scenes.length - 1;
    const c = el('div', { className: 'sc' + (s.id === sel ? ' on' : ''), draggable: true, tabIndex: 0, onclick: () => select(s.id), onkeydown: e => { if (e.target === c && e.key === 'Enter') select(s.id); } },
      el('div', { className: 'th' }, ...s.slots.map(q => { const m = media.get(q.name), t = el('i', { textContent: m ? '' : q.name ? '파일 필요' : '비어 있음' }); if (m) t.style.backgroundImage = `url(${m.thumb})`; return t; })),
      el('div', { className: 'nm', title: s.slots.map(q => q.name || '').join(' + ') }, el('b', { textContent: (s.key || '새 장면') + ' ' }), s.slots.map(q => q.name || '–').join(' + ')), el('div', { className: 'rw' }, d, '초', up, dn));
    c.ondragstart = e => { dragId = s.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id); c.classList.add('drag'); }; c.ondragend = () => { dragId = null; rebuildList(); };
    c.ondragover = e => { if (dragId) { e.preventDefault(); c.classList.add('over'); } }; c.ondragleave = () => c.classList.remove('over'); c.ondrop = e => { if (!dragId) return; e.preventDefault(); e.stopPropagation(); const id = dragId; dragId = null; const from = P.scenes.findIndex(x => x.id === id); if (id !== s.id) move(id, from < i ? i + 1 : i); }; return c;
  })); box.parentElement.scrollTop = top;
}
// ── 오른쪽 패널 ──
const TABS = { scene: '장면', title: '제목', subs: '자막', fx: '필름 효과', color: '색감' };
function rebuildTabs() { $('#tabs').replaceChildren(...Object.entries(TABS).map(([k, t]) => B(t, () => { tab = k; rebuildTabs(); rebuildPanel(); }, k === tab ? 'on' : ''))); $('#hint').textContent = tab === 'title' ? '화면을 끌어 제목 위치를 옮기세요' : tab === 'scene' ? '화면을 끌어 보이는 부분을 조절하세요' : ''; }
function rebuildPanel() {
  syncs = []; const p = $('#panel'), fx = () => P.fx, ti = () => P.title, co = () => P.color, ss = () => P.subStyle;
  if (tab === 'scene') {
    const s = P.scenes.find(s => s.id === sel); if (!s) return p.replaceChildren(N('왼쪽에서 장면을 고르세요.')); const S = () => P.scenes.find(q => q.id === s.id) || s;
    p.replaceChildren(G(`장면 ${s.key}`, F('장면 길이(초)', S, 'dur', .1, 600, .1, { num: 1, on: () => { drawTL(); } }), F('밝기', S, 'bright', -1, 1, .05)),
      ...s.slots.map((q, i) => {
        const Q = () => S().slots[i] || q, m = media.get(q.name), c = m && cropRect(q, m.w, m.h, W / s.slots.length, H), many = s.slots.length > 1;
        return G(many ? (i ? '오른쪽' : '왼쪽') : '사진·영상', el('div', { className: 'nm', textContent: q.name || '아직 비어 있어요' }), q.name && !m ? N(`"${q.name}" 파일을 다시 넣어 주세요. 설정은 그대로 남아 있어요.`, 1) : null,
          el('div', { className: 'row' }, B(q.name ? '교체' : '파일 고르기', () => pick('#fOne', f => replaceSlot(q, f[0])), 'pri'), many ? B('이쪽 빼기', () => act(() => S().slots.splice(i, 1))) : null),
          m ? F('확대', Q, 'scale', 1, 3, .01) : null, m && (m.w - c.w > 1 || q.scale > 1) ? F('좌우 위치', Q, 'fx', 0, 100, 1, { mul: 100 }) : null, m && (m.h - c.h > 1 || q.scale > 1) ? F('위아래 위치', Q, 'fy', 0, 100, 1, { mul: 100 }) : null, ...(m?.kind === 'video' ? videoUI(S, Q, m) : []));
      }),
      el('div', { className: 'row' }, s.slots.length < 2 ? B('+ 오른쪽에 한 장 더 (좌우 배치)', () => act(() => S().slots.push(newSlot()))) : B('좌우 바꾸기', () => act(() => S().slots.reverse()))),
      G('앞 장면에서 넘어올 때', el('div', { className: 'row' }, B('바로 전환(컷)', () => act(() => S().trans = 'cut'), s.trans === 'cut' ? 'pri' : ''), B('부드럽게(디졸브)', () => act(() => S().trans = 'dissolve'), s.trans === 'dissolve' ? 'pri' : '')), s.trans === 'dissolve' ? F('디졸브(초)', S, 'transDur', .3, .5, .05) : null),
      G('움직임', C('아주 느린 확대', S, 'zoom', 1), s.zoom ? F('확대 정도(%)', S, 'zoomAmt', 1, 6, .5) : N('꺼져 있으면 사진은 완전히 멈춰 있어요.')),
      el('div', { className: 'row' }, B('장면 복제', () => act(() => { const c = JSON.parse(JSON.stringify(S())); c.id = uid(); c.key = ''; c.slots.forEach(q => q.id = uid()); P.scenes.splice(P.scenes.findIndex(q => q.id === s.id) + 1, 0, c); sel = c.id; })), B('장면 삭제', () => act(() => { const i = P.scenes.findIndex(q => q.id === s.id); P.scenes.splice(i, 1); sel = P.scenes[Math.max(0, i - 1)]?.id; }))));
  } else if (tab === 'title') p.replaceChildren(C('제목 보이기', ti, 'on'), N('our wedding day — 펜으로 쓰는 순서대로 그려져요.'), G('위치와 크기', F('좌우', ti, 'x', 0, W, 1), F('위아래', ti, 'y', 0, H, 1), F('크기', ti, 'size', 60, 300, 1), color(ti), F('그림자', ti, 'shadow', 0, 1, .05)), G('시간(초)', F('쓰기 시작', ti, 'start', 0, 60, .1, { num: 1 }), F('쓰는 시간', ti, 'write', 1, 12, .1, { num: 1 }), F('유지', ti, 'hold', 0, 30, .1, { num: 1 }), F('사라지는 시간', ti, 'fade', .1, 4, .1, { num: 1 })), B('제목 다 써진 순간 보기', () => seek((P.title.start + P.title.write + .1) * FPS)));
  else if (tab === 'subs') p.replaceChildren(el('div', { className: 'row' }, B('SRT 불러오기', () => pick('#fSrt', async f => importSRT(await f[0].text())), 'pri'), B('가사 붙여넣기', pasteLyrics), B('재생하며 타이밍 맞추기', tapTiming), B('+ 지금 위치에 추가', () => act(() => { const t = +(frame / FPS).toFixed(1), c = { id: uid(), start: t, end: +(t + 3).toFixed(1), text: '' }; P.subs.push(c); sortSubs(); curSub = c.id; }))), N('가사는 자동으로 채우지 않아요. 가진 자막 파일을 불러오거나 직접 입력해 주세요.'),
    ...P.subs.map(c => { const g = () => P.subs.find(s => s.id === c.id) || c, t = el('textarea', { rows: 2, value: c.text, placeholder: '자막 내용', ariaLabel: '자막 내용' }); t.oninput = () => { g().text = t.value; changed(); }; t.onchange = commit; const num = (k, l) => { const i = el('input', { type: 'number', min: 0, step: .1, value: c[k], ariaLabel: l }); i.onchange = () => act(() => { const s = g(); s[k] = Math.max(0, +i.value || 0); if (s.end <= s.start) s.end = +(s.start + .5).toFixed(2); sortSubs(); }); return i; };
      return el('div', { className: 'sub' + (c.id === curSub ? ' on' : '') }, t, el('div', { className: 'row' }, num('start', '시작'), '~', num('end', '끝'), '초'), el('div', { className: 'row' }, B('보기', () => { curSub = c.id; seek((c.start + c.end) / 2 * FPS); rebuildPanel(); }, 'mini'), B('둘로 나누기', () => { const [a, b] = splitText(g().text); if (!b) return toast('띄어쓰기가 있어야 나눌 수 있어요.'); act(() => { const s = g(), m = +(s.start + (s.end - s.start) * a.length / (a.length + b.length)).toFixed(2); P.subs.push({ id: uid(), start: m, end: s.end, text: b }); s.end = m; s.text = a; sortSubs(); }); }, 'mini'), B('삭제', () => act(() => P.subs = P.subs.filter(s => s.id !== c.id)), 'mini'))); }),
    G('자막 모양', F('글자 크기', ss, 'size', 30, 90, 1), F('아래 여백', ss, 'bottom', 20, 400, 1), F('나타나는 시간', ss, 'fade', .1, 1.5, .1), F('그림자', ss, 'shadow', 0, 1, .05), color(ss)));
  else if (tab === 'fx') p.replaceChildren(G('', C('필름 그레인 (고운 흑백)', fx, 'grainOn'), F('세기', fx, 'grain', 0, 15, .5, { mul: 100 })), G('', C('스크래치', fx, 'scratchOn'), F('한 번에 최대', fx, 'scratchMax', 0, 4, 1), F('최소 간격(초)', fx, 'gapMin', 1, 30, .5), F('최대 간격(초)', fx, 'gapMax', 1, 30, .5), F('최소 지속(초)', fx, 'durMin', .05, 1, .05), F('최대 지속(초)', fx, 'durMax', .05, 1, .05), F('진하기', fx, 'scratchOpacity', 0, 60, 1, { mul: 100 }), N('선은 화면 가운데(30~70%)에는 생기지 않아요.')), G('', C('먼지·잔털', fx, 'dustOn'), F('양', fx, 'dust', 10, 300, 10, { mul: 100 })), G('', C('필름처럼 살짝 움직이기', fx, 'moveOn'), F('움직임(px)', fx, 'move', .5, 8, .5), N('사진과 테두리만 움직이고 제목·자막은 고정돼요.')), G('', C('빈티지 필름 테두리', fx, 'frameOn'), F('두께(px)', fx, 'frame', 2, 80, 1), F('울퉁불퉁한 정도', fx, 'rough', 0, 300, 10, { mul: 100 }), F('모서리 둥글기(px)', fx, 'radius', 0, 160, 2), F('두 장 사이 선(px)', fx, 'gap', 0, 40, 1)), G('', C('밝은 곳 번짐', fx, 'haloOn'), F('세기', fx, 'halo', 0, 100, 1, { mul: 100 })), G('', F('끝날 때 어두워지기(초)', () => P, 'endFade', 0, 6, .5)), G('', C('눈 내리는 효과', fx, 'snowOn'), F('양', fx, 'snowCount', 10, 300, 5), F('진하기', fx, 'snowOpacity', 10, 100, 5, { mul: 100 })));
  else p.replaceChildren(C('색 보정 켜기', co, 'on'), F('따뜻함', co, 'warm', 0, 100, 1, { mul: 100 }), F('바랜 느낌', co, 'fade', 0, 100, 1, { mul: 100 }), F('대비', co, 'contrast', 0, 60, 1, { mul: 100 }), F('색 진하기', co, 'sat', 50, 130, 1, { mul: 100 }), N('흰 눈과 하늘색에는 따뜻한 색이 덜 들어가도록 되어 있어요. 장면마다 밝기가 다르면 [장면] 탭의 밝기로 맞추세요.'), B('기본값으로', () => act(() => P.color = defaults().color)));
}
function videoUI(S, Q, m) {
  const out = N(''), show = () => out.textContent = `사용 구간 ${Q().in.toFixed(1)} ~ ${(Q().in + S().dur).toFixed(1)}초 (영상 전체 ${m.dur.toFixed(1)}초)` + (Q().in + S().dur > m.dur + .05 ? ' · 영상이 짧아 마지막 화면에서 멈춰요' : ''); show(); syncs.push(show);
  const e = { get end() { return Q().in + S().dur; }, set end(v) { S().dur = Math.max(.1, +(v - Q().in).toFixed(3)); } };
  return [F('시작 지점(초)', Q, 'in', 0, +Math.max(0, m.dur - .1).toFixed(1), .1, { on: show }), F('끝 지점(초)', () => e, 'end', .1, +m.dur.toFixed(2), .1, { num: 1, on: () => { show(); syncFields(); rebuildList(); } }), out,
    B('흔들림 적은 구간 찾기', e => steady(S(), Q(), m, e.target)), C('영상의 원래 소리도 넣기', Q, 'sound')];
}
// ── 흔들림 분석: 작은 화면으로 훑어 앞뒤 움직임의 급한 변화가 가장 적은 구간을 고른다 ──
async function steady(s, q, m, btn) {
  stop(); btn.disabled = true; const len = s.dur, fps = clamp(500 / m.dur, 3, 8), n = Math.floor((m.dur - .05) * fps), v = mkVideo(m.url), w = 96, h = Math.round(96 * m.h / m.w), c = el('canvas', { width: w, height: h }), x = c.getContext('2d', { willReadFrequently: true }), pr = [];
  try {
    if (m.dur <= len + .3) return toast('영상이 장면 길이와 거의 같아서 고를 구간이 없어요.');
    await once(v, 'loadeddata', 20000);
    for (let i = 0; i < n; i++) { const p = once(v, 'seeked', 20000); v.currentTime = i / fps + .001; await p; x.drawImage(v, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, a = new Float32Array(w), b = new Float32Array(h); for (let y = 0; y < h; y++) for (let k = 0; k < w; k++) { const g = d[(y * w + k) * 4 + 1]; a[k] += g / h; b[y] += g / w; } pr.push([a, b]); btn.textContent = `분석 중 ${Math.round((i + 1) / n * 100)}%`; }
    const sh = (a, b) => { const R = 14, e = []; for (let d = -R; d <= R; d++) { let t = 0, k = 0; for (let i = Math.max(1, 1 - d); i < Math.min(a.length, a.length - d); i++) { const u = (a[i] - a[i - 1]) - (b[i + d] - b[i + d - 1]); t += u * u; k++; } e.push(t / k); } const i = e.indexOf(Math.min(...e)); if (!i || i === 2 * R) return i - R; const p = e[i - 1], r = e[i + 1], z = p + r - 2 * e[i]; return i - R + (z ? (p - r) / (2 * z) : 0); };
    const mv = pr.slice(1).map((p, i) => [sh(pr[i][0], p[0]), sh(pr[i][1], p[1])]), L = Math.max(2, Math.round(len * fps)); let best = [1e9, 0];
    for (let i = 0; i + L <= mv.length; i++) { let j = 0, u = 0; for (let k = i; k < i + L; k++) { u += Math.hypot(...mv[k]); if (k > i) j += (mv[k][0] - mv[k - 1][0]) ** 2 + (mv[k][1] - mv[k - 1][1]) ** 2; } const e = Math.sqrt(j / L) + .3 * u / L; if (e < best[0]) best = [e, i / fps]; }
    act(() => { const o = P.scenes.flatMap(s => s.slots).find(o => o.id === q.id); if (o) o.in = +best[1].toFixed(1); }); select(s.id); toast(`흔들림이 가장 적은 ${best[1].toFixed(1)}초 지점부터 쓰도록 맞췄어요.`);
  } catch { toast('영상을 분석하지 못했어요. 시작 지점을 직접 맞춰 주세요.', 1); } finally { v.removeAttribute('src'); v.load(); btn.disabled = false; btn.textContent = '흔들림 적은 구간 찾기'; }
}
// ── 자막 ──
// 붙여넣은 글을 한 줄 = 자막 하나로 넣는다. 기존 자막 칸의 시간은 그대로 두고 글만 채운다.
function fillLyrics(text) {
  const L = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean); if (!L.length) return; act(() => {
    L.forEach((t, i) => { if (P.subs[i]) P.subs[i].text = t; else { const a = P.subs.at(-1)?.end ?? frame / FPS; P.subs.push({ id: uid(), start: +a.toFixed(2), end: +(a + 4).toFixed(2), text: t }); } });
    for (let i = L.length; i < P.subs.length; i++) P.subs[i].text = ''; tab = 'subs';
  }); toast(`${L.length}줄을 넣었어요. 노래와 어긋나면 [재생하며 타이밍 맞추기]를 눌러 주세요.`);
}
function pasteLyrics() {
  const t = el('textarea', { rows: 14, value: P.subs.map(s => s.text).filter(Boolean).join('\n'), placeholder: '한 줄이 자막 하나가 돼요', ariaLabel: '가사' }); t.style.width = '100%';
  const d = el('dialog', {}, el('h2', { textContent: '가사 붙여넣기' }), el('p', { textContent: '한 줄에 한 소절씩 붙여넣어 주세요. 빈 줄은 무시해요.' }), t, el('div', { className: 'row' }, B('넣기', () => { const v = t.value; d.close(); fillLyrics(v); }, 'pri'), B('취소', () => d.close())));
  d.onclose = () => d.remove(); document.body.append(d); d.showModal(); t.focus();
}
// 노래를 들으며 소절이 시작될 때마다 버튼(또는 Enter)을 누르면 그 순간이 자막 시작이 된다.
function tapTiming() {
  const Q = P.subs.filter(s => s.text.trim()).map(s => s.id); if (!Q.length) return toast('먼저 [가사 붙여넣기]로 가사를 넣어 주세요.');
  commit(); range = null; let i = Math.max(0, Q.indexOf(curSub)); const get = k => P.subs.find(s => s.id === Q[k]), now = el('div'), hit = B('지금 시작! (Enter)', tap, 'pri'), box = el('div', { className: 'tapbox' }, now, el('div', { className: 'row' }, hit, B('끝내기', done)));
  const show = () => { now.textContent = i < Q.length ? `다음 소절(${i + 1}/${Q.length}): ${get(i).text}` : '마지막 소절까지 맞췄어요.'; hit.disabled = i >= Q.length; };
  function tap() { if (i >= Q.length || !playing) return; const t = +(frame / FPS).toFixed(2), s = get(i), pv = i && get(i - 1); if (pv && t <= pv.start) return; const d = t - s.start, at = P.subs.indexOf(s); for (const q of P.subs.slice(at)) { q.start = +(q.start + d).toFixed(2); q.end = +(q.end + d).toFixed(2); } if (pv && pv.end > t) pv.end = t; i++; show(); }
  function key(e) { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) tap(); } }
  function done() { removeEventListener('keydown', key, true); stop(); box.remove(); sortSubs(); rebuild(); commit(); }
  addEventListener('keydown', key, true); document.body.append(box); show(); stop(); seek(Math.max(0, get(i).start - 3) * FPS); play();
}
const sortSubs = () => P.subs.sort((a, b) => a.start - b.start);
export function parseSRT(t) { const sec = s => { const m = s.match(/(?:(\d+):)?(\d+):(\d+)[,.](\d+)/); return (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] + +('0.' + m[4]); }; return t.replace(/^\uFEFF/, '').replace(/\r/g, '').split(/\n\s*\n/).flatMap(b => { const l = b.trim().split('\n'), i = l.findIndex(q => q.includes('-->')); if (i < 0) return []; const m = l[i].match(/([\d:,.]+)\s*-->\s*([\d:,.]+)/); if (!m) return []; const text = l.slice(i + 1).join('\n').replace(/<[^>]+>/g, '').trim(); try { return text ? [{ id: uid(), start: sec(m[1]), end: sec(m[2]), text }] : []; } catch { return []; } }); }
function importSRT(t) { const a = parseSRT(t); if (!a.length) return toast('자막을 찾지 못했어요. SRT 형식인지 확인해 주세요.', 1); act(() => { P.subs = a; sortSubs(); tab = 'subs'; }); toast(`자막 ${a.length}개를 불러왔어요.` + (a.at(-1).end > total() / FPS ? '\n장면 전체보다 뒤에 있는 자막은 장면을 더 넣으면 보여요.' : '')); }

// ── 프로젝트 저장·불러오기 ──
function download(blob, name) { const a = el('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
function merge(d, s) { if (Array.isArray(d) || typeof d !== 'object' || !d) return s === undefined ? d : s; const o = { ...d }; for (const k in s || {}) o[k] = k in d ? merge(d[k], s[k]) : s[k]; return o; }
function adopt(j) { if (!Array.isArray(j?.scenes)) throw 0; const p = merge(defaults(), j); p.scenes = j.scenes.map(s => { const n = merge(newScene(), s); n.slots = (s.slots?.length ? s.slots : [{}]).slice(0, 2).map(q => merge(newSlot(), q)); return n; }); return p; }
async function loadProject(f) {
  let p; try { p = adopt(JSON.parse(await f.text())); } catch { return toast('이 편집기에서 저장한 프로젝트 파일이 아니에요.', 1); }
  stop(); commit(); P = p; sel = P.scenes[0]?.id; await fetchFiles(); rebuild(); commit(); const miss = missing(); toast(miss.length ? `설정을 불러왔어요. 이제 아래 파일을 한꺼번에 넣어 주세요.\n${miss.join(', ')}` : '프로젝트를 불러왔어요.', 0, 9000);
}
const missing = () => [...new Set([...P.scenes.flatMap(s => s.slots).filter(q => q.name && !media.has(q.name)).map(q => q.name), ...(P.music.name && music?.name !== P.music.name ? [P.music.name] : [])])];
async function fetchFiles() { for (const name of missing()) { const f = await idb('files', 'readonly', o => o.get(name)).catch(() => null); if (f) try { name === P.music.name ? await loadMusic(name, f) : await loadMedia(name, f); } catch { } } if (music && music.name !== P.music.name) music = null; }

// ── 내보내기 ──
let job = null;
async function openExport() {
  stop(); const D = $('#dlg'), T = total() / FPS, empty = P.scenes.flatMap(s => s.slots.filter(q => !media.has(q.name)).map(() => s.key || '새 장면')), sup = await exportSupport();
  const box = el('div'), warn = !sup.ok ? sup.why : empty.length ? `비어 있는 장면이 있어요: ${[...new Set(empty)].join(', ')}\n파일을 넣거나 장면을 삭제한 뒤 내보내 주세요.` : !T ? '장면을 먼저 넣어 주세요.' : '';
  const opts = [['전체', 0, T]]; if (T > 20) for (let a = 0; a < T; a += 20) opts.push([`${fmt(a)} ~ ${fmt(Math.min(T, a + 20))}`, a, Math.min(T, a + 20)]);
  const s = el('select', {}, ...opts.map(([t], i) => el('option', { value: i, textContent: t })), el('option', { value: 'x', textContent: '직접 정하기' })), a = el('input', { type: 'number', min: 0, max: T, step: .1, value: range?.[0] ?? 0 }), b = el('input', { type: 'number', min: 0, max: T, step: .1, value: +(range?.[1] ?? T).toFixed(2) }), c = el('span', { hidden: true }, a, ' ~ ', b, ' 초');
  if (range) { const i = opts.findIndex(o => Math.abs(o[1] - range[0]) < .01 && Math.abs(o[2] - range[1]) < .01); s.value = i < 0 ? 'x' : i; } c.hidden = s.value !== 'x'; s.onchange = () => c.hidden = s.value !== 'x';
  const go = B('내보내기 시작', async () => {
    const [f, t] = s.value === 'x' ? [clamp(+a.value, 0, T), clamp(+b.value, 0, T)] : opts[s.value].slice(1); if (t - f < .1) return toast('끝 시간이 시작 시간보다 뒤여야 해요.', 1);
    const bar = el('progress', { max: 1, value: 0 }), st = N('준비 중…'), cancel = B('취소', () => job?.abort()); box.replaceChildren(el('h2', { textContent: '영상을 만드는 중' }), bar, st, N('이 창을 닫거나 다른 탭으로 옮기지 말아 주세요.'), cancel); exporting = true; job = new AbortController(); const t0 = performance.now();
    try {
      const blob = await renderRange(f, t, job.signal, (n, N_) => { bar.value = n / N_; const el_ = (performance.now() - t0) / 1000; st.textContent = `${n} / ${N_} 프레임` + (n > 24 ? ` · 약 ${Math.ceil(el_ / n * (N_ - n))}초 남음` : ''); });
      const name = `식전영상_${f.toFixed(1)}-${t.toFixed(1)}초.mp4`; download(blob, name); box.replaceChildren(el('h2', { textContent: '완성됐어요' }), N(`${name} · ${(blob.size / 1048576).toFixed(1)}MB\n다운로드 폴더에 저장됐어요. 식장에 보내기 전에 처음부터 끝까지 한 번 재생해 보세요.`), el('div', { className: 'row' }, B('다시 저장', () => download(blob, name)), B('닫기', () => D.close(), 'pri')));
    } catch (e) { if (job.signal.aborted) D.close(); else { console.error(e); box.replaceChildren(el('h2', { textContent: '내보내지 못했어요' }), N(String(e?.message || e), 1), B('닫기', () => D.close())); } } finally { exporting = false; job = null; refresh(); }
  }, 'go'); go.disabled = !!warn;
  const w = N(warn, 1); w.style.whiteSpace = 'pre-line'; box.append(el('h2', { textContent: 'MP4로 내보내기' }), N('1920×1080 · 24fps · H.264 영상 + AAC 음악'), el('label', { className: 'o' }, '구간', s, c), !P.music.name ? N('음악이 없어서 소리 없이 저장돼요.') : null, warn ? w : null, el('div', { className: 'row' }, go, B('닫기', () => D.close()))); D.replaceChildren(box); D.oncancel = e => { if (exporting) e.preventDefault(); }; D.showModal();
}
async function renderRange(from, to, signal, onProgress) {
  const n0 = Math.round(from * FPS), n1 = Math.min(Math.round(to * FPS), total()); await document.fonts.ready;
  return exportMP4({ canvas: cv, frames: n1 - n0, fps: FPS, signal, onProgress, draw: async i => { frame = n0 + i; await prepare(frame); eng.render(P, frame, source); }, audio: await mixAudio(n0 / FPS, (n1 - n0) / FPS) });
}
async function mixAudio(from, len) {
  const L = layout(P), extra = L.flatMap(r => r.s.slots.filter(q => q.sound && media.get(q.name)?.kind === 'video').map(q => ({ r, q, m: media.get(q.name) }))); if (!music && !extra.length) return null;
  const o = new OfflineAudioContext(2, Math.round(len * 48000), 48000), put = (buf, at, off, dur, v) => { const cut = Math.max(0, from - at); at = Math.max(0, at - from); off += cut; dur = Math.min(dur - cut, buf.duration - off, len - at); if (dur <= 0) return; const s = o.createBufferSource(), g = o.createGain(); s.buffer = buf; g.gain.value = v; s.connect(g).connect(o.destination); s.start(at, off, dur); };
  if (music) put(music.buf, 0, 0, music.buf.duration, P.music.vol);
  for (const { r, q, m } of extra) try { put(await o.decodeAudioData(await m.file.arrayBuffer()), r.from / FPS, q.in, r.len / FPS, 1); } catch { }
  return o.startRendering();
}
// ── 전체 다시 그리기 ──
function rebuildChips() { const T = total() / FPS, C_ = [['전체', null]]; if (T > 20) for (let a = 0; a < T; a += 20) C_.push([`${fmt(a).replace('.0', '')}~${fmt(Math.min(T, a + 20)).replace('.0', '')}`, [a, Math.min(T, a + 20)]]); if (range && !C_.some(c => c[1]?.[0] === range[0])) range = null; $('#chips').replaceChildren(el('small', { textContent: '재생 구간' }), ...C_.map(([t, r]) => B(t, () => { stop(); range = r; if (r) seek(r[0] * FPS); rebuildChips(); drawTL(); }, String(r) === String(range) ? 'on' : ''))); }
function rebuildMusic() { const h = F('마지막 화면 더 유지(초)', () => P, 'hold', 0, 60, .5, { num: 1, on: rebuildChips }); h.style.margin = 0; $('#music').replaceChildren(el('span', { textContent: music ? `♪ ${music.name} (${fmt(music.buf.duration)})` : P.music.name ? `♪ "${P.music.name}" 파일을 다시 넣어 주세요` : '♪ 음악이 없어요' }), B(music ? '음악 바꾸기' : '음악 넣기', () => pick('#fMusic', f => setMusic(f[0])), 'mini'), el('span', { className: 'sp' }), h); }
function rebuild() { if (!P.scenes.some(s => s.id === sel)) sel = P.scenes[0]?.id; const ids = new Set(P.scenes.flatMap(s => s.slots.map(q => q.id))); for (const [k, v] of vids) if (!ids.has(k)) { v.e.pause(); v.e.removeAttribute('src'); vids.delete(k); } rebuildList(); rebuildTabs(); rebuildPanel(); rebuildMusic(); rebuildChips(); refresh(); }

$('#bAdd').onclick = () => pick('#fAny', addFiles); $('#bUndo').onclick = undo; $('#bUndo').disabled = true; $('#bPlay').onclick = () => playing ? stop() : play(); $('#bHead').onclick = () => seek(span()[0]);
$('#bScene').onclick = () => act(() => { const k = Math.max(0, ...P.scenes.map(s => +s.key || 0)) + 1, s = newScene(String(k).padStart(3, '0')); P.scenes.push(s); sel = s.id; tab = 'scene'; });
$('#bSave').onclick = () => { commit(); download(new Blob([JSON.stringify(P, null, 1)], { type: 'application/json' }), '식전영상_프로젝트.json'); toast('설정을 저장했어요. 사진·영상·음악 파일은 따로 보관해 주세요. 불러온 뒤 같은 파일을 다시 넣으면 그대로 이어집니다.', 0, 9000); };
$('#bLoad').onclick = () => pick('#fJson', f => loadProject(f[0])); $('#bExport').onclick = openExport; $('#vol').oninput = e => { if (playing) playing.gain.gain.value = +e.target.value; };
addEventListener('keydown', e => { if (e.target.closest('input,textarea,select,dialog')) return; if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); playing ? stop() : play(); } if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); } });
let depth = 0; const isFile = e => !dragId && e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', e => { if (isFile(e)) { depth++; $('#drop').classList.add('on'); } }); addEventListener('dragleave', e => { if (isFile(e) && --depth <= 0) { depth = 0; $('#drop').classList.remove('on'); } }); addEventListener('dragover', e => { if (isFile(e)) e.preventDefault(); });
addEventListener('drop', e => { if (!isFile(e)) return; e.preventDefault(); depth = 0; $('#drop').classList.remove('on'); addFiles(e.dataTransfer.files); }); addEventListener('beforeunload', e => { if (exporting) e.preventDefault(); });

(async () => {
  await openDB(); await document.fonts.load('700 55px FilmSerif', '가a').catch(() => { }); let j = await idb('kv', 'readonly', o => o.get('project')).catch(() => null);
  if (!j && embedded?.project) {
    j = JSON.stringify(embedded.project);
    for (const f of embedded.files) { const b = atob(f.data), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); const file = new File([u], f.name, { type: f.type }); await store(f.name, file); try { AUD.test(f.name) ? await loadMusic(f.name, file) : await loadMedia(f.name, file); } catch { toast(`${f.name}을 읽지 못했어요.`, 1); } }
  }
  if (j) try { P = adopt(JSON.parse(j)); } catch { } sel = P.scenes[0]?.id; await fetchFiles(); snap = JSON.stringify(P); rebuild(); window.FILM.ready = true;
})();
window.FILM = { get P() { return P; }, set P(v) { P = adopt(v); rebuild(); commit(); }, addFiles, renderRange, mixAudio, parseKey, parseSRT, total, missing, seek, eng, media, source, play, stop, get frame() { return frame; }, draw: async n => { exporting = true; frame = n; await prepare(n); eng.render(P, n, source); }, ready: false };
