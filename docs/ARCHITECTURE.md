# 架构、配置字段与接入指南

本项目的核心目标是：**换一款二游时，尽量不改引擎和 UI，只新增一份卡包 JSON（`BannerPack`）以及可选的机制插件。**

---

## 1. 分层设计

```text
BannerPack (纯 JSON 配置)
   │
   ▼
validateBannerPack() ── Zod 结构校验 + 跨字段引用 / 候选非空 / 插件注册校验
   │
   ▼
src/engine/engine.ts ── applyPull / pullMany（原地修改传入的 draft state）
   ├── resolveTierDetails()       档位互斥概率（软/硬保底）
   ├── featuredRules + fate       UP 组、大小保底、自选、定轨命定值
   ├── plugins.ts                 beforeFeatured / afterPull 扩展钩子
   ├── rewardRules                副产物 / 重复转化
   └── spark / milestones         井票、兑换所、额外里程碑赠送
   │
   ├──► React UI（一次动作 clone 一次 state，整批结算后 setState；支持撤销栈）
   └──► Web Worker（lightClone 精简状态逐抽运行；关闭 history 记录，100k 轮不卡界面）
```

所有配置和 `EngineState` 都是**纯 JSON 可序列化对象**（没有 Map、函数、类实例），方便：

- 直接存 `localStorage`；
- 导出 / 导入 JSON 存档与自定义卡包；
- 通过 `postMessage` 发送给 Web Worker；
- 用同一种子重现完全一致的随机序列。

---

## 2. 核心配置结构（`src/engine/types.ts`）

### 2.1 `BannerPack`（一个卡包 = 共享一个存档与钱包的一组卡池）

| 字段 | 说明 |
| --- | --- |
| `id, title, shortTitle, gameLabel` | 卡包标识与界面标签 |
| `kind` | `original` / `mechanism-reference` / `custom` |
| `currencies[]` | 钱包货币定义 `{ id, name, symbol, color, description? }` |
| `initialWallet` | 新建存档时的初始货币数量 |
| `exchangeRules[]` | `{ from, to, fromAmount, toAmount, label }`，用于手动兑换与预算模式自动补票 |
| `pricing` | 蒙特卡洛预算折算基准 `{ currencyId, perPull }`（如晶石 160/抽） |
| `items[]` | 卡包物品总目录 `ItemDef[]`（可以被多个池引用） |
| `pools[]` | 卡池配置数组，共享同一个 `EngineState` 和钱包 |
| `defaultPoolId` | 默认选中的卡池 |
| `sources[]` | 来源链接 `{ title, url, kind: official/reference/assumption/note, note? }` |
| `assumptionNote` | 显示在抽卡页顶部黄色口径条上的说明 |

`ItemDef`：
- `rarity` 是数字（支持任意正整数，例如 6、5、4、3、2、1；引擎比较 `>=` 时用数值）。
- 显示名称通过每个池的 `rarityLabels` 映射（例如内部 5/4/3 显示成 `S级 / A级 / B级`）。
- `weight` 是该物品在**被抽中的候选组内部**的相对权重（默认 1）。例如往期限定写 `weight: 5`，就会在同组普通常驻 weight 1 之间获得 5 倍权重，不会改动外层 30% 剩余出率。

### 2.2 `pityRules[]`（抽数计数与软/硬保底）

```json
{
  "rarity": 5,
  "hardLimit": 90,
  "softStartAt": 74,
  "softStep": 0.06,
  "carryGroup": "character-event"
}
```

- **计数语义**：`state.pity[key]` 表示“连续多少抽没有获得该档或更高档物品”。下一抽的序号是 `drawNumber = counter + 1`。
- `softStartAt` 是从**第几抽**开始提升（74 表示第 74 抽开始加一次 `softStep`）。
  - 第 74 抽时 `drawNumber=74`，`targetRate = 0.006 + (74-74+1)*0.06 = 0.066`。
  - 明日方舟 51 抽开始为 4% 时写 `softStartAt: 51, softStep: 0.02`，第 51 抽 `0.02 + 0.02 = 0.04`。
