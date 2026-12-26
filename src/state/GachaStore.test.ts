import { describe, expect, it } from 'vitest';
import { formatLocationHash, parseLocationHash } from './GachaStore';

describe('GachaStore hash routing helpers', () => {
  it('formats and parses simulator/analytics/workshop hashes with encoded IDs', () => {
    const hash = formatLocationHash('analytics', 'game-silverpalace', 'sp-limited-motive-cinderella');
    expect(hash).toBe('#/analytics/game-silverpalace/sp-limited-motive-cinderella');
    expect(parseLocationHash(hash)).toEqual({
      tab: 'analytics',
      packId: 'game-silverpalace',
      poolId: 'sp-limited-motive-cinderella',
    });
  });

  it('uses compact hashes for global tabs (research & about)', () => {
    expect(formatLocationHash('research', 'game-genshin', 'p1')).toBe('#/research');
    expect(formatLocationHash('about', 'game-genshin', 'p1')).toBe('#/about');
    expect(parseLocationHash('#/about')).toEqual({ tab: 'about', packId: undefined, poolId: undefined });
  });

  it('safely ignores unknown tabs and empty hashes', () => {
    expect(parseLocationHash('')).toEqual({});
    expect(parseLocationHash('#/unknown/game-genshin')).toEqual({
      tab: undefined,
      packId: 'game-genshin',
      poolId: undefined,
    });
  });
});
