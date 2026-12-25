import { tr } from "./i18n";
// One full-page JPEG per A4 sheet. All PDF syntax is ASCII, so string
// lengths are byte offsets. Keep the encoded image blobs intact throughout.
export class PdfPages {
  private parts: BlobPart[] = [];
  private offsets: number[] = [0];
  private size = 0;
  private pages: string[] = [];

  private append(part: string | Blob) {
    this.parts.push(part);
    this.size += typeof part === "string" ? part.length : part.size;
  }

  private object(id: number, body: string) {
    this.offsets[id] = this.size;
    this.append(`${id} 0 obj\n${body}\nendobj\n`);
  }

  constructor() {
    this.append("%PDF-1.4\n");
    // A binary marker keeps file-transfer tools from normalizing line endings.
    this.append(new Blob(["%âãÏÓ\n"]));
    this.object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    const paint = "q 595.28 0 0 841.89 0 0 cm /Sheet Do Q\n";
    this.object(3, `<< /Length ${paint.length} >>\nstream\n${paint}endstream`);
  }

  async add(canvas: HTMLCanvasElement) {
    const jpeg = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob?.type === "image/jpeg"
            ? resolve(blob)
            : reject(new Error(tr("Could not encode the PDF page."))),
        "image/jpeg",
        0.94,
      ),
    );
    const id = this.offsets.length;
    this.pages.push(`${id} 0 R`);
    this.object(
      id,
      `<< /Type /Page /Parent 2 0 R /Contents 3 0 R /Resources << /XObject << /Sheet ${id + 1} 0 R >> >> >>`,
    );
    this.offsets[id + 1] = this.size;
    this.append(
      `${id + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n`,
    );
    this.append(jpeg);
    this.append("\nendstream\nendobj\n");
  }

  finish() {
    this.object(
      2,
      `<< /Type /Pages /MediaBox [0 0 595.28 841.89] /Count ${this.pages.length} /Kids [${this.pages.join(" ")}] >>`,
    );
    const start = this.size,
      count = this.offsets.length;
    this.append(`xref\n0 ${count}\n0000000000 65535 f \n`);
    for (const offset of this.offsets.slice(1))
      this.append(`${String(offset).padStart(10, "0")} 00000 n \n`);
    this.append(
      `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`,
    );
    return new Blob(this.parts, { type: "application/pdf" });
  }
}
