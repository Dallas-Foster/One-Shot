// 16-bit PCM mono WAV encoder.
import { SR, type Buf } from './dsp';

export function encodeWav(samples: Buf, sampleRate = SR): Uint8Array {
  const dataLen = samples.length * 2;
  const out = new Uint8Array(44 + dataLen);
  const dv = new DataView(out.buffer);
  const tag = (o: number, s: string): void => {
    for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i);
  };
  tag(0, 'RIFF');
  dv.setUint32(4, 36 + dataLen, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, 1, true); // mono
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  tag(36, 'data');
  dv.setUint32(40, dataLen, true);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i] ?? 0));
    dv.setInt16(44 + i * 2, Math.round(v * 32767), true);
  }
  return out;
}

/** Duration in seconds of an encoded mono 16-bit WAV (tests). */
export function wavSeconds(wav: Uint8Array): number {
  const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  return dv.getUint32(40, true) / 2 / dv.getUint32(24, true);
}