- `carryGroup` 缺省取 `pool.carryGroup || pool.id`。相同稀有度、相同作用域 key 的卡池共享垫刀。

#### 互斥档位概率算法（重要）

`resolveTierDetails()` 按稀有度从高到低遍历所有配置的基础档位：

1. 若该档有 `pityRules`，先按软/硬保底算出该档目标概率 `targetRate`；否则 `targetRate = baseRate`。
2. 本抽分配给该档的边际概率 `marginalProbability = min(remaining, targetRate)`。
3. `remaining -= marginalProbability`，继续下一档；任何因精度或截断剩余的零头补给最低档。

效果：
- 平时 5★ 0.6%、4★ 5.1% → 剩余 94.3% 给 3★；
- 5★ 软保底涨到 20% → 5★ 拿 20%，4★ 仍拿基础 5.1%，剩余 74.9% 由 3★ 承担（高档升概率先挤占最低档，符合常见规则理解）；
- 第 10 抽 4★ 硬保底目标概率为 100%，但 5★ 先分配了 0.6%，于是 4★ 分配 `min(0.994, 1) = 0.994`、3★ 为 0，严格对应官方“99.4% 4★ / 0.6% 5★”。

#### 抽中物品后的更新规则（两条容易混淆的规则）

- **计数器**：对每个 `pityRule`，若 `item.rarity >= rule.rarity` 则计数归零，否则 +1。因此出 5★ 同时清零 5★ 和 4★ 的计数。
- **UP 必得标记（大保底）**：只有 `item.rarity === featuredRule.rarity` 时才更新该档的 guarantee！
  - 抽中该档且非 UP → 置 `true`；
  - 抽中该档且是 UP（或自选命中、定轨命中、大保底命中、捕获明光命中）→ 置 `false`；
  - 出了 5★ 时，不碰 4★ 的 guarantee，因为官方文字是“下次**获取 4★ 物品时**必为 UP”。

### 2.3 `featuredRules[]`（UP 规则）

```json
{
  "rarity": 5,
  "upItemIds": ["char-limited-a"],
  "chance": 0.5,
  "guaranteeEnabled": true,
  "guaranteeScope": "carryGroup",
  "selectable": false
}
```

- `chance` 是**抽到该稀有度之后**，属于 UP 组的**条件概率**，不是无条件概率。
  - 平概率日系池想要“3★ 总率 3%、单 UP 无条件 0.7%”，填 `chance: 0.7 / 3`。
- `upItemIds` 非空；当 `chance < 1` 且非 `selectable` 时，校验器要求该稀有度下必须存在非 UP 候选物品，防止歪的时候无物可抽。
- `guaranteeEnabled: false` 表示没有大小保底（如明日方舟限定寻访示例）；即使垫刀硬保底出了 6★，依然每次都按 `chance` 判定是否 UP。
- `selectable: true` 表示玩家自选池，抽中该档必定为当前选择的目标（用于鸣潮新手自选唤取这类池）。

### 2.4 定轨 `fate`

```json
{ "rarity": 5, "maxPoints": 1 }
```

- 必须绑定同 `rarity` 的非自选 `featuredRule`。
- 命定值 key 为 `${pool.id}::rarity:${rarity}::fate`，**只限当前池实例**，不随 `carryGroup` 共享（对应官方“命定值仅本期武器池生效”）。
- 定轨目标默认取 `upItemIds[0]`，界面下拉框通过 `setPoolSelection()` 切换，切换时命定值清零。
- 判定顺序：
  1. 若当前命定值 `>= maxPoints`：本次若出该档，强制选当前定轨目标，并清零命定值。
  2. 否则若处于大保底：命中 UP 组，再按 `item.weight` 从 UP 组内选物品（可能选到另一把 UP）。
  3. 否则按 `chance` 判是否命中 UP 组，再按权重选物品。
  4. 若最终选中的物品不是当前定轨目标（包括另一把 UP 或歪的常驻），命定值 `+1`（封顶 `maxPoints`）；若正好是定轨目标，清零。

