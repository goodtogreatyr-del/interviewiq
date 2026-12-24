import { inflateRawSync } from "node:zlib";

// Reads the text of a Word (.docx) file: a zip whose word/document.xml holds the paragraphs.
export function docxText(file: Buffer): string | null {
  const end = file.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0 || end + 20 > file.length) return null;
  let at = file.readUInt32LE(end + 16);
  const parts: Record<string, string> = {};
  for (let i = 0; i < file.readUInt16LE(end + 10) && at + 46 <= file.length && file.readUInt32LE(at) === 0x02014b50; i += 1) {
    const method = file.readUInt16LE(at + 10), size = file.readUInt32LE(at + 20), nameLength = file.readUInt16LE(at + 28);
    const name = file.toString("utf8", at + 46, at + 46 + nameLength), local = file.readUInt32LE(at + 42);
    if (/^word\/(document|header\d*|footer\d*)\.xml$/.test(name) && local + 30 <= file.length) {
      const start = local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
      const raw = file.subarray(start, start + size);
      // 8 MB is far more than any resume needs; it stops a harmful file from filling the memory
      try { parts[name] = (method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: 8 * 1024 * 1024 })).toString("utf8"); } catch { return null; }
    }
    at += 46 + nameLength + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32);
  }
  if (!parts["word/document.xml"]) return null;
  const read = (xml: string) => xml.replace(/<w:tab\/>/g, " ").replace(/<w:br[^>]*>|<\/w:p>/g, "\n").replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  return Object.keys(parts).sort((a, b) => Number(b.includes("header")) - Number(a.includes("header"))).map((k) => read(parts[k])).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
