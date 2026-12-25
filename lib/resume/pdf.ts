import { linesOf, type ResumeContent } from "./content";

// Writes a plain PDF: one column, real text, standard Helvetica, no tables, pictures or icons.
// That is what resume-reading software can read without mistakes. No outside library is needed.

// Width of characters 32 to 255 (Windows-1252), in thousandths of the font size.
const REGULAR = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
const BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];

const CP1252: Record<string, number> = { "€": 128, "‚": 130, "„": 132, "…": 133, "†": 134, "‰": 137, "Š": 138, "Ž": 142, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151, "™": 153, "š": 154, "ž": 158, "Ÿ": 159 };

function bytes(text: string): number[] {
  const out: number[] = [];
  for (const ch of text.normalize("NFC").replace(/₹\s?/g, "Rs. ").replace(/[\u200b-\u200d\ufeff]/g, "").replace(/\s/g, " ")) {
    const code = ch.codePointAt(0)!;
    if ((code >= 32 && code < 127) || (code >= 160 && code < 256)) out.push(code);
    else if (CP1252[ch]) out.push(CP1252[ch]);
    else {
      const plain = ch.normalize("NFKD").replace(/[^\x20-\x7e]/g, "");
      for (const c of plain) out.push(c.charCodeAt(0));
    }
  }
  return out;
}

const width = (b: number[], size: number, bold: boolean) => b.reduce((n, c) => n + (bold ? BOLD : REGULAR)[c - 32], 0) * size / 1000;

function wrap(text: string, size: number, bold: boolean, room: number): number[][] {
  const lines: number[][] = [];
  let line: number[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    let w = bytes(word);
    const joined = line.length ? [...line, 32, ...w] : w;
    if (width(joined, size, bold) <= room) { line = joined; continue; }
    if (line.length) lines.push(line);
    while (width(w, size, bold) > room) { // one very long word, such as a web address
      let n = w.length;
      while (n > 1 && width(w.slice(0, n), size, bold) > room) n -= 1;
      lines.push(w.slice(0, n));
      w = w.slice(n);
    }
    line = w;
  }
  if (line.length) lines.push(line);
  return lines;
}

const W = 595.28, H = 841.89, SIDE = 50, TOP = 46, BOTTOM = 46;

export function buildResumePdf(content: ResumeContent, title: string): { file: string; pages: number } {
  const pages: string[][] = [[]];
  let y = H - TOP;
  const hex = (b: number[]) => `<${b.map((c) => c.toString(16).padStart(2, "0")).join("")}>`;
  const newPage = () => { pages.push([]); y = H - TOP; };
  const put = (b: number[], x: number, size: number, bold: boolean, at: number) => pages[pages.length - 1].push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(2)} ${at.toFixed(2)} Td ${hex(b)} Tj ET`);

  for (const l of linesOf(content)) {
    const size = l.kind === "name" ? 18 : l.kind === "heading" || l.kind === "headline" ? 11 : 10.5;
    const bold = l.kind === "name" || l.kind === "heading" || l.kind === "title" || l.kind === "headline";
    const lead = size * 1.36;
    y -= l.kind === "heading" ? 10 : l.kind === "title" || l.kind === "headline" ? 4 : l.kind === "name" ? 0 : 1;
    const right = l.right ? bytes(l.right) : [];
    const rightWidth = right.length ? width(right, size, false) + 14 : 0;
    const left = SIDE + (l.kind === "bullet" ? 12 : 0);
    const rows = wrap(l.text, size, bold, W - SIDE - left - rightWidth);
    // a heading never sits alone at the foot of a page
    if (y - lead * (rows.length + (l.kind === "heading" || l.kind === "title" ? 2 : 0)) < BOTTOM && rows.length < 40) newPage();
    rows.forEach((row, i) => {
      if (y - lead < BOTTOM) newPage();
      y -= lead;
      if (l.kind === "bullet" && i === 0) put([149], SIDE + 2, size, false, y);
      put(row, left, size, bold, y);
      if (i === 0 && right.length) put(right, W - SIDE - rightWidth + 14, size, false, y);
    });
    if (l.kind === "heading") { y -= 4; pages[pages.length - 1].push(`0.6 w ${SIDE} ${y.toFixed(2)} m ${(W - SIDE).toFixed(2)} ${y.toFixed(2)} l S`); }
  }

  const objects: string[] = [];
  const kids = pages.map((_, i) => `${6 + i * 2} 0 R`).join(" ");
  objects.push("<< /Type /Catalog /Pages 2 0 R /Lang (en-IN) >>");
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  objects.push(`<< /Title ${hex(bytes(title))} /Author ${hex(bytes(content.name))} >>`);
  pages.forEach((ops, i) => {
    const stream = ops.join("\n");
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return { file: out, pages: pages.length }; // every character is one byte (latin1)
}