### 2.5 井 / 交换所 `spark` 与里程碑 `milestones[]`

```json
{
  "cost": 300,
  "pointsPerPull": 1,
  "currencyId": "contract",
  "targetItemIds": ["limited-now", "limited-old", "five-up"],
  "targetCosts": { "limited-now": 300, "limited-old": 200, "five-up": 75 },
  "scope": "banner",
  "expiryConversion": { "currencyId": "model", "ratio": 6 }
}
```

- `scope`：
  - `banner`：计数仅当前池实例（换池各有自己的计数）；
  - `carryGroup`：与 `pool.carryGroup` 相同的池共享累计抽数对应的井点。
- **井点存储方式二选一**（推荐绑定钱包货币，避免两份账）：
  - 指定 `currencyId`：每抽给 `state.wallet[currencyId]` 增加 `pointsPerPull`，交换所兑换和过期转化都直接扣减/清零该钱包货币。此时**不要再在 `rewardRules` 里重复给同一货币发井票**。
  - 不指定 `currencyId`：使用内部 `state.sparkPoints`（适合不想在货币栏显示的内部点数）。
- 井票随每次 `applyPull` 增加，在免费模式和预算模式下都会累计；井兑换、直接赠送**不增加抽数、不改变垫刀、不触发抽卡副产物规则**。
- `targetCosts` 可选覆盖某个物品的价格，缺省用 `cost`。
- `expiryConversion` 是**手动结算**模型：真实游戏中兑换店关闭时间可能晚于卡池结束，自动在 299/300 边界清空会误导测试，因此由玩家点「结算井票」执行，将当前点数按比例转入目标货币并清零源点数。

`milestones[]`（例如 300 抽额外赠送）：

```json
{
  "id": "ak-300-extra",
  "at": 300,
  "scope": "banner",
  "label": "累计寻访 300 次额外赠送",
  "rewardItemId": "limited-now",
  "rewardWallet": { "starlight": 10 }
}
```

- 进度读的是作用域累计抽数 `state.scopePulls[...]`（出金**不会**重置这个累计数）。
- 每个作用域可领取一次（`state.claimedMilestones` 记录）。发放物品直接增加 `owned`，不走抽卡副产物，也不发契约，正好对应官方“额外赠送不产契约、不影响下一金概率”。

### 2.6 副产物与重复转化 `rewardRules[]`

每次 `applyPull` 抽中物品后，**所有条件匹配的规则都会叠加**发放 `give` 到钱包：

| 条件字段 | 匹配含义 |
| --- | --- |
| `rarity` | 严格等于该稀有度 |
| `minRarity` | 稀有度大于等于该值 |
| `category` | 物品类别（如 `character`、`weapon`） |
| `isUp: true` | 只匹配属于该档 UP 组的物品 |
| `isUp: false` | 只匹配“该档配置了 UP 规则，但这个物品不是 UP”的情况（3★ 无 UP 规则的低档不会误匹配） |
| `ownedBeforeMin` | 抽前已持有数量下限（例如 `1` 表示“重复获得”） |
| `ownedBeforeMax` | 抽前已持有数量上限（例如鸣潮/米系 `ownedBeforeMin:1, ownedBeforeMax:6` 表达第 2–7 次重复） |

赠送与井兑换不会触发这些“通过祈愿获得”的奖励规则；如果某游戏赠送也触发转化，再扩展独立函数即可。

### 2.7 折扣与生命周期

- `tenPullDiscount: { currencyId, count, costPerTen, scope }`：按**前 count 次已执行的十连操作**计数（`state.tenPullsCompleted`），与单抽穿插无关；对应绝区零常驻前 5 次十连 8 折。
- `lifecycle`：
  - `maxPulls`：本池总抽取次数上限（如星铁始发跃迁 50），达到后 `isPoolClosed` 为 true；
  - `closeOnRarity`：获得大于等于该稀有度物品时关池（如鸣潮万象新声 `closeOnRarity:5`）；
  - `allowedBatchSizes`：允许的操作批量，例如 `[10]` 表示只能十连；
  - `finishCurrentBatchOnClose`：默认 `true`，十连中途出金也会把已支付的当前十连抽完，下一次操作前关池；设为 `false` 则出金立刻中断本组十连。文档与内置说明已标出这一可配置假设。

