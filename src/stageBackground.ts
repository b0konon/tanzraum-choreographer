import { tr } from "./i18n";
import type { StageBackground } from "./model";

const maxSide = 2048;
const maxBytes = 2 * 1024 * 1024;
const invalid = () =>
  tr("Invalid stage background. Use a PNG, JPEG or WebP image.");

// Check the bytes as well as the declared type before passing anything to Image.
function matchesHeader(type: string, header: string) {
  switch (type) {
    case "image/png":
      return header.startsWith("\x89PNG\r\n\x1a\n\0\0\0\rIHDR");
    case "image/jpeg":
      return header.startsWith("\xff\xd8\xff");
    case "image/webp":
      return header.startsWith("RIFF") && /^WEBPVP8[ LX]/.test(header.slice(8));
    default:
      return false;
  }
}

function withinByteLimit(src: string) {
  const length = src.length - src.indexOf(",") - 1;
  const padding = src.endsWith("==") ? 2 : src.endsWith("=") ? 1 : 0;
  return length % 4 === 0 && (length / 4) * 3 - padding <= maxBytes;
}

export function validateBackground(background: StageBackground) {
  if (
    !background ||
    !["contain", "cover", "fill"].includes(background.fit) ||
    !Number.isFinite(background.opacity) ||
    background.opacity < 0 ||
    background.opacity > 1 ||
    typeof background.src !== "string"
  )
    throw Error(invalid());
  const { src } = background;
  const prefix = /^data:(image\/(?:png|jpeg|webp));base64,/.exec(src);
  if (!prefix || !withinByteLimit(src)) throw Error(invalid());
  const payload = src.slice(prefix[0].length);
  if (
    payload.length < 32 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(payload) ||
    !matchesHeader(prefix[1], atob(payload.slice(0, 32)))
  )
    throw Error(invalid());
}

async function decode(src: string) {
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
  } catch {
    throw Error(invalid());
  }
  if (!image.naturalWidth || !image.naturalHeight) throw Error(invalid());
  return image;
}

export async function loadBackground(background: StageBackground) {
  validateBackground(background);
  const image = await decode(background.src);
  if (Math.max(image.naturalWidth, image.naturalHeight) > maxSide)
    throw Error(tr("Stage backgrounds must fit within 2048 × 2048 pixels."));
  return image;
}

export async function importBackground(file: File): Promise<StageBackground> {
  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!matchesHeader(file.type, String.fromCharCode(...header)))
    throw Error(invalid());
  const url = URL.createObjectURL(file);
  try {
    const image = await decode(url);
    const { naturalWidth: width, naturalHeight: height } = image;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw Error(tr("Cannot process the stage background."));
    let scale = Math.min(1, maxSide / Math.max(width, height));
    // Browsers without WebP encoding fall back to PNG, which also retains alpha.
    const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
    for (;;) {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const src = canvas.toDataURL(type, 0.9);
      if (src === "data:,") throw Error(invalid());
      if (withinByteLimit(src)) return { src, opacity: 0.4, fit: "contain" };
      if (canvas.width === 1 && canvas.height === 1) throw Error(invalid());
      scale *= 0.75;
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
