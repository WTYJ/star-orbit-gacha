import { z } from 'zod';
import { isRegisteredPlugin } from './plugins';
import type { BannerPack } from './types';

const currencyMapSchema = z.record(z.string(), z.number().nonnegative());
const scopeSchema = z.enum(['banner', 'carryGroup']);
const imageFitSchema = z.enum(['contain', 'cover-right', 'cover-center', 'cover-top']);
const poolCategorySchema = z.enum(['limited', 'weapon', 'collab', 'standard', 'newbie', 'special']);

export const bannerPackSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  shortTitle: z.string().min(1),
  gameLabel: z.string().min(1),
  kind: z.enum(['original', 'mechanism-reference', 'game', 'custom']),
  gameShortName: z.string().optional(),
  logoUrl: z.string().optional(),
  supportsRadianceFitToggle: z.boolean().optional(),
  description: z.string(),
  assumptionNote: z.string(),
  updatedAt: z.string(),
  themeColor: z.string().min(1),
  sources: z.array(
    z.object({
      title: z.string().min(1),
      url: z.string().url(),
      kind: z.enum(['official', 'reference', 'assumption', 'note']),
      note: z.string().optional(),
    }),
  ),
  currencies: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      symbol: z.string().min(1),
      color: z.string().min(1),
      description: z.string().optional(),
    }),
  ),
  initialWallet: currencyMapSchema,
  exchangeRules: z.array(
    z.object({
      id: z.string().min(1),
      from: z.string().min(1),
      to: z.string().min(1),
      fromAmount: z.number().positive(),
      toAmount: z.number().positive(),
      label: z.string().min(1),
    }),
  ),
  pricing: z.object({ currencyId: z.string().min(1), perPull: z.number().positive() }),
  items: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      rarity: z.number().int().min(1).max(10),
      category: z.string().min(1),
      categoryLabel: z.string().optional(),
      subtitle: z.string().optional(),
      accent: z.string().optional(),
      imageUrl: z.string().optional(),
      imageFit: imageFitSchema.optional(),
      weight: z.number().positive().optional(),
      limited: z.boolean().optional(),
    }),
  ),
  pools: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      subtitle: z.string(),
      tagline: z.string().optional(),
      accent: z.string().min(1),
      poolCategory: poolCategorySchema.optional(),
      pullActionLabel: z.string().optional(),
      rarityLabels: z.record(z.string(), z.string()),
      itemIds: z.array(z.string().min(1)).min(1),
      baseRates: z.record(z.string(), z.number().min(0).max(1)),
      pityRules: z.array(
        z.object({
          rarity: z.number().int().positive(),
          hardLimit: z.number().int().positive().optional(),
          softStartAt: z.number().int().positive().optional(),
          softStep: z.number().positive().optional(),
          carryGroup: z.string().optional(),
        }),
      ),
      featuredRules: z.array(
        z.object({
          rarity: z.number().int().positive(),
          upItemIds: z.array(z.string().min(1)).min(1),
          chance: z.number().min(0).max(1),
          guaranteeEnabled: z.boolean(),
          guaranteeScope: scopeSchema.optional(),
          selectable: z.boolean().optional(),
          includeUpInOffBranch: z.boolean().optional(),
        }),
      ),
      firstTenFloor: z
        .object({
          rarity: z.number().int().positive(),
          withinPulls: z.number().int().positive(),
        })
        .optional(),
      itemWeights: z.record(z.string(), z.number().positive()).optional(),
      itemsPerUnit: z.number().int().min(1).max(100).optional(),
      unitLabel: z.string().optional(),
      carryGroup: z.string().optional(),
      cost: z.object({ single: currencyMapSchema, ten: currencyMapSchema.optional() }),
      tenPullDiscount: z
        .object({
          currencyId: z.string().min(1),
          count: z.number().int().positive(),
          costPerTen: z.number().nonnegative(),
          scope: scopeSchema.optional(),
        })
        .optional(),
      fate: z
        .object({
          rarity: z.number().int().positive(),
          maxPoints: z.number().int().positive(),
        })
        .optional(),
      spark: z
        .object({
          cost: z.number().int().positive(),
          targetCosts: z.record(z.string(), z.number().int().positive()).optional(),
          pointsPerPull: z.number().positive(),
          currencyId: z.string().optional(),
          targetItemIds: z.array(z.string().min(1)).min(1),
          scope: scopeSchema,
          expiryConversion: z
            .object({ currencyId: z.string().min(1), ratio: z.number().positive() })
            .optional(),
        })
        .optional(),
      milestones: z
        .array(
          z.object({
            id: z.string().min(1),
            at: z.number().int().positive(),
            scope: scopeSchema,
            label: z.string().min(1),
            rewardItemId: z.string().optional(),
            rewardWallet: currencyMapSchema.optional(),
            rewardRarity: z.number().int().positive().optional(),
            rewardCategory: z.string().optional(),
          }),
        )
        .optional(),
      lifecycle: z
        .object({
          maxPulls: z.number().int().positive().optional(),
          closeOnRarity: z.number().int().positive().optional(),
          allowedBatchSizes: z.array(z.number().int().positive()).min(1).optional(),
          finishCurrentBatchOnClose: z.boolean().optional(),
        })
        .optional(),
      plugins: z
        .array(
          z.object({
            id: z.string().min(1),
            enabled: z.boolean().optional(),
            scope: scopeSchema.optional(),
            options: z.record(z.string(), z.unknown()).optional(),
          }),
        )
        .optional(),
      rewardRules: z
        .array(
          z.object({
            id: z.string().min(1),
            label: z.string().optional(),
            rarity: z.number().int().positive().optional(),
            minRarity: z.number().int().positive().optional(),
            category: z.string().optional(),
            isUp: z.boolean().optional(),
            ownedBeforeMin: z.number().int().nonnegative().optional(),
            ownedBeforeMax: z.number().int().nonnegative().optional(),
            give: currencyMapSchema,
          }),
        )
        .optional(),
      officialReferenceRates: z
        .record(z.string(), z.object({ base: z.number().optional(), consolidated: z.number().optional() }))
        .optional(),
      pricingEquivalent: z
        .object({ currencyId: z.string().min(1), perUnit: z.number().positive() })
        .optional(),
      notes: z.array(z.string()),
    }),
  ),
  defaultPoolId: z.string().min(1),
});