### 2.8 支付与扣费（`pullMany`）

- `free: true`（UI 默认“无限资源”）：不扣钱包，但仍记录理论消耗、累计井票、发放副产物到钱包，方便测试规则循环。
- `free: false`：按 `planOperations` 拆成十连和单抽操作，**逐操作尝试支付**：
  - 先尝试用对应货币直接支付；
  - 不足且 `autoConvert: true` 时，在草稿钱包中按 `exchangeRules` 自动兑换（向上取整批次）；
  - 如果支付完仍不够本操作金额，整次操作**回滚草稿钱包**，不执行半截十连，后续操作停止；
  - 所以连续抽 70 抽如果中途资源耗尽，可以完成前面的 40 抽并报告 `partial: true`，而不会把钱包扣成负数。

---

## 3. 状态键速查（给调试与二次开发）

| 数据 | 位置 / key 规则 |
| --- | --- |
| 垫刀 | `state.pity[pityKey(pool, rule)]`；`key = (rule.carryGroup || pool.carryGroup || pool.id) + '::rarity:' + rule.rarity` |
| UP 大保底 | `state.guarantee[guaranteeKey(pool, rule)]`；按 `rule.guaranteeScope` 选 `pool.id` 或 `pool.carryGroup` |
| 井点 | `spark.currencyId` 有值则在 `state.wallet[currencyId]`，否则 `state.sparkPoints[sparkKey(pool)]` |
| 池累计抽数 | `state.poolPulls[pool.id]` |
| 作用域累计抽数（里程碑用） | `state.scopePulls['banner:'+pool.id]` 和 `state.scopePulls['group:'+carryGroup]` 同时维护 |
| 定轨目标与自选目标 | `state.selections[selectionKey(pool, rarity)]` |
| 命定值 | `state.fatePoints[fateKey(pool, rarity)]` |
| 关池标记 | `state.closedPools[pool.id]` |
| 持有数 | `state.owned[itemId]`（包含抽卡、井兑换和里程碑赠送） |
| 插件私有数据 | `state.plugins[pluginStateKey(pool, pluginEntry)]`，按插件 scope 隔离 |

---

## 4. 如何写一个新游戏专属插件

有些机制不适合纯 JSON，例如特殊保底计数、跨池抽数券返还、特殊双阶段抽奖、联动商店换抽等。框架提供注册表（`src/engine/plugins.ts`）：

```ts
import { registerMechanicPlugin } from './engine/plugins';
import { pityKey } from './engine/engine';

registerMechanicPlugin({
  id: 'my-special-banner',
  name: '某游戏专属保底保护',
  description: '示例：特定档位非 UP 时记录次数，达到阈值后给予额外保护',
  beforeFeatured(ctx) {
    // 只在大保底未生效时由引擎调用
    const targetRarity = Number(ctx.options.rarity ?? 5);
    if (ctx.rarity !== targetRarity) return;
    const count = Number(ctx.pluginData.specialCounter ?? 0);
    if (count >= 2) {
      return { forceUp: true, reason: '专属保底保护触发' };
    }
    // 也可以返回 { chanceOverride: 0.65 } 临时修改非必得 UP 概率
    return undefined;
  },
  afterPull(ctx) {
    const targetRarity = Number(ctx.options.rarity ?? 5);
    if (ctx.rarity !== targetRarity) return;
    // ctx.pluginData 是已经挂到 state.plugins[key] 上的可变对象，直接写入即可序列化保存
    if (!ctx.isUp) ctx.pluginData.specialCounter = Number(ctx.pluginData.specialCounter ?? 0) + 1;
    else ctx.pluginData.specialCounter = 0;
  },
});
```

然后在卡池 JSON 中挂载：

