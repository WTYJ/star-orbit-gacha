import { describe, expect, it } from 'vitest';
import { escapeCsv, integer, monogram, percent, rarityColor } from './format';

describe('format utilities & CSV formula injection protection', () => {
  it('neutralizes Excel/Calc formula prefixes and quotes special characters in escapeCsv', () => {
    expect(escapeCsv('=CMD()')).toBe("'=CMD()");
    expect(escapeCsv('+1+1')).toBe("'+1+1");
    expect(escapeCsv('-2+3')).toBe("'-2+3");
    expect(escapeCsv('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(escapeCsv('\t=1+1')).toBe("'\t=1+1");
    expect(escapeCsv('=A1,B1')).toBe('"\'=A1,B1"');
    expect(escapeCsv('line1\r\nline2')).toBe('"line1\r\nline2"');
    expect(escapeCsv('含"双引号"文本')).toBe('"含""双引号""文本"');
    expect(escapeCsv('普通角色名')).toBe('普通角色名');
    expect(escapeCsv(42)).toBe('42');
  });

  it('formats percent, integer, monogram, and rarityColor cleanly', () => {
    expect(percent(0.006, 2)).toBe('0.60%');
    expect(integer(12345.6)).toBe('12,346');
    expect(monogram('「11号」')).toBe('11');
    expect(monogram('（）')).toBe('星');
    expect(rarityColor(6)).toBe('#ff986b');
    expect(rarityColor(5)).toBe('#f6c453');
  });
});
