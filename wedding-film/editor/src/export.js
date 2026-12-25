// 실제 MP4 만들기: 브라우저의 H.264 인코더 + AAC(브라우저에 없으면 내장 인코더)
import { Output, Mp4OutputFormat, BufferTarget, VideoSampleSource, VideoSample, AudioBufferSource, canEncodeVideo, canEncodeAudio } from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';
const V = { codec: 'avc', bitrate: 18e6, keyFrameInterval: 2, latencyMode: 'quality' };
let sup;
export async function exportSupport() {
  if (sup) return sup; const why = '이 브라우저는 H.264 영상을 만들 수 없어요. 컴퓨터의 최신 크롬(Chrome)이나 엣지(Edge)에서 이 파일을 열어 주세요.';
  try { if (typeof VideoEncoder === 'undefined' || !await canEncodeVideo('avc', { width: 1920, height: 1080, bitrate: V.bitrate })) return sup = { ok: false, why }; if (!await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 256e3 })) registerAacEncoder(); return sup = { ok: true }; } catch { return { ok: false, why }; }
}
export async function exportMP4({ canvas, frames, fps, draw, audio, signal, onProgress }) {
  const s = await exportSupport(); if (!s.ok) throw new Error(s.why);
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() }), v = new VideoSampleSource(V), yuv = toI420(canvas); out.addVideoTrack(v, { frameRate: fps });
  const a = audio && new AudioBufferSource({ codec: 'aac', bitrate: 256e3 }); if (a) out.addAudioTrack(a);
  try {
    await out.start(); if (a) { const p = a.add(audio); p.catch(() => { }); await Promise.all([p.then(() => a.close()), video()]); } else await video();
    await out.finalize(); return new Blob([out.target.buffer], { type: 'video/mp4' });
  } catch (e) { if (out.state === 'started') await out.cancel(); throw e; }
  async function video() { for (let i = 0; i < frames; i++) { if (signal?.aborted) throw new Error('취소됨'); await draw(i); const f = new VideoSample(yuv(), { format: 'I420', codedWidth: canvas.width, codedHeight: canvas.height, timestamp: i / fps, duration: 1 / fps, colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } }); await v.add(f); f.close(); onProgress?.(i + 1, frames); if (i % 4 === 3) await new Promise(r => setTimeout(r)); } v.close(); }
}
// RGB -> YUV를 직접 계산한다. 컴퓨터·인코더에 상관없이 방송 표준(BT.709, 16~235)으로 저장되어 식장 재생기에서 색이 틀어지지 않는다.
function toI420(canvas) {
  const g = canvas.getContext('webgl2'), w = canvas.width, h = canvas.height, px = new Uint8Array(w * h * 4), cw = w >> 1, ch = h >> 1, uo = w * h, vo = uo + cw * ch;
  return () => {
    g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, px); const out = new Uint8Array(w * h * 1.5);
    for (let y = 0; y < h; y++) { let p = (h - 1 - y) * w * 4, o = y * w; for (let x = 0; x < w; x++, p += 4) out[o++] = (11966 * px[p] + 40254 * px[p + 1] + 4064 * px[p + 2] + 1081344) >> 16; }
    for (let y = 0; y < ch; y++) { let p = (h - 1 - 2 * y) * w * 4, q = p - w * 4, o = y * cw; for (let x = 0; x < cw; x++, p += 8, q += 8, o++) { const r = px[p] + px[p + 4] + px[q] + px[q + 4], n = px[p + 1] + px[p + 5] + px[q + 1] + px[q + 5], b = px[p + 2] + px[p + 6] + px[q + 2] + px[q + 6]; out[uo + o] = (-6596 * r - 22189 * n + 28785 * b + 33685504) >> 18 & 255; out[vo + o] = (28784 * r - 26145 * n - 2640 * b + 33685504) >> 18 & 255; } }
    return out;
  };
}