```json
{
  "plugins": [
    {
      "id": "my-special-banner",
      "enabled": true,
      "scope": "carryGroup",
      "options": { "rarity": 5 }
    }
  ]
}
```

插件约定：
- **只通过 `ctx.rng` 取随机数**，不要用 `Math.random()`，否则破坏“相同种子可复现”。
- 插件数据只放可 JSON 序列化的值（数字、字符串、布尔、普通对象/数组），不要直接往 `pluginData` 里塞 Map 或类实例。
- `beforeFeatured` 的 `forceUp` 会把结果分配为 UP 组物品；如果需要精确指定某个特殊物品（例如保底送特定限定物），可在插件里扩展 `engine.ts` 的上下文支持 `forceItemId`（当前版本插件接口提供 `forceUp` 和 `chanceOverride`，简单改判物品可在 `beforeFeatured` 或 `afterPull` 使用 `ctx.state` 辅助，后续需要时再正式加 `forceItemId` 返回值）。
- 注册要在加载卡包校验之前完成（例如在应用入口模块顶层 `import './plugins/myGamePlugins'`，副作用执行 `registerMechanicPlugin`）。

---

## 5. 概率与统计口径

### 5.1 精确分布曲线 `computeTierCurve()`

- 计算的是“距离下一次获得 **该档或以上** 物品还需几抽”的离散分布，因为出更高档也会重置该档垫刀计数。
- 对每条未来第 `k` 抽（`drawNumber = startCounter + k`），计算目标概率 `p(k)`，用条件递推：
  - `P(恰在第 k 抽) = S(k-1) × p(k)`
  - `S(k) = S(k-1) × (1 - p(k))`
  - `累计 F(k) = 1 - S(k)`
  - 期望 `E[T] = Σ S(k-1)`（对硬保底到 `hardLimit` 自然截尾，无硬保底算到生存概率 `< 1e-10`）。
- 不经过随机模拟，因此只要软保底假设给定，曲线上的 P50/P90 是确定精确值。

### 5.2 蒙特卡洛 `runMonteCarlo()`

- 在独立 Worker 中调用与手动抽卡**同一个 `applyPull()`**，所以定轨、共享大保底、插件状态机、权值、副产物与池子关池全部走同一套代码，不存在“UI 一套逻辑、模拟器另一套简化公式”。
- 目标类型：
  - `item`：按 `state.owned` 相对开局基线的**增量**判断是否获得指定物品 N 个（所以继承当前图鉴也能正确计算“再抽 1 个”）；
  - `up`：获得任一该档 UP 物品；
  - `rarity`：获得任一该稀有度物品。
- 可选策略：
  - `autoSpark`：对 `item` 目标，每次抽后若井点够目标物品的兑换价就自动兑换，直到目标满足；命中目标后立即停止，不会多换。
  - `autoMilestones`：里程碑达成即自动领取（若正好由赠送物品完成目标，路线记为 `milestone`）。
- **完成路线互斥且相加等于达成率**：`directFinishRate + sparkFinishRate + milestoneFinishRate = achievedRate`。
- **未达成样本**不混进 P50/P90：到 `maxPulls` 仍未完成计入 `capRate`；新手池等提前关池未完成计入 `closedRate`。页面上明确标注“分位数只在已达成目标的成功样本中计算”。
- **首次达成目标分布与长期稳态综合率严格分开**：
  - 上面的目标模拟在“拿到目标”时就停止本轮，路径存在条件截尾偏差，不能把剩余已抽路径汇总后当成官方公示的“长期综合概率”。
  - 因此每次运行还会用独立种子 `seed + ':long-run'` 另起一个干净状态，做 **3,000 抽预热（burn-in）+ 200,000 抽不中断连续抽取**，输出 `result.longRun`：
    - `rarityRates`：各档长期综合概率（与官方 1.6%、2% 等综合概率直接对照）；
    - `upGroupRates`：每抽落入各档 UP 组的无条件长期概率；
    - `targetItemRate`：若目标是特定物品，给出该物品在无限期连续抽取下的长期出率（与上方“平均多久首次拿到它”互补而不混用）。
  - 配置了 `lifecycle.maxPulls` 或 `lifecycle.closeOnRarity` 的有限生命周期池（如新手关池）不存在无限稳态，`longRun` 返回 `null`。
