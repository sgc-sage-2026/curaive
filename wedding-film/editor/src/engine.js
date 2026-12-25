// 미리보기와 내보내기가 함께 쓰는 그리기 엔진. 모든 효과는 프레임 번호로만 결정된다(= 언제 그려도 같은 그림).
export const W = 1920, H = 1080, FPS = 24;
const T = TITLE_DATA;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const mk = (w = W, h = H) => Object.assign(document.createElement('canvas'), { width: w, height: h });
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const sceneFrames = s => Math.max(1, Math.round(s.dur * FPS));
export function layout(P) { let n = 0; return P.scenes.map(s => { const r = { s, from: n, len: sceneFrames(s) }; n += r.len; return r; }); }
export const totalFrames = P => P.scenes.reduce((a, s) => a + sceneFrames(s), 0) + Math.round((P.hold || 0) * FPS);

const HW = 240, HH = 135;   // 번짐 계산용 작은 화면
const FRAG = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D A,B,X,S,HA,HB; uniform float mixv,brA,brB,halo,radius,dim,warm,fade,contr,sat,gradeOn,grain,border,textOn,snowOn,rough,splitA,splitB; uniform int fr; uniform vec4 weave; uniform vec4 dst[6]; uniform float dstA[6];
uniform vec4 scr[4]; uniform float scrA[4]; in vec2 uv; out vec4 o;
uint h(uvec3 v){v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;return v.z;}
float n1(ivec2 p){uint a=h(uvec3(uint(p.x+9),uint(p.y+9),uint(fr)));return (float(a&0xffffu)+float(a>>16u))/65535.-1.;}
float h2(ivec2 p){return float(h(uvec3(uint(p.x+99),uint(p.y+99),5u))&0xffffu)/65535.;}
float vn(vec2 p){ivec2 i=ivec2(floor(p));vec2 f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+ivec2(1,0)),f.x),mix(h2(i+ivec2(0,1)),h2(i+ivec2(1,1)),f.x),f.y);}
float box(vec2 p,vec2 a,vec2 b){vec2 q=abs(p-(a+b)*.5)-(b-a)*.5+radius;return length(max(q,0.))+min(max(q.x,q.y),0.)-radius;}
// 필름 창: 한 장이면 창 하나, 두 장이면 나란한 창 두 개(사이가 필름 줄). split = 줄 두께
float gate(vec2 p,float split){float t=border*.8;if(split<=0.)return box(p,vec2(border,t),vec2(1920.-border,1080.-t));
  return min(box(p,vec2(border,t),vec2(960.-split*.5,1080.-t)),box(p,vec2(960.+split*.5,t),vec2(1920.-border,1080.-t)));}
vec3 br(vec3 c,float b){return pow(clamp(c,0.,1.),vec3(exp2(-b)));}
vec3 grade(vec3 c){
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(c,c*c*(3.-2.*c),contr); 
  c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,sat);
  float blue=smoothstep(.02,.16,c.b-c.r), hi=smoothstep(.55,.86,l);
  c+=warm*(1.-hi)*(1.-.85*blue)*vec3(.075,.022,-.05);          // 온기: 중간·어두운 곳만, 하늘과 흰 눈은 제외
  c=mix(c,vec3(dot(c,vec3(.2126,.7152,.0722))),.35*hi*(1.-smoothstep(.06,.2,c.b-c.r))); // 흰 눈은 중립으로
  c=mix(c,vec3(.085,.074,.066)+c*vec3(.885,.892,.9),fade);     // 살짝 바랜 검정
  return c;}
