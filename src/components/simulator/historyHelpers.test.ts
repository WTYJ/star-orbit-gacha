import { describe, expect, it } from 'vitest';
import type { PullResult } from '../../engine/types';
import { gamePacks } from '../../presets/games';
import { computeGoldTimeline } from './historyHelpers';

const genshinPack = gamePacks.find((p) => p.id === 'game-genshin')!;

function makePull(seq: number, poolId: string, rarity: number, opts?: Partial<PullResult>): PullResult {
  return {
    seq,
    poolId,
    itemId: `item-${seq}`,
    name: rarity === 5 ? `五星-${seq}` : `三星-${seq}`,
    rarity,
    category: 'character',
    isUp: rarity === 5,
    isNew: true,
    copyNumber: 1,
    offFate: false,
    wasGuaranteed: false,
    isHardPity: false,
    isSoftPity: false,
    usedGuarantee: false,
    tierRate: 0.006,
    pityBefore: {},
    tags: [],
    rewards: {},
    ...opts,
  };
}

describe('computeGoldTimeline cross-pool shared carryGroup accounting', () => {
  it('counts pulls across shared carryGroup banners when filtering to current pool', () => {
    const charPool1 = genshinPack.pools.find((p) => p.id === 'gs-char-1')!;
    const charPool2 = genshinPack.pools.find((p) => p.id === 'gs-char-2')!;
    const standardPool = genshinPack.pools.find((p) => p.poolCategory === 'standard')!;

    const history: PullResult[] = [];
    let seq = 1;
    // 50 misses on charPool1
    for (let i = 0; i < 50; i += 1) history.push(makePull(seq++, charPool1.id, 3));
    // 10 unrelated pulls on standard pool (separate carryGroup — must NOT inflate charPool2 interval!)
    for (let i = 0; i < 10; i += 1) history.push(makePull(seq++, standardPool.id, 3));
    // 24 misses + 1 gold on charPool2 -> true shared pity interval is 50 + 25 = 75!
    for (let i = 0; i < 24; i += 1) history.push(makePull(seq++, charPool2.id, 3));
    history.push(makePull(seq++, charPool2.id, 5, { isUp: true, usedGuarantee: false }));
    // Free bonus gold should be excluded
    history.push(makePull(seq++, charPool2.id, 5, { isFreeBonus: true }));

    const pool2Only = computeGoldTimeline(genshinPack, charPool2, history, 5, true);
    expect(pool2Only.total).toBe(1);
    expect(pool2Only.drops[0].interval).toBe(75);
    expect(pool2Only.avg).toBe(75);
    expect(pool2Only.nonGuarWinRate).toBe(1);

    // Pool 1 itself had 0 golds
    const pool1Only = computeGoldTimeline(genshinPack, charPool1, history, 5, true);
    expect(pool1Only.total).toBe(0);
  });
});