- **预算折算假设**：蒙特卡洛逐单抽推进，货币预算用 `抽数 × pricing.perPull` 估算，**不模拟十连折扣在不同十连批次边界下的组合开销**（例如把第 50 抽拆在两次十连边界）。如需精确预算模拟，可在现有 `pullMany` 上加按批次推进的专用模拟器。
- 随机数使用 Mulberry32 `SeededRng`，输入同一个 `seed` 和配置时结果可复现。

---

## 6. 接入一款新游戏的实操流程

1. 在「调研与架构」页核对公开机制矩阵和官方链接；若跨版本规则有变，打开当期游戏内详情页确认。
2. 选一个最接近的内置参考包，在「规则工作台」修改参数或导入 JSON。
3. 录入物品：
   - 小批量直接在工作台改占位名称、删加物品；
   - 大批量写一次性 Node 脚本生成 `items[]` 和 `pool.itemIds`（`rarity`、`category`、`weight`、`limited` 对应好）。
4. 配置池族继承：
   - 同池族共享的 `pool.carryGroup` 设为同一个字符串（或给 `pityRules` 单独写 `carryGroup`）；
   - 独立的常驻池/限定池 `carryGroup` 不要撞名；
   - UP 大保底作用域通常跟随 `carryGroup`（如果官方规则是大保底跨同池族共享），命定值会自动保持当前池独立。
5. 配井与活动结束规则：设置 `spark.currencyId` 绑定一种钱包货币、`scope`、分档 `targetCosts`、`expiryConversion`，再用 `milestones` 配 300 抽额外赠送等一次性奖励。
6. 配新手池：`tenPullDiscount` + `lifecycle.maxPulls` / `closeOnRarity` / `allowedBatchSizes`。
7. 配副产物：先核对是“每次抽固定给”还是“重复第 N 次给”还是“非 UP 额外给”，用 `rewardRules` 组合；需要特定角色专属道具时可加货币或扩展持有道具结构。
8. 补测试：仿照 `src/engine/__tests__/engine.test.ts` 用固定 `SequenceRng` 精确测试硬保底线、UP 翻转和共享作用域，再用 `validateBannerPack` 保证预设长期可加载。
9. 跑蒙特卡洛对照官方综合概率：如果 5★ 综合率官方是 1.6%，你的模型跑出来差很多，优先排查软保底假设（是否假设了不存在的线性曲线，或起始抽数差一）和垫刀重置条件。
10. 最后换立绘：给 `ItemDef` 加一个可选 `imageUrl`，在 `src/components/ItemCard.tsx` 中条件渲染 `<img src={item.imageUrl} .../>` 即可，无需改引擎。

## 7. 当前框架刻意保留的边界（避免过度设计）

- **卡池结束自动清井/清保底的时间表**没有做成实时时钟：二游常有“卡池结束 → 商店多开 3 天 → 再结算”的错峰规则，自动定时器容易误清玩家测试数据。目前用 `scope` + 手动「结算井票」+「重置当前池计数状态」表达，状态完全可控。
- **复杂多阶段转盘 / 双卡池合并抽数券返还 / 必出指定物品的“必得池”货币直购**：货币兑换和必得规则可近似表达，真正特殊的专用付费卡池建议走独立池配置或后续插件。如果以后确定要做这类机制，再扩展 `purchaseBundle` 类型的纯配置即可，不必现在猜。
- **未内置任何游戏的真实立绘或受版权保护的角色图标**：当前全部是原创 SVG 图形和原创占位名称，方便后续接入你自己的美术素材或明确对应游戏后再配置。


---

# 附录（2026-12-24 六游戏正式适配）：引擎新增能力与游戏插件接口

## 1. `BannerConfig` / 相关结构新增字段

