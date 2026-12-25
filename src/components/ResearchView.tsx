import { ExternalLink, Layers, Puzzle, ShieldAlert } from 'lucide-react';

const sources = [
  { title: '《原神》祈愿概率公示入口（当期 301 / 400 / 302 / 200）', url: 'https://ys.mihoyo.com/main/news/public', tag: '官方入口' },
  { title: '原神官方 gacha_info 当期列表（cn_gf01 list.json）', url: 'https://operation-webstatic.mihoyo.com/gacha_info/hk4e/cn_gf01/gacha/list.json', tag: '官方实时数据' },
  { title: '原神「捕获明光」机制 有问有答！', url: 'https://ys.mihoyo.com/main/news/detail/125326', tag: '官方' },
  { title: '崩坏：星穹铁道跃迁概率公示入口', url: 'https://sr.mihoyo.com/news?type=notice', tag: '官方入口' },
  { title: '星铁官方 gacha_info 当期列表（hkrpg list.json）', url: 'https://operation-webstatic.mihoyo.com/gacha_info/hkrpg/prod_gf_cn/gacha/list.json', tag: '官方实时数据' },
  { title: '绝区零调频概率公示前端入口', url: 'https://webstatic.mihoyo.com/static/mihoyo-nap-official-gacha-probability-fe/index.html?lang=zh-cn', tag: '官方入口' },
  { title: '绝区零官方 gacha_info 当期列表（nap list.json）', url: 'https://operation-webstatic.mihoyo.com/gacha_info/nap/prod_gf_cn/gacha/list.json', tag: '官方实时数据' },
  { title: '鸣潮官方：角色唤取活动（各版本通用）概率公示', url: 'https://mc.kurogames.com/main/news/detail/4954', tag: '官方' },
  { title: '鸣潮 4.0 版本内容说明（当期池与角色联动唤取归属）', url: 'https://mc.kurogames.com/main/news/detail/6045', tag: '官方' },
  { title: '库街区官方鸣潮图鉴（名称/星级/头像）', url: 'https://wiki.kurobbs.com/mc/home', tag: '官方图鉴' },
  { title: '明日方舟【现实之上六百米】标准寻访复刻公告（娜斯提 50%、150 定向选调）', url: 'https://ak.hypergryph.com/news/4912.html', tag: '官方' },
  { title: '明日方舟【将雪投火】限定寻访·庆典公告（300/200/75 契约、5倍权值）', url: 'https://ak.hypergryph.com/news/4916.html', tag: '官方' },
  { title: '明日方舟部分寻访规则调整说明（定向选调、中坚寻访与5★规则）', url: 'https://ak.hypergryph.com/news/2023033352.html', tag: '官方' },
  { title: '明日方舟公开游戏数据（角色名册、中坚与新池参数、头像 CDN）', url: 'https://github.com/Kengxxiao/ArknightsGameData', tag: '公开游戏数据' },
  { title: '终末地官网「雪凇幽梦」研发通讯（重构寻访与重构申领完整规则）', url: 'https://endfield.hypergryph.com/news/4776', tag: '官方' },
  { title: '终末地官网「绯红瑰宝」重构寻访1与「赤獠申领」重构申领1公告（当前正开）', url: 'https://endfield.hypergryph.com/news/7200', tag: '官方' },
  { title: '终末地官网《公测前瞻》研发通讯（免费加急十连不影响120大保底计数）', url: 'https://endfield.hypergryph.com/news/8564', tag: '官方' },
  { title: '终末地官网「锻砧、行囊与蜜糖」特许寻访说明（加急招募/情报书/武库配额）', url: 'https://endfield.hypergryph.com/news/8535', tag: '官方' },
  { title: '终末地卡池数据同步库（物品权重/概率/规则原文核对）', url: 'https://www.fz.wiki/wiki/%E5%8D%A1%E6%B1%A0', tag: '游戏数据同步' },
  { title: '白银之城官网（Elementa / 乐元素全球公测主站）', url: 'https://silverpalace.elementagames.com/zh-cn', tag: '官方入口' },
  { title: '白银之城 BWIKI 图鉴·角色（官方扉页立绘与简中译名）', url: 'https://wiki.biligame.com/byzc/%E5%9B%BE%E9%89%B4%C2%B7%E8%A7%92%E8%89%B2', tag: '公开图鉴' },
  { title: '白银之城 Motive 动机数据库（游戏内 5★/4★/3★ 动机图标）', url: 'https://www.silverpalacebuild.com/motives', tag: '游戏数据同步' },
  { title: '白银之城 TapTap 官方社区（2026-12-19《工作室信笺》概率与 100/80 保底机制详解）', url: 'https://www.taptap.cn/app/751799', tag: '官方公告' },
  { title: '异环官网（完美世界 Hotta Studio 公测主站与 FAQ）', url: 'https://yh.wanmei.com/', tag: '官方入口' },
  { title: '异环 BWIKI 图鉴（角色头像与弧盘 3D 图标数据库）', url: 'https://wiki.biligame.com/yh/%E8%A7%92%E8%89%B2%E5%9B%BE%E9%AA%8C', tag: '公开图鉴' },
];

