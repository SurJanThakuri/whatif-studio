import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from './csv';
import { buildPdf } from './pdf';

describe('csv', () => {
  it('neutralises spreadsheet formulas but keeps real numbers', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1 555')).toBe("'+1 555");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('-5')).toBe('-5');
    expect(csvCell('-5.25')).toBe('-5.25');
    expect(csvCell('-cmd')).toBe("'-cmd");
  });
  it('quotes commas, quotes and newlines; writes BOM, CRLF and a comment preamble', () => {
    const out = toCsv(
      ['a', 'b'],
      [
        ['x,y', 'say "hi"'],
        [null, 'l1\nl2'],
      ],
      ['Model v1'],
    );
    expect(out.startsWith('﻿# Model v1\r\na,b\r\n')).toBe(true);
    expect(out).toContain('"x,y","say ""hi"""');
    expect(out).toContain(',"l1\nl2"');
  });
});

describe('pdf', () => {
  it('produces a structurally valid multi-page document with a correct xref', () => {
    const lines = Array.from({ length: 200 }, (_, i) => ({
      text: `Line ${i} (with) parens \\ and café “quotes”`,
    }));
    const pdf = buildPdf('Test', [{ text: 'Title', size: 18, bold: true }, ...lines]);
    const s = pdf.toString('latin1');
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
    const pages = Number(/\/Count (\d+)/.exec(s)![1]);
    expect(pages).toBeGreaterThan(2);
    const start = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(start, start + 4)).toBe('xref');
    const entries = [...s.slice(start).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    for (const [i, off] of entries.entries())
      expect(s.slice(off, off + 12)).toMatch(new RegExp(`^${i + 1} 0 obj`));
    expect(s).toContain('Page 1 of ' + pages);
  });
  it('replaces characters outside Latin-1 instead of corrupting the file', () => {
    const s = buildPdf('t', [{ text: 'Plan → 日本' }]).toString('latin1');
    expect(s).toContain('(Plan -> ??)');
  });
});
