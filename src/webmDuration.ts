// EBML IDs retain their leading length bit. Sizes drop it and reserve
// the all-ones value for open-ended elements in streaming recordings.
function element(bytes: Uint8Array, start: number) {
  const idWidth = Math.clz32(bytes[start]) - 23;
  if (idWidth > 4) return;
  let id = 0;
  const sizeAt = start + idWidth;
  for (let i = start; i < sizeAt; i++) id = id * 256 + bytes[i];
  const width = Math.clz32(bytes[sizeAt]) - 23;
  const body = sizeAt + width;
  if (width > 8 || body > bytes.length) return;
  const mask = (128 >> (width - 1)) - 1;
  let size = bytes[sizeAt] & mask;
  let unknown = size === mask;
  for (let i = sizeAt + 1; i < body; i++) {
    size = size * 256 + bytes[i];
    unknown &&= bytes[i] === 255;
  }
  return { id, sizeAt, width, body, end: unknown ? Infinity : body + size };
}

function find(bytes: Uint8Array, start: number, end: number, id: number) {
  while (start < end) {
    const item = element(bytes, start);
    if (!item || item.end > end) return;
    if (item.id === id) return item;
    start = item.end;
  }
}

/** Finalize the streaming WebM header emitted by MediaRecorder. */
export async function withWebmDuration(blob: Blob, seconds: number) {
  // Read only the header and share all encoded frames via Blob.slice.
  const bytes = new Uint8Array(await blob.slice(0, 65536).arrayBuffer());
  const segment = find(bytes, 0, Infinity, 0x18538067);
  // A finalized segment can have indexes pointing to absolute byte offsets.
  if (!segment || segment.end !== Infinity) return blob;
  const info = find(bytes, segment.body, bytes.length, 0x1549a966);
  if (!info) return blob;

  let scale = 1_000_000; // nanoseconds per timestamp tick
  let duration;
  for (let pos = info.body; pos < info.end;) {
    const field = element(bytes, pos);
    if (!field || field.end > info.end) return blob;
    if (field.id === 0x2ad7b1) {
      scale = 0;
      for (let i = field.body; i < field.end; i++) scale = scale * 256 + bytes[i];
      if (!Number.isSafeInteger(scale) || !scale) return blob;
    }
    if (field.id === 0x4489) duration = field;
    if (field.id === 0xbf) return blob; // CRC-protected Info
    pos = field.end;
  }

  const ticks = seconds * 1e9 / scale;
  if (duration) {
    const view = new DataView(bytes.buffer);
    const length = duration.end - duration.body;
    if (length !== 4 && length !== 8) return blob;
    const value = length === 4 ? view.getFloat32(duration.body) : view.getFloat64(duration.body);
    if (Number.isFinite(value) && value > 0) return blob;
    if (length === 4) view.setFloat32(duration.body, ticks);
    else view.setFloat64(duration.body, ticks);
    return new Blob([bytes.subarray(0, info.end), blob.slice(info.end)], { type: blob.type });
  }

  const field = new Uint8Array([0x44, 0x89, 0x88, 0, 0, 0, 0, 0, 0, 0, 0]);
  new DataView(field.buffer).setFloat64(3, ticks);
  let size = info.end - info.body + field.length;
  const width = Math.max(info.width, size >= 16383 ? 3 : size >= 127 ? 2 : 1);
  const encoded = new Uint8Array(width);
  for (let i = width - 1; i >= 0; i--) {
    encoded[i] = size & 255;
    size >>= 8;
  }
  encoded[0] |= 128 >> (width - 1);
  return new Blob([
    bytes.subarray(0, info.sizeAt), encoded, bytes.subarray(info.body, info.end),
    field, blob.slice(info.end),
  ], { type: blob.type });
}