const matrixRows = [
  {
    game: '明日方舟 · 标准寻访/定向选调/限定庆典/中坚（2019）',
    rate: '6★ 2%、5★ 8%、4★ 50%、3★ 40%（5★ 没有滚动 10 抽保底！）',
    pity: '连续 50 次未出 6★，第 51 次起从 4% 每次 +2% 直到硬保底（99 抽自然必 6★）。标准池之间继承，限定池之间不继承，中坚池自成一族。每个新池前 10 抽内必出 5★+ 仅一次（非每10抽滚动）。',
    up: '无米系“歪后必中”大保底。当期标准复刻娜斯提占 6★ 50%（有 150 定向选调：连续 150 次未出 UP 后下一次 6★ 必为 UP，只改判归属不强改第151抽档位）；轮换双 UP 两人合占 50%；将雪投火庆典限定两人合占 70%、往期限定 5 倍权值。',
    special: '将雪投火契约 300（当期新六）/200（往期限定）/75（5★ 奥尔佳），300 抽额外送 1 次塔露拉（不产契约不影响概率），过期契约 1:6 转参数模型。',
    url: 'https://ak.hypergryph.com/news/4916.html',
  },
  {
    game: '原神 · 角色活动祈愿（含 -2）（2020）',
    rate: '5★ 0.6%（综合 1.6%）；4★ 5.1%（综合 13.0%）',
    pity: '90 抽 5★；10 抽 4★ 或以上（保底时 4★ 99.4%、5★ 0.6%）。角色活动祈愿与角色活动祈愿-2 共享次数，与其他池独立。',
    up: '5★ 基础 50% UP、歪后下次 5★ 必 UP；4★ 50% UP 组、歪后下次 4★ 必 UP。另有「捕获明光」。',
    special: '捕获明光官方补充值：基础 0.018%、含它的综合 UP 占比 55%；连续三次都在第二次出 5★ 才拿到本期 UP，下次出 5★ 必触发。软保底分段未在公示给出。',
    url: 'https://ys.mihoyo.com/main/news/detail/125326',
  },
  {
    game: '原神 · 武器活动祈愿（神铸赋形）（2020）',
    rate: '5★ 0.7%（综合 1.85%）；4★ 6.0%（综合 14.5%）',
    pity: '80 抽 5★；10 抽 4★ 或以上。次数继承于武器活动祈愿，与其他类型独立。',
    up: '5★ 75% 为两把 UP 之一（均分），歪后下次 5★ 必为 UP 之一；4★ 75% UP 组、歪后下次 4★ 必 UP。',
    special: '神铸定轨命定值上限已由 2 降至 1：非当前定轨 5★ +1，满值下一金必为定轨；抽到定轨或换/取消定轨清零，命定值仅当期有效。抓取快照定轨目标综合 1.480%。',
    url: 'https://operation-webstatic.mihoyo.com/gacha_info/hk4e/cn_gf01/c441a2e7a02ae210915c3b140c3b9054b9d14f31/zh-cn.json',
  },
  {
    game: '崩坏：星穹铁道 · 角色/光锥跃迁、星缘相邀、Fate联动（2023）',
    rate: '角色 5★ 0.6%（1.6%），星缘相邀默认单 UP 综合 1.113%；光锥 5★ 0.8%（1.87%），单 UP 综合 1.534%',
    pity: '角色活动跃迁内部共享 90/10；光锥活动跃迁内部共享 80/10。Fate[UBW] 角色/光锥联动跃迁有各自独立共享组，不与普通活动跃迁混算。',
    up: '星缘相邀：50% 为本期 UP，另 50% 在“7个自选槽+UP槽”8 个等权槽中抽取（UP 默认占 1/8），故非必得 UP=q=56.25%，UP 综合率=1.6%/(2-q)=1.113%。光锥 75% + 25% 在全部 8 把光锥中抽取，q=78.125%，UP 综合率=1.87%/(2-q)=1.534%。',
    special: '获得 UP 即重置 5★ 计数与大保底（不论哪个分支）；当期三个角色活动跃迁（深海勿扰/芳华绝耀/晴音和鸣）互相共享；始发跃迁仅十连 8 通票、上限 50 次且官方未写“出金即关”。',
    url: 'https://operation-webstatic.mihoyo.com/gacha_info/hkrpg/prod_gf_cn/gacha/list.json',
  },
  {
    game: '鸣潮 · 4.0 角色活动 / 边缘幻梦联动 / 武器 / 新手（2024）',
    rate: '常规角色与武器活动 5★ 0.8%（综合 1.8%）、4★ 6.0%（12.0%）；新手万象新声 5★ 0.8%（官方综合 2.4%，纯 0.8% + 50 硬保底即约 2.42%）',
    pity: '角色活动共享 80 抽 5★ 保底；武器活动共享 80 抽；常驻角色/武器独立。万象新声上限 50 抽且一旦出 5★ 立即关池。',
    up: '角色活动 5★ 50% UP 歪后必 UP。当期安娜池 4★ UP 为炽霞/莫特斐/灯灯。武器活动出 5★ 100% 必为 UP 武器（软保底未公开，69起+5%为拟合假设）。',
    special: '角色联动唤取（边缘幻梦主题：露西/丽贝卡）只在相同联动主题内共享 5★ 保底，不与常规角色活动共享；使用捕梦波纹、产幻梦珊瑚。',
    url: 'https://mc.kurogames.com/main/news/detail/4954',
  },
  {
    game: '绝区零 · 独家 / 音擎 / 常驻频段（2024）',
    rate: '独家 S 0.6%（综合 1.6%）、A 9.4%（14.4%）；音擎 S 1.0%（2.0%）、A 15.0%（18.0%）',
    pity: '独家 S 90、A 10；音擎 S 80、A 10。保底在各自频段类型中持续累计，与不同频段互不影响。',
    up: '独家 S 50% UP、歪后必中；音擎 S 单 UP 75%、歪后必中；A 级分别为 50%/75% UP 组及歪后下次必 UP。',
    special: '当期快照还公示了「定制调频」（自定义非概率提升 S 与概率提升 A）；常驻频段前 5 次十连 8 折、首个 S 必为代理人（至多 50 抽新人保底）、累计 300 抽一次自选 S 代理人。',
    url: 'https://operation-webstatic.mihoyo.com/gacha_info/nap/prod_gf_cn/gacha/list.json',
  },
  {
    game: '明日方舟：终末地 · 特许寻访 / 重构寻访（2026-01）',
    rate: '6★ 0.8%（第66抽起 +5%/抽）、5★ 8.0%、4★ 91.2%（最低 4★，无 3★）',
    pity: '80 抽 6★、10 抽 5★+ 滚动保底：特许之间共享（char:special），重构之间共享（char:rerun），两类互不共享。120 大保底与奖励计数跨不同池/不同名系列不继承。',
    up: '每次出 6★ 均 50% 为当期 UP（没有米系歪后连锁大保底）。120 大保底按池（特许）或同名系列（重构）仅生效一次：第 120 抽仍未从正常寻访获得 UP 则强制出 UP。',
    special: '每寻访给 2000/200/20 武库配额。特许：30 抽送 10 次加急招募（基础概率、保证5★+、不吃也不改任何保底，出 UP 也不耗 120 井）、60 送情报书（下期10券）、240 送信物。重构：30/60/90 各送 10 次加急、120 与 240 按同名系列继承。',
    url: 'https://endfield.hypergryph.com/news/4776',
  },
  {
    game: '明日方舟：终末地 · 武库申领 / 重构申领（2026-01）',
    rate: '每件武器 6★ 4%（UP 占 25%，其余 6 把非UP均分）、5★ 15%、4★ 81%，无单件软保底',
    pity: '计费单位是“申领”：1 次申领花 1980 武库配额，一次随机出 10 件武器且必含至少 1 件 5★+。连续 3 次申领无 6★ 则第 4 次申领必出 6★；前 7 次无 UP 则第 8 次申领必出 UP（仅 1 次）。',
    up: '普通申领的 4 次 6★ 与 8 次 UP 计数都不跨池；重构申领 4 次 6★ 仅当期实例，但 8 次 UP 与累计赠礼跨同名系列继承。',
    special: '第 10 次申领送【补充武库箱】（自选非 UP 6★），第 18 次送 UP 武器，此后每 8 次交替（26箱、34UP…），赠礼不影响保底计数。官方含赠礼综合 6★ 率：首次 UP 前 5.3546%、之后 6.2212%。',
    url: 'https://endfield.hypergryph.com/news/4776',
  },
  {
    game: '异环 · 斯卡布罗集市（限定/常驻）与弧盘研募计划（2026-04）',
    rate: '角色棋盘 S 级基础 0.99%（综合 1.88%）、A 级 6%（10 抽保底）；弧盘研募 S 级基础 3.0%（综合 4.19%）、A 级 7%',
    pity: '角色棋盘采用两段“棋盘变格”：1–70 抽基准 0.99%，连续 70 抽未出后第 71–89 抽跃升至 19.59%，第 90 抽硬保底（限定间跨期继承）；弧盘研募仅限十连，60 抽保任意 S、80 抽必出当期 UP（跨期永久继承）。',
    up: '限定角色棋盘 S 级 100% 必为当期 UP，绝不歪常驻！弧盘研募出 S 时 25% 为当期限定，中途歪常驻 S 不清空 80 抽限定大保底。',
    special: '常驻棋盘「世间奇遇」使用捏造骰子，前 5 次十连 8 折（8 骰子）且累计 50 抽直接自选 1 名常驻 S 级角色；限定池使用质实骰子，弧盘池使用三重钥匙（160 环石 = 1 枚/把，钥匙亦可由游戏内方斯/银棋子兑换）。',
    url: 'https://yh.wanmei.com/',
  },
  {
    game: '白银之城 · 限时剧目 / 限时独白 / 固定与首演（2026-12）',
    rate: '限时剧目 5★ 基础 0.8%（限定 0.4% + 常驻 0.4%），官方综合 1.63%（限定 1.4%）；限时独白 5★ 基础 0.8%（限定 0.4% + 常驻 0.4%），综合 1.75%（限定 1.5%）；4★ 6%（综合 ~12%）',
    pity: '限时剧目 100 抽必出当期限定角色（第 66 抽起递增至第 99 抽 30%，第 100 抽 100%），同类跨期继承；限时独白 80 抽必出当期限定动机（66 抽起递增至第 79 抽 14.4%，第 80 抽 100%），同类跨期继承；4★ 均 10 抽保底。',
    up: '特色“双轨不重置”机制：限时池每次出常驻 5★ 均不重置限定 100/80 抽保底计数！仅抽到当期限定 5★ 时重置该计数器。无 50/50 歪后连锁。',
    special: '固定剧目（常驻角色）与固定独白（常驻动机）各为 80 抽保底，固定剧目累计 200 抽送「启幕自荐」5★ 自选；首演剧目（新手池）仅十连且前 5 次 8 折（8 张演绎弹），50 抽必出 5★ 且抽满关池。',
    url: 'https://silverpalace.elementagames.com/zh-cn',
  },
];