- `itemWeights?: Record<string, number>`：按池覆盖 `ItemDef.weight`（同一物品在不同池可有不同权值，如原神 5 倍/5x 权值、卡池类别权重各半平衡）。
- `FeaturedRule.includeUpInOffBranch?: boolean`：非必得分支也从**该档全部池内物品（含 UP）**中按权重抽（星铁光锥 25% 分支官方原文“所有可获取的 5 星光锥”），引擎据此把 `isUp` 统一按 `item.id ∈ upItemIds` 判定，抽到 UP 自动重置抽数保底与清大保底状态。
- `firstTenFloor?: { rarity: number; withinPulls: number }`：池内前 `withinPulls` 次内必出该档或以上一次（`state.floorMet[pool.id]` 记录本池是否已兑现，出该档物品即标记，窗口最后一抽若尚未达成则强制从该档及以上物品中抽取）。
- `itemsPerUnit?: number`（默认 1）与 `unitLabel?: string`（如 `'次申领'`）：一次操作（如一次十连按钮 / 一次申领）产出的物品件数。`pullMany` 返回 `completedUnits`（消耗的“次”数）与 `completed`（实际产出物品件数）；`PlannedOperation.units` 表示本操作消耗的单位数。
- `pricingEquivalent?: { currencyId: string; perUnit: number }`：蒙特卡洛预算折算使用的池级等价货币（如终末地角色池 500 嵌晶玉/抽、申领池 1980 武库配额/次申领），优先级高于卡包默认 `pricing`。
- `MilestoneConfig.rewardRarity?` / `rewardCategory?`：当未指定固定 `rewardItemId` 时提供“自选奖励物品”里程碑（玩家在里程碑卡片下拉选择，`state.selections[milestoneSelectionKey(pool.id, m.id)]` 保存所选 ID；`exchangeSpark`/`claimMilestone` 会发放所选物品的 +1 持有，蒙特卡洛自动领取同样生效）。
- `ItemDef.imageUrl?: string` 与 `ItemDef.subtitle?: string`：物品头像 URL 与副标题，UI 中 `<img loading="lazy" referrerPolicy="no-referrer">` 渲染并在加载失败时回退 SVG 徽标。

## 2. 加急招募 / 免费赠送抽（`pullFreeBonus`）

```ts
pullFreeBonus(pack, pool, state, count, currencyId, rng, { recordHistory, minRarityPerTen }): PullResult[]
```
- 从 `state.wallet[currencyId]` 扣券（`count` 为免费抽次数，10 代表一次免费十连），若余额不足直接返回空数组不执行。
- 内部调用 `applyPull(..., { isFreeBonus: true })`：走 `pool.baseRates` 基础概率、**不修改 `state.pity`、`state.guarantee`（强制按非必得处理）、`state.poolPulls`、`scopePulls`、`spark`、命定值和 `totalPulls`**，只更新图鉴 `owned` 与 `rewardRules` 钱包副产物，并累加 `state.bonusPullsTotal`；`result.isFreeBonus = true`，tags 带「免费赠送抽」，卡片右上角显示「加急」徽章。
- 每 10 抽一组拒绝采样确保至少一件 `minRarityPerTen`（默认 5★+），且草稿状态以 `recordHistory: false` 计算、接受后一次性追加正式历史，复杂度为 O(N) 而非 O(N²)。

## 3. 机制插件接口扩展（`src/engine/plugins.ts`）

`MechanicPlugin` 现在支持三个生命周期钩子（`beforeRarityRoll` 在档位抽取前执行，`beforeFeatured` 在该档选物前执行——**包括没有 featuredRule 的档位**，此时 `baseChance=1`）：
- `beforeRarityRoll(ctx)`：读取 `ctx.pityCounters`、`ctx.marginalProbabilities`、`ctx.itemIndexInBundle`（1..itemsPerUnit，用于包型保底识别本组第几件）。返回 `{ forceRarity?: number, probabilities?: Record<number, number>, reason?: string }`，可直接改本件档位概率或强制档位。
- `beforeFeatured(ctx)`：返回 `{ forceUp?: boolean, forceItemId?: string, customCandidateIds?: string[]（允许重复 ID 充当额外槽位）, chanceOverride?: number, reason?: string }`。
- `afterPull(ctx)`：含 `isFreeBonus`、`tags`（插件可往 `tags` push 本次触发的提示，会显示在结果卡上）。

