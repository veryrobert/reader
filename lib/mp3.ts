// Just enough MP3 frame reading to cut a file into pieces at frame boundaries.

const RATES = { 1: [44100, 48000, 32000], 2: [22050, 24000, 16000], 25: [11025, 12000, 8000] } as const;
const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

type Frame = { at: number; length: number; seconds: number; rate: number };

function frameAt(buf: Buffer, i: number): Frame | null {
  if (i + 4 > buf.length || buf[i] !== 0xff || (buf[i + 1] & 0xe0) !== 0xe0) return null;
  const versionBits = (buf[i + 1] >> 3) & 3;
  const layer = (buf[i + 1] >> 1) & 3;
  if (versionBits === 1 || layer !== 1) return null; // reserved version, or not Layer III
  const version = versionBits === 3 ? 1 : versionBits === 2 ? 2 : 25;
  const bitrateIndex = buf[i + 2] >> 4;
  const rateIndex = (buf[i + 2] >> 2) & 3;
  if (bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null;
  const padding = (buf[i + 2] >> 1) & 1;
  const rate = RATES[version][rateIndex];
  const kbps = (version === 1 ? BITRATES_V1 : BITRATES_V2)[bitrateIndex];
  const samples = version === 1 ? 1152 : 576;
  const length = Math.floor(((version === 1 ? 144 : 72) * kbps * 1000) / rate) + padding;
  return { at: i, length, seconds: samples / rate, rate };
}

/** Pieces of at most `max` seconds, each with its start time in the whole file. */
export function splitMp3(buf: Buffer, max = 50): { data: Buffer; offset: number; rate: number }[] {
  let i = 0;
  if (buf.subarray(0, 3).toString("latin1") === "ID3") {
    const size = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    i = 10 + size;
  }
  const pieces: { data: Buffer; offset: number; rate: number }[] = [];
  let start = i;
  let startTime = 0;
  let t = 0;
  let rate = 24000;
  while (i < buf.length) {
    const f = frameAt(buf, i);
    if (!f) {
      i++;
      continue;
    }
    rate = f.rate;
    if (t - startTime + f.seconds > max) {
      pieces.push({ data: buf.subarray(start, i), offset: startTime, rate });
      start = i;
      startTime = t;
    }
    t += f.seconds;
    i += f.length;
  }
  if (i > start) pieces.push({ data: buf.subarray(start, Math.min(i, buf.length)), offset: startTime, rate });
  return pieces;
}
