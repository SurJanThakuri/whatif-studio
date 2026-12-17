/**
 * A deliberately small PDF writer (text only, Helvetica, A4, automatic paging) so exports need no extra
 * dependency. Limits: characters outside Latin-1 are replaced, no images, no tables. It produces plain, readable
 * reports; it is not a layout engine.
 */
export interface PdfLine {
  text: string;
  size?: number;
  bold?: boolean;
  /** Extra space above, in points. */
  gap?: number;
}

const W = 595;
const H = 842;
const MARGIN = 50;

const REPLACEMENTS: Record<string, string> = {
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '–': '-',
  '—': '-',
  '…': '...',
  '•': '-',
  '→': '->',
  '✓': 'v',
};

function toLatin1(s: string): string {
  let out = '';
  for (const ch of s.normalize('NFC')) {
    const c = REPLACEMENTS[ch] ?? ch;
    for (const d of c) out += d.charCodeAt(0) <= 0xff && d.charCodeAt(0) >= 0x20 ? d : '?';
  }
  return out;
}

const esc = (s: string) => s.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)');

function wrap(text: string, size: number): string[] {
  const maxChars = Math.max(10, Math.floor((W - 2 * MARGIN) / (size * 0.52)));
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      let w = word;
      while (w.length > maxChars) {
        if (line) {
          out.push(line);
          line = '';
        }
        out.push(w.slice(0, maxChars));
        w = w.slice(maxChars);
      }
      if (line && line.length + 1 + w.length > maxChars) {
        out.push(line);
        line = w;
      } else line = line ? `${line} ${w}` : w;
    }
    out.push(line);
  }
  return out;
}

export function buildPdf(title: string, lines: PdfLine[]): Buffer {
  type Placed = { text: string; size: number; bold: boolean; y: number };
  const pages: Placed[][] = [[]];
  let y = H - MARGIN;
  for (const l of lines) {
    const size = l.size ?? 10;
    const lead = size * 1.4;
    y -= l.gap ?? 0;
    for (const t of wrap(toLatin1(l.text), size)) {
      if (y - lead < MARGIN) {
        pages.push([]);
        y = H - MARGIN;
      }
      y -= lead;
      pages[pages.length - 1]!.push({ text: t, size, bold: l.bold ?? false, y });
    }
  }

  // object ids: 1 catalog, 2 pages, 3 regular font, 4 bold font, 5 info, then page/content pairs
  const objs: string[] = [];
  const pageIds = pages.map((_, i) => 6 + i * 2);
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  objs[5] = `<< /Title (${esc(toLatin1(title))}) /Producer (WhatIf Studio) >>`;
  pages.forEach((p, i) => {
    const stream =
      p
        .map(
          (t) =>
            `BT /${t.bold ? 'F2' : 'F1'} ${t.size} Tf ${MARGIN} ${t.y.toFixed(1)} Td (${esc(t.text)}) Tj ET`,
        )
        .join('\n') + `\nBT /F1 8 Tf ${MARGIN} 28 Td (Page ${i + 1} of ${pages.length}) Tj ET`;
    objs[6 + i * 2] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`;
    objs[7 + i * 2] = `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`;
  });

  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < objs.length; id++) {
    offsets[id] = Buffer.byteLength(body, 'latin1');
    body += `${id} 0 obj\n${objs[id]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(body, 'latin1');
  body += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objs.length; id++) body += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objs.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}
