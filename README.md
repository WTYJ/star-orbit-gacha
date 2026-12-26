# 星轨工坊（Star Orbit Gacha）

[![CI & Deploy](https://github.com/WTYJ/star-orbit-gacha/actions/workflows/ci-deploy.yml/badge.svg)](https://github.com/WTYJ/star-orbit-gacha/actions/workflows/ci-deploy.yml)
[![Release](https://img.shields.io/github/v/release/WTYJ/star-orbit-gacha?color=63d8ff)](https://github.com/WTYJ/star-orbit-gacha/releases)

一个**纯前端、本地运行、规则与具体游戏解耦**的二游抽卡模拟器、蒙特卡洛概率测算台与可视化规则工坊。  
在线体验：**https://wtyj.github.io/star-orbit-gacha/**

现已内置 **8 款正式游戏、50 个独立卡池、898 件含官方/图鉴实图物品**（按官方公测时间排序，全库 `missingImg = 0`）：

| 顺序 | 游戏 | 卡池数 | 核心还原机制 |
| --- | --- | :---: | --- |
| 1 | **明日方舟** | 5 | 50 抽起每次 +2% 软保底、每池前 10 抽内 5★ 保底（不套用米系滚动 10 抽）、150 定向选调、庆典 70% 双 UP + 往期 5 倍权值 + 300/200/75 分档井与 300 赠礼 |
| 2 | **原神** | 4 | 双角色池共享 90/10 软硬保底、「捕获明光」连歪周期保护（支持 55% 综合拟合切换）、神铸赋形 75% 双 UP + 上限 1 命定值定轨 |
| 3 | **崩坏：星穹铁道** | 8 | 并行角色/光锥共享保底、独立联动池（Fate[UBW]）、「星缘相邀」7 槽自定义角色（8 槽概率实时联动）、常驻 300 自选、始发 8 折新手池 |
| 4 | **鸣潮** | 8 | 80 抽软硬保底、100% 不歪武器活动唤取、联动独立保底、余波珊瑚分档副产物、出金关池新手池 |
| 5 | **绝区零** | 6 | 独家/音擎共享保底、A 级代理人/音擎官方细分概率、常驻前 5 次十连 8 折 + 首 S 必为代理人（≤50 抽）+ 300 自选、自选 UP 邦布池（切目标不清保底） |
| 6 | **明日方舟：终末地** | 8 | 特许/重构角色 80 小保底 + 120 抽当期/同名系列大保底 + 30/60/90 加急免费十连 + 240 信物；武库/重构申领（1 次申领 = 10 件武器，4/8 包型保底与 10/18/26 交替赠礼） |
| 7 | **异环（NTE）** | 5 | 斯卡布罗集市动态棋盘（前 70 抽 0.99% → 第 71 抽变格跃升 19.59% → 90 抽硬保底，限定 100% 不歪）；弧盘研募计划 60 抽保 S + 80 抽必出当期 UP（跨期继承） |
| 8 | **白银之城** | 6 | 限时剧目（100 抽）/ 限时独白（80 抽）专属双轨机制：中途出常驻 5★ 不重置限定保底计数，第 66 抽起仅提升当期限定概率至硬保底必得 |

![六游戏切换主界面](docs/screenshots/six-games-genshin.png)
![星缘相邀7槽](docs/screenshots/six-games-hsr-starlink.png)
![终末地申领池](docs/screenshots/six-games-endfield-arsenal.png)
![概率与统计](docs/screenshots/04-analytics.png)

---

## 核心能力

- **逐抽状态机引擎**：纯 TypeScript 零 React/DOM 依赖，十连与任意 N 连严格按第 1→N 抽逐抽结算；高星往低星互斥分配概率；独立作用域控制（垫刀、大保底、定轨、井票、里程碑、十连折扣、关池条件、免费赠抽）。
- **声明式专属机制插件**：按游戏拆分至 `src/plugins/games/`，统一通过 `beforeRarityRoll` / `beforeFeatured` / `afterPull` / `computeTierCurve` / `inspectState` / `resetScope` 契约接入 HUD、状态编辑器与解析曲线。
- **概率测算与 1:1 统计图**：
  - 默认「从零开始（标准新池）」测算，也可一键同步当前抽卡台进度并自动警示一次性大保底消耗状态；
  - Web Worker 异步执行蒙特卡洛（单池多命 & 跨池 `0+1 / 1+1 / 2+1 / 6+1` 组合），支持 20 万抽长期稳态与官方公示综合率对照；
  - 直方图 + 累计达成率 S 曲线与精确逐抽曲线均采用 1:1 CSS 像素自适应坐标系（桌面 `320px` / 移动 `250px`），跟手浮窗严格夹紧防裁切。
- **可视化规则工坊**：支持修改基础率、软硬保底、UP 概率与名称、池内权重、定轨、井、折扣与专属插件数字参数，提供 JSON 源码双向编辑与 Zod + 跨表严格校验，另存为自定义卡包持久化至本地 `localStorage`。
- **数据与复现**：多步撤销栈（支持快捷键 `1` 单抽 / `0` 十连 / `Z` 撤销）、UTF-8 BOM CSV 导出、存档 JSON 导入导出、固定随机种子复现，100% 本地运行零云端上报。

---

## 立即运行

### 方式 A：在线访问（推荐）
直接打开 GitHub Pages 部署页：**https://wtyj.github.io/star-orbit-gacha/**

### 方式 B：macOS 访达双击
在项目目录中双击：
- **`一键启动.command`**：自动后台启动并打开默认浏览器（端口冲突自动切换空闲端口）；
- **`一键退出.command`**：一键安全停止后台服务（也可直接点网页右上角「退出服务」按钮）。

### 方式 C：终端脚本 / 常规 pnpm

```bash
# 一键启停脚本
./start.sh                 # 后台启动并打开浏览器（默认 http://127.0.0.1:5173）
./stop.sh                  # 停止后台服务
./start.sh --status        # 查看运行状态与日志
./start.sh --port 5174     # 指定端口（支持 --preview / --fg / --no-open）

# 常规 Node 20+ 与 pnpm
pnpm install
pnpm dev                   # 启动开发服务器
pnpm validate:packs        # 离线校验 8 款游戏 JSON 卡包完整性
pnpm test                  # 运行全量引擎、边界、八游戏规则与前端辅助单测
pnpm build                 # 严格 TypeScript 检查 + 路由懒加载分块生产构建
pnpm preview               # 预览 dist 生产构建
```

---

## 目录结构

```text
src/
├── engine/                     # 纯 TypeScript 规则核心（零 React/DOM 依赖，可在 Worker / Node 直接运行）
│   ├── types.ts                # 配置、状态、解析曲线与插件 UI 契约类型
│   ├── engine.ts               # 逐抽状态机、互斥档位、支付事务、井/里程碑与撤销辅助
│   ├── plugins.ts              # 声明式插件注册表与通用曲线构建器
│   ├── analytics.ts            # 精确解析分布与单池/跨池蒙特卡洛统计汇总
│   ├── validation.ts           # Zod Schema + 跨表引用、概率和=1、权重键严格校验
│   ├── rng.ts                  # 可复现 SeededRng（Mulberry32）
│   └── __tests__/              # 引擎、边界、8 款游戏专项数学校准与长期稳态测试
├── plugins/
│   ├── gameMechanics.ts        # 专属机制插件统一注册入口
│   └── games/                  # 按游戏拆分的独立机制插件（arknights/hsr/zzz/endfield/nte/silverpalace）
├── presets/
│   ├── registry.ts             # 按公测时间排序的 GAME_MANIFEST 与按需动态 import 懒加载器
│   └── games/*.json            # 8 款正式游戏卡包（全部独立分块按需加载）
├── state/
│   └── GachaStore.tsx          # 全局状态 Store、Hash 路由、多步撤销栈与防丢档持久化
├── hooks/ & workers/ & utils/  # Web Worker 蒙特卡洛生命周期、弹层关闭 Hook、1:1 图表尺寸与格式化工具
├── components/
│   ├── chrome/                 # 顶栏游戏切换器 / 资源钱包 / 设置弹层
│   ├── simulator/              # 卡池切换条 / BannerHero / 快捷编辑保底 HUD / 抽卡台 / 侧栏记录图鉴
│   ├── analytics/              # 概率测算纯函数规划器与高级抽屉
│   ├── workshop/               # 规则工坊快速微调 / 物品权重 / 进阶机制 / 插件参数子面板
│   └── ...                     # 抽卡台、概率测算、规则工坊、研究出处与关于页（次级路由按需懒加载）
└── styles/                     # 模块化 CSS 设计体系（7 级字号阶梯 + 5 级图形栅格）
docs/
├── RESEARCH.md                 # 各游戏官方概率出处、机制对比与社区拟合口径说明
└── ARCHITECTURE.md             # 引擎架构、作用域不变量、插件 API 与新游戏接入指南
```

## 免责声明

星轨工坊为非商业、非官方的抽卡机制模拟与概率学习工具，与各游戏研发及发行厂商无任何关联；所涉游戏名称、角色/武器/动机/弧盘名称与美术素材版权均归原权利人所有。所有模拟与概率测算仅作数学期望参考，不构成任何消费建议。
