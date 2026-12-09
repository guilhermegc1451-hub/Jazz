export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // ";" separator + BOM so Excel pt-BR opens it correctly
  const blob = new Blob(['﻿' + rows.map((r) => r.map(esc).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Keys for each day / month covered by a range (bounded to data when range is open). */
export function bucketKeys(from: string, to: string, mode: 'day' | 'month'): string[] {
  const out: string[] = [];
  const [fy, fm, fd] = from.split('-').map(Number);
  const d = new Date(fy, fm - 1, mode === 'month' ? 1 : fd);
  const end = to.slice(0, mode === 'month' ? 7 : 10);
  for (let guard = 0; guard < 3700; guard++) {
    const key = mode === 'month' ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (key > end) break;
    out.push(key);
    if (mode === 'month') d.setMonth(d.getMonth() + 1);
    else d.setDate(d.getDate() + 1);
  }
  return out;
}
