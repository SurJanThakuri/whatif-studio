/**
 * CSV writer. Cells that a spreadsheet could execute as a formula (leading = + - @ tab or CR) are prefixed with a
 * single quote so user-typed text can never run as a formula when the file is opened in Excel/Sheets.
 * Genuine numbers are written as-is.
 */
const BOM = String.fromCharCode(0xfeff);
const NUMERIC = /^-?\d+(\.\d+)?$/;

export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s) && !NUMERIC.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][], preamble: string[] = []): string {
  const lines = [
    ...preamble.map((p) => csvCell(`# ${p}`)),
    header.map(csvCell).join(','),
    ...rows.map((r) => r.map(csvCell).join(',')),
  ];
  // UTF-8 BOM so Excel reads non-ASCII names correctly; CRLF per RFC 4180.
  return `${BOM}${lines.join('\r\n')}\r\n`;
}
