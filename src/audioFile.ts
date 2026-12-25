// Finds out what an audio file really is. Converters and downloads often use
// the wrong extension, and Safari trusts the type it's given.

type Format = {
  name: string;
  type: string;
  /** Declared types that already describe the content well enough. */
  known: RegExp;
};
export const formats = {
  mp3: { name: "MP3", type: "audio/mpeg", known: /^audio\/(x-)?(mpeg3?|mp3|mpg)\b/ },
  aac: { name: "AAC", type: "audio/aac", known: /^audio\/(x-)?aacp?\b/ },
  mp4: { name: "MP4", type: "audio/mp4", known: /^(audio|video)\/(x-)?(mp4|m4[abv])\b/ },
  mov: { name: "QuickTime", type: "video/quicktime", known: /^video\/quicktime\b/ },
  wav: { name: "WAV", type: "audio/wav", known: /^audio\/(x-|vnd\.)?wave?\b/ },
  aiff: { name: "AIFF", type: "audio/aiff", known: /^audio\/(x-)?aiff\b/ },
  flac: { name: "FLAC", type: "audio/flac", known: /^audio\/(x-)?flac\b/ },
  ogg: { name: "Ogg", type: "audio/ogg", known: /^(audio|video|application)\/ogg\b/ },
  webm: { name: "WebM", type: "audio/webm", known: /^(audio|video)\/(webm|x-matroska)\b/ },
  caf: { name: "CAF", type: "audio/x-caf", known: /^audio\/x-caf\b/ },
  wma: { name: "WMA", type: "audio/x-ms-wma", known: /^(audio|video)\/x-ms-/ },
} satisfies Record<string, Format>;
export type Kind = keyof typeof formats;

const text = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

/** Recognizes a container or a bare stream by its first bytes. */
export function sniff(bytes: Uint8Array): Kind | null {
  const head = text(bytes, 0, 4),
    form = text(bytes, 8, 4),
    box = text(bytes, 4, 4);
  if (/^(RIFF|RF64)$/.test(head) && form === "WAVE") return "wav";
  if (head === "FORM" && /^AIF[FC]$/.test(form)) return "aiff";
  if (head === "fLaC") return "flac";
  if (head === "OggS") return "ogg";
  if (head === "caff") return "caf";
  if (head === "\x1a\x45\xdf\xa3") return "webm";
  if (head === "\x30\x26\xb2\x75") return "wma";
  if (box === "ftyp") return form === "qt  " ? "mov" : "mp4";
  // Old QuickTime files start without naming their brand.
  if (/^(moov|mdat|wide)$/.test(box)) return "mov";
  // Some taggers leave zeros between a tag and the first frame.
  const start = bytes.findIndex((byte) => byte !== 0);
  const [a, b, c] = bytes.subarray(start);
  if (start < 0 || a !== 0xff || c === undefined) return null;
  if ((b & 0xf6) === 0xf0) return "aac";
  const layer = (b >> 1) & 3; // 1 is Layer III and 2 is Layer II
  return b >= 0xe0 &&
    (b & 0x18) !== 8 &&
    (layer === 1 || layer === 2) &&
    c >> 4 !== 15 &&
    (c & 12) !== 12
    ? "mp3"
    : null;
}

const read = async (file: Blob, start: number, length: number) =>
  new Uint8Array(await file.slice(start, start + length).arrayBuffer());

/** Reads past ID3 tags, which can hold a cover image of any size. */
export async function identify(file: Blob): Promise<Kind | null> {
  let start = 0,
    bytes = await read(file, 0, 4096);
  while (text(bytes, 0, 3) === "ID3" && bytes.length >= 10) {
    const [flags, ...size] = bytes.subarray(5, 10);
    start +=
      size.reduce((sum, byte) => sum * 128 + (byte & 127), 0) +
      (flags & 16 ? 20 : 10);
    bytes = await read(file, start, 4096);
  }
  return sniff(bytes) ?? (start ? "mp3" : null);
}

/** Whether a video file has pictures but no sound. False if that's unclear. */
export async function isSilentVideo(file: Blob, kind: Kind | null) {
  if (kind === "webm") {
    const head = new TextDecoder("latin1").decode(await read(file, 0, 65536));
    return /V_(VP[89]|AV1|MPEG)/.test(head) && !/A_[A-Z]{3}/.test(head);
  }
  if (kind !== "mp4" && kind !== "mov") return false;
  for (let start = 0; start + 8 <= file.size; ) {
    const header = await read(file, start, 16),
      view = new DataView(header.buffer);
    let size = view.getUint32(0);
    if (size === 1 && header.length === 16) size = Number(view.getBigUint64(8));
    if (size < 8) return false;
    if (text(header, 4, 4) === "moov") {
      const tracks = new TextDecoder("latin1").decode(
        await read(file, start, size),
      );
      return /hdlr[^]{8}vide/.test(tracks) && !/hdlr[^]{8}soun/.test(tracks);
    }
    start += size;
  }
  return false;
}

/** The same bytes under a type that fits them. The original isn't changed. */
export function withType(file: Blob, kind: Kind | null) {
  return !kind || formats[kind].known.test(file.type)
    ? file
    : file.slice(0, file.size, formats[kind].type);
}

// Decoding needs the whole file in memory, which can crash a tablet.
export const decodeLimit = 250e6;
export async function decode(file: Blob, channels = 1, rate = 16000) {
  if (file.size > decodeLimit) throw Error("Too large to decode");
  const bytes = await file.arrayBuffer();
  return new OfflineAudioContext(channels, 1, rate).decodeAudioData(bytes);
}

type Samples = Pick<
  AudioBuffer,
  "length" | "sampleRate" | "numberOfChannels" | "getChannelData"
>;
export function toWav(buffer: Samples) {
  const count = Math.min(2, buffer.numberOfChannels),
    size = buffer.length * count * 2,
    header = new DataView(new ArrayBuffer(44)),
    samples = new Int16Array(buffer.length * count);
  const word = (at: number, value: string) =>
    [...value].forEach((c, i) => header.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF");
  header.setUint32(4, 36 + size, true);
  word(8, "WAVEfmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, count, true);
  header.setUint32(24, buffer.sampleRate, true);
  header.setUint32(28, buffer.sampleRate * count * 2, true);
  header.setUint16(32, count * 2, true);
  header.setUint16(34, 16, true);
  word(36, "data");
  header.setUint32(40, size, true);
  for (let channel = 0; channel < count; channel++) {
    const input = buffer.getChannelData(channel);
    for (let i = 0; i < input.length; i++)
      samples[i * count + channel] =
        Math.max(-1, Math.min(1, input[i])) * 32767;
  }
  return new Blob([header, samples], { type: "audio/wav" });
}
