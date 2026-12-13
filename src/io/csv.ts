export function parseCsv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else inQuotes = false;
      } else cell += char;
    } else if (char === '"') inQuotes = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      cell = '';
      if (row.some((value) => value.trim() !== '')) rows.push(row);
      row = [];
    } else cell += char;
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== '')) rows.push(row);
  return rows;
}

export function csvCell(value: string | number | null | undefined, kind: 'text' | 'number' = 'text'): string {
  if (value == null) return '';
  let text = String(value);
  if (kind === 'text' && /^[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(headers: string[], rows: (string | number | null)[][]): string {
  const lines = [headers.map((header) => csvCell(header)).join(',')];
  for (const row of rows) {
    lines.push(
      row
        .map((value) => csvCell(value, typeof value === 'number' ? 'number' : 'text'))
        .join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

export function unescapeFormula(value: string): string {
  if (value.startsWith("'") && /^'[=+\-@]/.test(value)) return value.slice(1);
  return value;
}
