export function percent(value: number, digits = 2): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export function integer(value: number): string {
  return Math.round(value).toLocaleString('zh-CN');
}

export function rarityColor(rarity: number): string {
  if (rarity >= 6) return '#ff986b';
  if (rarity === 5) return '#f6c453';
  if (rarity === 4) return '#c28dff';
  if (rarity === 3) return '#65bfff';
  if (rarity === 2) return '#68dfad';
  return '#a8b5c7';
}

export function monogram(name: string): string {
  const cleaned = name.replace(/[「」『』（）()\[\]【】·\s]/g, '').replace(/（.*$/, '');
  return (cleaned || '星').slice(0, 2);
}

export function escapeCsv(value: string | number | boolean): string {
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