export interface ValidationIssue {
  path: string;
  message: string;
}

export interface ValidationResult {
  success: boolean;
  data?: BannerPack;
  issues: ValidationIssue[];
}

function findDuplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) dup.add(value);
    seen.add(value);
  }
  return Array.from(dup);
}

export function validateBannerPack(input: unknown): ValidationResult {
  const parsed = bannerPackSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      issues: parsed.error.issues.slice(0, 60).map((issue) => ({
        path: issue.path.join('.') || 'root',
        message: issue.message,
      })),
    };
  }

  const pack = parsed.data as BannerPack;
  const issues: ValidationIssue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });

  for (const [label, ids] of [
    ['货币', pack.currencies.map((c) => c.id)],
    ['兑换规则', pack.exchangeRules.map((r) => r.id)],
    ['物品', pack.items.map((i) => i.id)],
    ['卡池', pack.pools.map((p) => p.id)],
  ] as Array<[string, string[]]>) {
    for (const id of findDuplicates(ids)) add(label, `存在重复的${label} ID：${id}`);
  }

  const currencyIds = new Set(pack.currencies.map((c) => c.id));
  const itemMap = new Map(pack.items.map((i) => [i.id, i]));
  const poolIds = new Set(pack.pools.map((p) => p.id));

  if (!poolIds.has(pack.defaultPoolId)) add('defaultPoolId', '默认卡池 ID 不存在');
  for (const key of Object.keys(pack.initialWallet)) {
    if (!currencyIds.has(key)) add('initialWallet', `初始钱包引用了未知货币：${key}`);
  }
  if (!currencyIds.has(pack.pricing.currencyId)) add('pricing.currencyId', '计价货币不存在');

  for (const rule of pack.exchangeRules) {
    if (!currencyIds.has(rule.from) || !currencyIds.has(rule.to)) {
      add(`exchangeRules.${rule.id}`, '兑换规则引用了不存在的货币');
    }
    if (rule.from === rule.to) add(`exchangeRules.${rule.id}`, '兑换来源和目标不能相同');
  }

  for (const pool of pack.pools) {
    const path = `pools.${pool.id}`;
    if (!poolIds.has(pool.id)) continue;

    const rateSum = Object.values(pool.baseRates).reduce((a, b) => a + b, 0);
    if (Math.abs(rateSum - 1) > 1e-5) {
      add(`${path}.baseRates`, `基础概率之和应为 100%，当前为 ${(rateSum * 100).toFixed(4)}%`);
    }

    for (const dupItemId of findDuplicates(pool.itemIds)) {
      add(`${path}.itemIds`, `卡池包含重复物品 ID：${dupItemId}`);
    }
    const poolItemSet = new Set(pool.itemIds);
    for (const id of pool.itemIds) {
      const item = itemMap.get(id);
      if (!item) add(`${path}.itemIds`, `卡池包含未知物品 ID：${id}`);
      else if (!(String(item.rarity) in pool.baseRates)) {
        add(`${path}.baseRates`, `缺少 ${item.rarity} 档物品「${item.name}」的基础概率`);
      }
    }
    if (pool.itemWeights) {
      for (const weightItemId of Object.keys(pool.itemWeights)) {
        if (!poolItemSet.has(weightItemId)) {
          add(`${path}.itemWeights`, `itemWeights 引用了不在当前卡池中的物品 ID：${weightItemId}`);
        }
      }
    }

    for (const [rarityText, rate] of Object.entries(pool.baseRates)) {
      if (rate > 0 && !pool.itemIds.some((id) => itemMap.get(id)?.rarity === Number(rarityText))) {
        add(`${path}.baseRates`, `${rarityText} 档配置了正概率，但池内没有该稀有度物品`);
      }
      if (!pool.rarityLabels[rarityText]) add(`${path}.rarityLabels`, `缺少 ${rarityText} 档显示名称`);
    }

    for (const rarity of findDuplicates(pool.pityRules.map((r) => String(r.rarity))).map(Number)) {
      add(`${path}.pityRules`, `稀有度 ${rarity} 存在多条保底规则`);
    }
    for (const rule of pool.pityRules) {
      const p = `${path}.pityRules.${rule.rarity}`;
      if (!(String(rule.rarity) in pool.baseRates)) add(p, `保底档位 ${rule.rarity} 没有基础概率`);
      if (!rule.hardLimit && !rule.softStartAt) add(p, '保底规则至少需要 hardLimit 或 softStartAt');
      if (rule.softStartAt && !rule.softStep) add(p, '配置 softStartAt 时必须同时配置 softStep');
      if (rule.softStep && !rule.softStartAt) add(p, '配置 softStep 时必须同时配置 softStartAt');
      if (rule.softStartAt && rule.hardLimit && rule.softStartAt > rule.hardLimit) {
        add(p, '软保底起始抽数不能大于硬保底抽数');
      }
    }

    for (const rarity of findDuplicates(pool.featuredRules.map((r) => String(r.rarity))).map(Number)) {
      add(`${path}.featuredRules`, `稀有度 ${rarity} 存在多条 UP 规则`);
    }
    for (const featured of pool.featuredRules) {
      const p = `${path}.featuredRules.${featured.rarity}`;
      if (!(String(featured.rarity) in pool.baseRates) || (pool.baseRates[String(featured.rarity)] ?? 0) <= 0) {
        add(p, `UP 档位 ${featured.rarity} 基础概率必须大于 0`);
      }
      for (const upId of featured.upItemIds) {
        const item = itemMap.get(upId);
        if (!item || !poolItemSet.has(upId)) add(p, `UP 物品不在当前卡池中：${upId}`);
        else if (item.rarity !== featured.rarity) add(p, `UP 物品「${item.name}」稀有度与规则档位不一致`);
      }
      const offCount = pool.itemIds.filter(
        (id) => itemMap.get(id)?.rarity === featured.rarity && !featured.upItemIds.includes(id),
      ).length;
      if (featured.chance < 1 && !featured.selectable && offCount === 0 && !featured.includeUpInOffBranch) {
        add(p, '存在非 UP 概率，但池内没有非 UP 候选物品（可勾选 includeUpInOffBranch 或补充非 UP 物品）');
      }
      if (featured.includeUpInOffBranch && featured.chance >= 1) {
        add(p, 'includeUpInOffBranch 在 chance=1 时不会触发');
      }
    }

    if (pool.firstTenFloor) {
      if (!(String(pool.firstTenFloor.rarity) in pool.baseRates)) {
        add(`${path}.firstTenFloor`, 'firstTenFloor 稀有度必须存在于 baseRates');
      }
      const hasFloorCand = pool.itemIds.some((id) => (itemMap.get(id)?.rarity ?? 0) >= pool.firstTenFloor!.rarity);
      if (!hasFloorCand) {
        add(`${path}.firstTenFloor`, 'firstTenFloor 档位及以上在池内没有候选物品');
      }
    }
    if (pool.pricingEquivalent && !currencyIds.has(pool.pricingEquivalent.currencyId)) {
      add(`${path}.pricingEquivalent`, 'pricingEquivalent 引用的货币不存在');
    }

    for (const key of Object.keys(pool.cost.single)) {
      if (!currencyIds.has(key)) add(`${path}.cost.single`, `单抽消耗引用未知货币：${key}`);
    }
    if (pool.cost.ten) {
      for (const key of Object.keys(pool.cost.ten)) {
        if (!currencyIds.has(key)) add(`${path}.cost.ten`, `十连消耗引用未知货币：${key}`);
      }
    }
    if (pool.tenPullDiscount && !currencyIds.has(pool.tenPullDiscount.currencyId)) {
      add(`${path}.tenPullDiscount`, '折扣十连引用的货币不存在');
    }
    if (pool.fate) {
      const f = pool.featuredRules.find((rule) => rule.rarity === pool.fate!.rarity);
      if (!f || f.selectable) add(`${path}.fate`, '定轨机制需要绑定一个非自选的 UP 规则');
    }
    if (pool.spark) {
      for (const id of pool.spark.targetItemIds) {
        if (!itemMap.has(id)) {
          add(`${path}.spark`, `井票兑换目标在卡包物品目录中不存在：${id}`);
        }
      }
      for (const [targetId, price] of Object.entries(pool.spark.targetCosts || {})) {
        if (!pool.spark.targetItemIds.includes(targetId) || price <= 0) {
          add(`${path}.spark`, `targetCosts 中的物品必须是可兑换目标且价格大于 0：${targetId}`);
        }
      }
      if (pool.spark.expiryConversion && !currencyIds.has(pool.spark.expiryConversion.currencyId)) {
        add(`${path}.spark`, '井票过期转化的目标货币不存在');
      }
      if (pool.spark.currencyId && !currencyIds.has(pool.spark.currencyId)) {
        add(`${path}.spark`, '井票绑定的钱包货币不存在');
      }
    }
    for (const dupId of findDuplicates((pool.milestones || []).map((m) => m.id))) {
      add(`${path}.milestones`, `存在重复的里程碑 ID：${dupId}`);
    }
    for (const m of pool.milestones || []) {
      if (m.rewardItemId && !itemMap.has(m.rewardItemId)) {
        add(`${path}.milestones.${m.id}`, `里程碑奖励物品不存在：${m.rewardItemId}`);
      }
      if (!m.rewardItemId && m.rewardRarity !== undefined) {
        const hasCand = pool.itemIds.some((id) => {
          const it = itemMap.get(id);
          return it && it.rarity === m.rewardRarity && (!m.rewardCategory || it.category === m.rewardCategory);
        });
        if (!hasCand) add(`${path}.milestones.${m.id}`, '自选里程碑奖励在池内没有符合条件的候选物品');
      }
      if (m.rewardWallet) {
        for (const cid of Object.keys(m.rewardWallet)) {
          if (!currencyIds.has(cid)) add(`${path}.milestones.${m.id}`, `里程碑奖励货币不存在：${cid}`);
        }
      }
    }
    for (const dupId of findDuplicates((pool.rewardRules || []).map((r) => r.id))) {
      add(`${path}.rewardRules`, `存在重复的副产物规则 ID：${dupId}`);
    }
    for (const reward of pool.rewardRules || []) {
      if (
        reward.ownedBeforeMin !== undefined &&
        reward.ownedBeforeMax !== undefined &&
        reward.ownedBeforeMin > reward.ownedBeforeMax
      ) {
        add(`${path}.rewardRules.${reward.id}`, 'ownedBeforeMin 不能大于 ownedBeforeMax');
      }
      for (const cid of Object.keys(reward.give)) {
        if (!currencyIds.has(cid)) add(`${path}.rewardRules.${reward.id}`, `副产物货币不存在：${cid}`);
      }
    }
    for (const plugin of pool.plugins || []) {
      if (!isRegisteredPlugin(plugin.id)) add(`${path}.plugins`, `未注册的机制插件：${plugin.id}`);
    }
  }

  return {
    success: issues.length === 0,
    data: issues.length === 0 ? pack : undefined,
    issues,
  };
}