export function ResearchView() {
  return (
    <div className="research-view">
      <section className="section-intro">
        <div>
          <span className="eyebrow">资料核对日期：2026-12-25</span>
          <h1>二游抽卡机制调研与框架设计依据</h1>
          <p>优先读取厂商官网公告、游戏内概率公示的静态 JSON 原文，而不是只看攻略站的“体感软保底”。版本与池型规则会变，接入具体游戏时仍应以当期游戏内详情页为最终依据。</p>
        </div>
      </section>

      <div className="research-callout-grid">
        <div className="research-callout panel-card">
          <ShieldAlert size={24} />
          <h3>官方值 ≠ 攻略经验值</h3>
          <p>“74 抽起软保底、每抽 +6%”“80 抽武器池 63 抽起软保底”这类数值常见于玩家拟合，官方概率公示一般只写基础概率、含保底综合概率和硬保底上限。因此本项目把它们标成<strong>可关闭、可编辑的模拟假设</strong>。</p>
        </div>
        <div className="research-callout panel-card">
          <Layers size={24} />
          <h3>“继承”要拆成四个维度</h3>
          <p>调研显示至少有四种独立状态：① 抽数计数是否跨池共享；② “下次出该档必为 UP”是否跨池共享；③ 定轨/命定值是否只限当期池；④ 井票/契约能否跨期并如何过期转化。框架分别建模，不混为一谈。</p>
        </div>
        <div className="research-callout panel-card">
          <Puzzle size={24} />
          <h3>配置优先，代码插件兜底</h3>
          <p>常见规则全部走纯 JSON；类似“捕获明光连歪周期保护”这种跨周期状态机通过注册插件挂载。以后确定游戏，通常只需写一份新卡包 JSON，少数特殊机制再加几十行插件。</p>
        </div>
      </div>

      <section className="panel-card research-table-panel">
        <div className="panel-title-row">
          <div><h2>八款游戏官方规则矩阵（核对日期 2026-12-25）</h2><p>点击右侧「官方出处」打开公告或实时公示入口。模拟器内置的八款正式游戏卡包均已按此矩阵建模并配齐真实角色/武器/动机/弧盘贴图。</p></div>
        </div>
        <div className="table-scroll">
          <table className="data-table research-matrix">
            <thead>
              <tr><th>游戏 / 池型</th><th>公开基础 / 综合概率</th><th>抽数保底与继承</th><th>UP 与大小保底</th><th>特殊机制 / 井 / 生命周期</th><th>出处</th></tr>
            </thead>
            <tbody>
              {matrixRows.map((row) => (
                <tr key={row.game}>
                  <td><strong>{row.game}</strong></td>
                  <td>{row.rate}</td>
                  <td>{row.pity}</td>
                  <td>{row.up}</td>
                  <td>{row.special}</td>
                  <td><a className="external-link" href={row.url} target="_blank" rel="noreferrer">官方出处 <ExternalLink size={13} /></a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel-card research-table-panel">
        <h2>抓取的官方来源清单</h2>
        <p className="muted">米哈游游戏的当期静态公示链接带池子哈希，版本结束后 list.json 会指向新哈希；因此文档同时给出稳定的 list.json / 公示入口。</p>
        <div className="sources-grid">
          {sources.map((s) => (
            <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="source-card">
              <span className="source-tag">{s.tag}</span>
              <strong>{s.title}</strong>
              <span className="source-host">{new URL(s.url).hostname} <ExternalLink size={12} /></span>
            </a>
          ))}
        </div>
      </section>

      <section className="panel-card">
        <h2>框架分层与扩展点</h2>
        <div className="architecture-flow">
          <div className="arch-node"><small>输入层</small><strong>BannerPack JSON</strong><span>货币、物品目录、多个池、概率、保底、UP、定轨、井、里程碑、副产物、生命周期、插件参数</span></div>
          <div className="arch-arrow">→</div>
          <div className="arch-node"><small>守门层</small><strong>Zod + 跨表校验</strong><span>概率和 = 1、稀有度一致、UP/井候选非空、未知货币与未注册插件拦截</span></div>
          <div className="arch-arrow">→</div>
          <div className="arch-node accent"><small>核心层（纯 TS）</small><strong>逐抽状态机 Engine</strong><span>互斥档位分配、逐抽保底重置、UP 状态作用域、定轨、插件钩子、井与钱包扣费</span></div>
          <div className="arch-arrow">→</div>
          <div className="arch-node"><small>消费层</small><strong>React UI / Worker / Storage</strong><span>抽卡动画与历史、Web Worker 蒙特卡洛、精确分布曲线、localStorage 与 JSON/CSV 导入导出</span></div>
        </div>
        <div className="code-map-grid">
          <div><code>src/engine/types.ts &amp; engine.ts</code><span>纯 TS 逐抽状态机、互斥档位分配、前 N 抽保底、包型单位与事务扣费</span></div>
          <div><code>src/engine/plugins.ts &amp; src/plugins/gameMechanics.ts</code><span>声明式插件契约（含状态 HUD、解析曲线与作用域重置）及八游戏机制实现</span></div>
          <div><code>src/engine/analytics.ts &amp; src/workers/</code><span>精确解析曲线、Web Worker 蒙特卡洛、CDF 预算反查与 20 万件稳态采样</span></div>
          <div><code>src/engine/validation.ts &amp; scripts/validate_packs.mjs</code><span>Zod Schema + 跨表引用/重复 ID/权重键严格校验与 CLI 自检</span></div>
          <div><code>src/presets/registry.ts &amp; src/presets/games/*.json</code><span>八款正式游戏按需懒加载清单与 JSON 卡包</span></div>
          <div><code>src/state/GachaStore.tsx &amp; src/storage.ts</code><span>统一状态 Store、URL Hash 路由同步、撤销栈与防丢档本地持久化</span></div>
          <div><code>src/components/simulator/ &amp; src/styles/</code><span>高内聚拆分组件、零游戏硬编码 HUD 与模块化 CSS 设计体系</span></div>
          <div><code>docs/RESEARCH.md &amp; ARCHITECTURE.md</code><span>调研出处索引、公式推导与新游戏接入文档</span></div>
        </div>
      </section>

      <section className="panel-card">
        <h2>后面确定具体游戏时：接入清单</h2>
        <ol className="checklist">
          <li><strong>先确认池族（Banner Family）：</strong>限定角色、限定武器/装备、常驻、新手、联动、特别复刻、自选池分别有哪些？哪些池族之间共享垫刀和 UP 保底？在 JSON 里用相同的 <code>carryGroup</code> 串联。</li>
          <li><strong>复制最接近的内置正式卡包：</strong>在「自定义规则」导出任一机制最接近的正式游戏卡包（如米系大小保底、75% 单 UP、阶梯软保底 + 井、或常驻不重置双轨保底）作为起点，再按目标游戏修改 JSON。</li>
          <li><strong>在游戏内详情页逐项抄官方值：</strong>基础概率、综合概率、硬保底、UP 规则、保底重置条件。软保底若官方没公布，默认不填或显式标注“拟合假设”。</li>
          <li><strong>录入真实物品：</strong>在工作台「物品池」直接替换占位名称、删加物品、配置往期限定 weight 权值；或者用脚本把游戏 Wiki/API 的物品表转成 <code>items[]</code>。</li>
          <li><strong>配置兑换与周期边界：</strong>检查硬保底的继承键、井票 <code>scope</code> 和 <code>currencyId</code>、是否有分档 <code>targetCosts</code>、300 抽额外赠送这类 <code>milestones</code>，以及过期转化比例。</li>
          <li><strong>对特殊机制写插件：</strong>实现 <code>registerMechanicPlugin</code> 的 <code>beforeFeatured</code> / <code>afterPull</code>，把状态存在 <code>ctx.pluginData</code>，配置中写插件 id 和 options，并补单元测试。</li>
          <li><strong>用官方综合概率校验模型：</strong>跑 50,000–100,000 次蒙特卡洛，对比输出页“各稀有档位综合率”和“非 UP 占比”与官方公示是否一致。若明显偏离，优先检查软保底假设和池共享范围。</li>
          <li><strong>处理静态公示版本漂移：</strong>米哈游 <code>list.json</code> 会随版本换哈希；官方公告也常按“池型系列”写规则。新卡池上线后应核对当期详情，不要假设历史池永不调整。</li>
        </ol>
      </section>

      <div className="disclaimer-box">
        本项目是非商业、非官方的机制模拟与学习框架，与米哈游、鹰角网络、库洛、悠星、乐元素、完美世界等厂商无关联。八款正式游戏卡包依据 2026-12-25 官方概率公示与公开资料建模，未公开的软保底参数均已显式标注为可关闭假设。抽卡模拟结果不构成消费建议，请理性消费。
      </div>
    </div>
  );
}