void main(){
  vec2 im=(uv-.5)*weave.z+.5+weave.xy/vec2(1920.,1080.);   // 필름이 살짝 떠다니는 움직임(글자는 고정)
  vec3 c=br(texture(A,im).rgb,brA); if(mixv<1.)c=mix(br(texture(B,im).rgb,brB),c,mixv);
  if(gradeOn>.5)c=grade(c);
  if(halo>0.){vec3 g=texture(HA,im).rgb; if(mixv<1.)g=mix(texture(HB,im).rgb,g,mixv);
    c+=(1.-clamp(c,0.,1.))*g*halo*vec3(1.,.62,.45);}          // 밝은 곳이 어두운 쪽으로 살짝 번짐(필름 헐레이션)
  if(snowOn>.5){vec4 s=texture(S,uv);c=c*(1.-s.a)+s.rgb;}
  ivec2 p=ivec2(gl_FragCoord.xy);
  if(grain>0.){float g=n1(p)*.5+(n1(p+ivec2(1,0))+n1(p-ivec2(1,0))+n1(p+ivec2(0,1))+n1(p-ivec2(0,1)))*.22;
    float l=dot(c,vec3(.33));c+=g*grain*(.45+2.2*l*(1.-l));}   // 흑백 노이즈: RGB에 같은 값
  vec2 px=vec2(uv.x*1920.,uv.y*1080.);
  for(int i=0;i<4;i++){if(scrA[i]>0.){float d=abs(px.x-scr[i].x);float e=smoothstep(scr[i].y,scr[i].y+60.,px.y)*(1.-smoothstep(scr[i].z-60.,scr[i].z,px.y));
    c=mix(c,vec3(.95),scrA[i]*e*(1.-smoothstep(scr[i].w*.5,scr[i].w*.5+.8,d)));}}
for(int i=0;i<6;i++){if(dstA[i]!=0.){vec2 e=px-dst[i].xy;float a=dst[i].w;e=mat2(cos(a),sin(a),-sin(a),cos(a))*e;e.y+=e.x*e.x*.018;float d=length(e/vec2(dst[i].z,1.6+dst[i].z*.12))+(vn(px*.45)-.5)*.7;
    c=mix(c,dstA[i]>0.?vec3(.96):vec3(.06,.045,.035),abs(dstA[i])*(1.-smoothstep(.55,1.1,d)));}}   // 먼지·잔털
  if(border>0.){vec2 q=px+weave.xy*.45;float w=((vn(q/31.)-.5)*3.4+(vn(q/9.)-.5)*1.5)*rough;
    float a=smoothstep(-1.1,1.1,gate(q,splitA)+w);if(mixv<1.)a=mix(smoothstep(-1.1,1.1,gate(q,splitB)+w),a,mixv);
    c=mix(c,vec3(.142,.099,.071)*(.82+.36*vn(q/5.)),a);}
  if(textOn>.5){vec4 t=texture(X,uv);c=c*(1.-t.a)+t.rgb;}
  c*=dim;
  o=vec4(clamp(c,0.,1.),1.);}`;
const VERT = `#version 300 es
in vec2 p; out vec2 uv; void main(){uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}`;

// 필기 획: 전체 길이를 미리 계산(획 사이 짧은 쉼, 단어 사이 조금 긴 쉼)
const strokes = []; let penTotal = 0;
for (const s of T.strokes) {
  if (!s) { penTotal += 130; continue; }
  const acc = [0]; for (let i = 2; i < s.length; i += 2) acc.push(acc.at(-1) + Math.hypot(s[i] - s[i - 2], s[i + 1] - s[i - 1]));
  strokes.push({ s, acc, at: penTotal, len: acc.at(-1) }); penTotal += acc.at(-1) + 45;
}
penTotal -= 45;

export class Engine {
  constructor(canvas) {
    this.canvas = canvas; canvas.width = W; canvas.height = H;
    const g = this.g = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
    if (!g) throw new Error('이 브라우저에서는 WebGL2를 쓸 수 없어요. 최신 크롬이나 엣지에서 열어 주세요.');
    const sh = (t, src) => { const s = g.createShader(t); g.shaderSource(s, src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s)); return s; };
    const p = this.p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, VERT)); g.attachShader(p, sh(g.FRAGMENT_SHADER, FRAG)); g.linkProgram(p); g.useProgram(p);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    const a = g.getAttribLocation(p, 'p'); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
    this.u = new Proxy({}, { get: (o, k) => k in o ? o[k] : (o[k] = g.getUniformLocation(p, k)) });
    this.L = {};
    ['A', 'B', 'X', 'S', 'HA', 'HB'].forEach((n, i) => {
      const tex = g.createTexture(); g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, tex);
      for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
      g.uniform1i(this.u[n], i); const c = i > 3 ? mk(HW, HH) : mk(); this.L[n] = { c, x: c.getContext('2d', { willReadFrequently: i > 3 }), i, sig: null };
      this.upload(n);
    });
    this.mask = mk(); this.glyph = new Path2D(T.glyph);
  }
  upload(n) { const g = this.g, l = this.L[n]; g.activeTexture(g.TEXTURE0 + l.i); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, l.c); }
  // 어떤 장면들이 이 프레임에 필요한가
  static at(P, n) {
    const L = layout(P); if (!L.length) return null;
    let i = L.findIndex(r => n < r.from + r.len); if (i < 0) i = L.length - 1;
    const r = L[i], local = Math.min(n - r.from, r.len - 1), out = { i, s: r.s, local, len: r.len, mix: 1 };
    if (i && r.s.trans === 'dissolve') { const d = Math.min(Math.round(r.s.transDur * FPS), r.len); if (local < d) { out.mix = smooth((local + 1) / (d + 1)); out.prev = L[i - 1].s; out.prevLen = L[i - 1].len; } }
    return out;
  }
  // source(slot) -> {el,w,h,ver} | null
  drawScene(name, s, local, len, source, fx) {
    const l = this.L[name], x = l.x, src = s.slots.map(source);
    const sig = JSON.stringify([s.id, s.slots.map((q, i) => [q.id, q.fx, q.fy, q.scale, src[i]?.ver]), s.zoom ? [local, len, s.zoomAmt] : 0, fx.haloOn]);
    if (sig === l.sig) return; l.sig = sig;
    x.fillStyle = '#1b2229'; x.fillRect(0, 0, W, H); x.imageSmoothingQuality = 'high';
    const k = s.slots.length;
    s.slots.forEach((q, i) => {
      const x0 = Math.round(W * i / k), w = Math.round(W * (i + 1) / k) - x0, m = src[i];
      if (!m?.el) { x.fillStyle = i % 2 ? '#26303a' : '#1f2830'; x.fillRect(x0, 0, w, H); x.fillStyle = '#9fb6c6'; x.textAlign = 'center'; x.font = '600 54px sans-serif'; x.fillText(m?.msg || `${s.key || ''} 사진·영상을 넣어주세요`, x0 + w / 2, H / 2, w - 60); return; }
      const c = cropRect(q, m.w, m.h, w, H, s.zoom ? 1 + s.zoomAmt / 100 * (local / Math.max(1, len - 1)) : 1);
      x.drawImage(m.el, c.x, c.y, c.w, c.h, x0, 0, w, H);
    });
    this.upload(name); if (fx.haloOn) this.drawHalo('H' + name, l.c);
  }
  // 아주 밝은 부분만 골라 부드럽게 흐린다(상자 흐림 3번 = 가우시안에 가까움)
  drawHalo(name, src) {
    const l = this.L[name], x = l.x, n = HW * HH, r = 5, k = 1 / (2 * r + 1); x.drawImage(src, 0, 0, HW, HH); const im = x.getImageData(0, 0, HW, HH), d = im.data;
    for (let c = 0; c < 3; c++) {
      let a = new Float32Array(n), b = new Float32Array(n);
      for (let i = 0; i < n; i++) { const p = i * 4; a[i] = d[p + c] * smooth(((d[p] * .2126 + d[p + 1] * .7152 + d[p + 2] * .0722) / 255 - .6) / .35); }
      for (let z = 0; z < 6; z++) { const h = z % 2 === 0, N = h ? HW : HH, M = h ? HH : HW, st = h ? 1 : HW, ln = h ? HW : 1; for (let j = 0; j < M; j++) { const o = j * ln; let s = 0; for (let i = -r; i <= r; i++) s += a[o + clamp(i, 0, N - 1) * st]; for (let i = 0; i < N; i++) { b[o + i * st] = s * k; s += a[o + Math.min(N - 1, i + r + 1) * st] - a[o + Math.max(0, i - r) * st]; } } [a, b] = [b, a]; }
      this.haloTmp ||= []; this.haloTmp[c] = a;
    }
    for (let i = 0; i < n; i++) { const p = i * 4; for (let c = 0; c < 3; c++) d[p + c] = this.haloTmp[c][i]; d[p + 3] = 255; }
    x.putImageData(im, 0, 0); this.upload(name);
  }
  drawTitle(x, t, n) {
    const q = t - n.start, end = n.write + n.hold; if (!n.on || q <= 0 || q >= end + n.fade) return false;
    const k = n.size / T.size, m = this.mask, y = m.getContext('2d'), e = clamp(q / n.write, 0, 1), pen = penTotal * (e * .8 + smooth(e) * .2);
    y.setTransform(1, 0, 0, 1, 0, 0); y.globalCompositeOperation = 'source-over'; y.clearRect(0, 0, W, H);
    y.setTransform(k, 0, 0, k, n.x - T.width * k / 2, n.y + 55 * k); y.lineCap = y.lineJoin = 'round'; y.strokeStyle = '#fff';
    if (e < 1) {
      y.lineWidth = 27; y.beginPath();
      for (const s of strokes) {
        const d = pen - s.at; if (d <= 0) break; y.moveTo(s.s[0], s.s[1]);
        for (let i = 1; i < s.acc.length; i++) {
          if (s.acc[i] <= d) { y.lineTo(s.s[2 * i], s.s[2 * i + 1]); continue; }
          const f = (d - s.acc[i - 1]) / (s.acc[i] - s.acc[i - 1] || 1); y.lineTo(s.s[2 * i - 2] + f * (s.s[2 * i] - s.s[2 * i - 2]), s.s[2 * i - 1] + f * (s.s[2 * i + 1] - s.s[2 * i - 1])); break;
        }
      }
      y.stroke(); y.globalCompositeOperation = 'source-in';
    }
    y.fillStyle = n.color; y.fill(this.glyph);
    x.save(); x.globalAlpha = 1 - smooth((q - end) / Math.max(.01, n.fade)); x.shadowColor = `rgba(20,42,66,${n.shadow})`; x.shadowBlur = 16; x.shadowOffsetY = 2; x.drawImage(m, 0, 0); x.restore();
    return true;
  }
  drawSubs(x, t, P) {
    let any = false; const S = P.subStyle;
    for (const c of P.subs) {
      if (t < c.start || t >= c.end || !c.text.trim()) continue;
      const f = Math.min(S.fade, (c.end - c.start) / 2) || .01, a = smooth(Math.min((t - c.start + 1 / FPS) / f, (c.end - t) / f)); any = true;
      x.save(); x.globalAlpha = a; x.font = `700 ${S.size}px FilmSerif, 'Nanum Myeongjo', 'AppleMyungjo', Batang, serif`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = S.color;
      x.lineJoin = 'round'; x.lineWidth = 5; x.strokeStyle = `rgba(16,34,54,${S.shadow * .45})`;
      const lines = c.text.split('\n').flatMap(q => wrap(x, q.trim(), W - 280)), lh = S.size * 1.4;
      lines.forEach((q, i) => { const y = H - S.bottom - S.size * .2 - (lines.length - 1 - i) * lh; 
        // 흰 배경에서도 읽히도록: 넓고 옅은 그림자 + 가는 그림자 + 아주 얇은 어두운 테두리
        x.shadowColor = `rgba(16,34,54,${S.shadow})`; x.shadowBlur = 40; x.shadowOffsetY = 0; x.strokeText(q, W / 2, y); x.shadowBlur = 12; x.shadowOffsetY = 2; x.fillText(q, W / 2, y); x.shadowColor = 'transparent'; x.fillText(q, W / 2, y); }); x.restore();
    }
    return any;
  }
  drawSnow(t, f, seed) {
    const l = this.L.S, x = l.x, r = rng(seed + 77); x.clearRect(0, 0, W, H);
    for (let i = 0; i < Math.round(f.snowCount); i++) {
      const z = .4 + r() * r() * .9, sp = 55 + 85 * z, x0 = r() * W, y0 = r() * (H + 60), ph = r() * 6.28, y = (y0 + t * sp) % (H + 60) - 30, X = (x0 + Math.sin(t * .5 + ph) * 28 * z + W) % W, R = 1.6 + 4 * z;
      const g = x.createRadialGradient(X, y, 0, X, y, R * 1.6); g.addColorStop(0, `rgba(255,255,255,${f.snowOpacity})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(X - 9, y - 9, 18, 18);
    }
    this.upload('S');
  }
  // 스크래치 시간표: 간격·지속·위치를 씨앗값으로 고정. 화면 가운데(30~70%)는 항상 피한다.
  scratches(P, n) {
    const f = P.fx, out = []; if (!f.scratchOn || f.scratchMax < 1) return out;
    const r = rng(P.seed), t = n / FPS; let c = 0;
    while (c <= t) {
      c += f.gapMin + r() * Math.max(0, f.gapMax - f.gapMin);
      const cnt = 1 + Math.floor(r() * f.scratchMax * .999), d = f.durMin + r() * Math.max(0, f.durMax - f.durMin);
      for (let i = 0; i < cnt; i++) { const e = .03 + r() * .27, a = r() * .5, x = r() < .5 ? e : 1 - e, len = .3 + r() * .6, w = 1 + r() * .8, op = .6 + r() * .4; if (t >= c && t < c + d) out.push({ x: Math.round(x * W) + .5, y0: a * H - 60, y1: Math.min(1.1, a + len) * H, w, a: f.scratchOpacity * op }); }
      c = Math.max(c + d, c + .05);
    }
    return out.slice(0, 4);
  }
  // 필름 흔들림: 느린 사인 몇 개 + 아주 작은 프레임별 떨림. 프레임 번호로만 정해진다.
  weave(P, n) {
    const f = P.fx, a = f.moveOn ? f.move : 0, t = n / FPS, j = rng(P.seed * 977 + (n >> 1)); if (!a) return [0, 0, 1, 0];
    const x = .55 * Math.sin(t * 2.1 + 1) + .3 * Math.sin(t * 4.7 + 2.2) + (j() - .5) * .3, y = .6 * Math.sin(t * 1.7) + .35 * Math.sin(t * 5.3 + .7) + (j() - .5) * .4;
    return [x * a, y * a, 1 - 2.6 * a / H, 0];   // 가장자리가 비지 않게 그만큼만 확대
  }
  // 먼지·잔털: 한 번에 2프레임만 스치고, 얼굴이 많은 가운데는 피한다.
  dust(P, n) {
    const f = P.fx, out = []; if (!f.dustOn) return out; const k = n >> 1, r = rng(P.seed * 131 + k * 7919);
    for (let i = 0; i < 6; i++) { const hit = r() < f.dust * .1, e = r() * .27, x = r() < .5 ? e : 1 - e, y = r(), hair = r() < .22, z = hair ? 14 + r() * 16 : 2 + r() * 3.5, a = r() * 6.28, lit = r() < .65, o = .35 + r() * .4; if (hit) out.push({ x: x * W, y: y * H, z, a, o: lit ? o : -o }); }
    return out;
  }
  render(P, n, source) {
    const g = this.g, u = this.u, q = Engine.at(P, n), t = n / FPS, f = P.fx, c = P.color; if (!q) return;
    this.drawScene('A', q.s, q.local, q.len, source, f);
    if (q.prev) this.drawScene('B', q.prev, q.prevLen - 1, q.prevLen, source, f);
    const X = this.L.X; X.x.clearRect(0, 0, W, H); const a = this.drawTitle(X.x, t, P.title), b = this.drawSubs(X.x, t, P); if (a || b) this.upload('X');
    if (f.snowOn) this.drawSnow(t, f, P.seed);
    const F = (k, v) => g.uniform1f(u[k], v);
    F('mixv', q.mix); F('brA', q.s.bright || 0); F('brB', q.prev?.bright || 0); F('gradeOn', c.on ? 1 : 0); F('warm', c.warm); F('fade', c.fade); F('contr', c.contrast); F('sat', c.sat);
    F('grain', f.grainOn ? f.grain : 0); F('border', f.frameOn ? f.frame : 0); F('radius', f.radius); F('halo', f.haloOn ? f.halo : 0); F('dim', P.endFade > 0 ? 1 - smooth((n + 1 - (totalFrames(P) - P.endFade * FPS)) / (P.endFade * FPS)) : 1); F('textOn', a || b ? 1 : 0); F('snowOn', f.snowOn ? 1 : 0); g.uniform1i(u.fr, (n >> 1) + P.seed);
    const s = this.scratches(P, n), v = new Float32Array(16), o = new Float32Array(4); s.forEach((k, i) => { v.set([k.x, k.y0, k.y1, k.w], i * 4); o[i] = k.a; });
    
    const dv = new Float32Array(24), da = new Float32Array(6); this.dust(P, n).forEach((k, i) => { dv.set([k.x, k.y, k.z, k.a], i * 4); da[i] = k.o; }); g.uniform4fv(u['dst[0]'], dv); g.uniform1fv(u['dstA[0]'], da);
    g.uniform4fv(u.weave, this.weave(P, n)); F('rough', f.rough); F('splitA', q.s.slots.length > 1 ? f.gap : 0); F('splitB', q.prev?.slots.length > 1 ? f.gap : 0);
    g.uniform4fv(u['scr[0]'], v); g.uniform1fv(u['scrA[0]'], o); g.viewport(0, 0, W, H); g.drawArrays(g.TRIANGLES, 0, 3);
  }
}
export function cropRect(q, mw, mh, w, h, zoom = 1) { const k = Math.max(w / mw, h / mh) * q.scale * zoom, cw = w / k, ch = h / k; return { x: (mw - cw) * q.fx, y: (mh - ch) * q.fy, w: cw, h: ch, k }; }
function wrap(x, s, max) { if (x.measureText(s).width <= max) return [s]; const [a, b] = splitText(s); return b ? [...wrap(x, a, max), ...wrap(x, b, max)] : [s]; }
// 긴 문장 나누기: 쉼표·마침표 뒤를 우선하고, 없으면 가운데와 가장 가까운 띄어쓰기
export function splitText(s) {
  s = s.replace(/\s+/g, ' ').trim(); const mid = s.length / 2; let best = -1, sc = 1e9;
  for (let i = 1; i < s.length - 1; i++) if (s[i] === ' ') { const v = Math.abs(i - mid) - (/[,.!?…]/.test(s[i - 1]) ? s.length * .25 : 0); if (v < sc) { sc = v; best = i; } }
  return best < 0 ? [s] : [s.slice(0, best).trim(), s.slice(best).trim()];
}