**重要**：Web Worker 的上下文独立于主线程！`src/workers/monteCarlo.worker.ts` 顶部必须 `import '../plugins/gameMechanics';`（已加），否则 Worker 内注册表会缺少游戏插件导致后台模拟结果偏离手动抽卡。

## 4. 本轮内置的游戏专属插件（`src/plugins/gameMechanics.ts`）

| 插件 ID | 用途与 options | 状态键/作用域 |
| --- | --- | --- |
| `hsr-star-link` | 星铁星缘相邀 7 槽 + UP 槽 8 槽抽取；`options: { rarity: 5, groupKey, selectedIds, upItemId }` | 槽位选择存 `selections[starLinkSlotSelectionKey(groupKey, i)]`（同 `groupKey` 跨池共享玩家自选配置） |
| `ak-selector-pity` | 方舟 150 选调；`mode: 'consecutive'`（连续未出 UP）或 `'cumulative'`（累计抽数），仅对 `rarity` 6 触发改判 | `scope: 'banner'`，`pluginData.used` 保证当期仅生效一次 |
| `ak-unowned-first-six` | 跨年欢庆类首次 6★ 必为未拥有干员（工具箱插件） | `scope: 'banner'` |
| `ef-headhunt-guarantees` | 终末地角色 120 单次大保底 + 30（或 30/60/90）加急免费十连发放 + 60 情报书折算 + 240 信物；`options: { mode: 'chartered'|'reforge', seriesKey, freeCurrencyId: 'freePull', infoBookCurrencyId }` | 跨池继承通过共享键 `state.plugins['ef-headhunt::{mode}::{seriesKey}']` 实现：特许传 `pool.id`（各池独立），重构同名传同一 `series-luoxi-reforge`（跨 #1/#2 继承），异系列传不同 key |
| `ef-arsenal` | 终末地武库/重构申领包型保底；`options: { mode: 'normal'|'reforge', seriesKey, upItemId }` | 当前池内计数（4 次 6★、本组 flags）按 `scope: 'banner'`；`up8Miss/up8Done` 放在 `ef-arsenal-series::{seriesKey}` 以支持重构同名继承；申领箱自选目标存 `selections['ef-box::'+pool.id]` |
| `ef-beginner-journey` | 终末地启程寻访满 40 抽自动发自选 6★ 武器；`options: { atPulls: 40, weaponItemIds }` | 目标存 `selections['ef-journey::'+pool.id]` |
| `zzz-standard-newcomer` | 绝区零常驻首个 S 必为代理人且 ≤50 抽；`options: { agentItemIds, rarity: 5, hardAt: 50 }` | `scope: 'banner'`，`pluginData.firstSDone` |

## 5. 卡包文件与插件分层

- 八款正式卡包静态存放于 `src/presets/games/{arknights,genshin,hsr,wuwa,zzz,endfield,nte,silverpalace}.json`，由 `src/presets/registry.ts` 按官方公测时间排序并动态 `import()` 按需加载。
- 各游戏专属机制插件按游戏拆分为 `src/plugins/games/{arknights,hsr,zzz,endfield,nte,silverpalace}.ts`，由 `src/plugins/gameMechanics.ts` 统一注册。
- 游戏版本换期后，可按新公示调整对应池的 `itemIds`、`featuredRules[].upItemIds`、`subtitle/notes`；`itemWeights` 用来精确控制非 UP 候选的类别分配。
- 规则与单测覆盖见 `src/engine/__tests__/`、`src/storage.test.ts`、`src/utils/chart.test.ts`、`src/components/analytics/analyticsHelpers.test.ts`、`src/state/GachaStore.test.ts` 与 `scripts/validate_packs.mjs`。
