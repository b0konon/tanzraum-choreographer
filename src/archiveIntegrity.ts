import { tr } from "./i18n";
import { FlateErrorCode, unzipSync, type UnzipFileFilter } from "fflate";

/** Its message says what is wrong with the file, so it is shown as it is. */
export class ImportError extends Error {
  name = "ImportError";
}
export class DamagedArchiveError extends ImportError {
  name = "DamagedArchiveError";
}

const table = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++)
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});

export function crc32(bytes: Uint8Array) {
  let crc = -1;
  for (let i = 0; i < bytes.length; i++)
    crc = table[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
}

// Reads the recorded checksums in central directory order, the order in which
// unzipSync calls its filter. Only call this after unzipSync accepted the bytes.
function recordedChecksums(bytes: Uint8Array, count: number) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (view.getUint32(end, true) !== 0x06054b50) end--;
  let offset = view.getUint32(end + 16, true);
  if (end >= 20 && view.getUint32(end - 20, true) === 0x07064b50) {
    const zip64 = Number(view.getBigUint64(end - 12, true));
    if (
      zip64 + 56 <= bytes.length &&
      view.getUint32(zip64, true) === 0x06064b50
    )
      offset = Number(view.getBigUint64(zip64 + 48, true));
  }
  return Array.from({ length: count }, () => {
    const checksum = view.getUint32(offset + 16, true);
    offset +=
      46 +
      view.getUint16(offset + 28, true) +
      view.getUint16(offset + 30, true) +
      view.getUint16(offset + 32, true);
    return checksum;
  });
}

// fflate extracts entries without comparing them to their CRC-32, so a damaged
// file can still look like a valid project. Every extracted entry is checked.
export function unzipVerified(bytes: Uint8Array, filter: UnzipFileFilter) {
  const extracted = new Map<string, number>();
  let count = 0;
  try {
    const entries = unzipSync(bytes, {
      filter: (entry) => {
        const index = count++;
        if (!filter(entry)) return false;
        extracted.set(entry.name, index);
        return true;
      },
    });
    const checksums = recordedChecksums(bytes, count);
    for (const [name, index] of extracted)
      if (crc32(entries[name]) !== checksums[index])
        throw new DamagedArchiveError(
          tr(
            "This project file is damaged: {0} does not match its checksum. Export or copy it again.",
            name,
          ),
        );
    return entries;
  } catch (error) {
    if ((error as { code?: number }).code === FlateErrorCode.InvalidZipData)
      throw new DamagedArchiveError(
        tr(
          "This project file is damaged or incomplete. Export or copy it again.",
        ),
        { cause: error },
      );
    throw error;
  }
}
