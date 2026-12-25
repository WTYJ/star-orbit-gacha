#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
历史数据抓取阶段使用的离线构建参考脚本（ZZZ / 鸣潮 / 明日方舟 / 终末地）。
说明：本脚本依赖当初抓取缓存（/tmp），仓库内正式卡包位于 src/presets/games/*.json，
日常数据校验请运行 `node scripts/validate_packs.mjs`（零外部缓存依赖）。
"""
import json, os, re, hashlib

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src', 'presets', 'games')
os.makedirs(OUT, exist_ok=True)
UPDATED = '2026-12-24'

def hsh(s):
    return hashlib.md5(s.encode('utf-8')).hexdigest()[:10]

def labels_for(rates, custom=None):
    d = {str(k): f'{k}★' for k in rates}
    if custom: d.update(custom)
    return d

# ==================================================================
# 3. ZENLESS ZONE ZERO
# ==================================================================
zzz_icon = json.load(open('/tmp/final_zzz_icons.json'))
zzz_types = {t: json.load(open(f'/tmp/zzz_type_{t}.json')) for t in [1001, 2001, 2003, 3001, 3003, 5001]}

zzz_official_img = {}
for d in zzz_types.values():
    for k, v in d.items():
        if isinstance(v, list) and (k.startswith('items_') or k.endswith('_customize_items')):
            for it in v:
                if it.get('image_url') and it.get('item_name'):
                    zzz_official_img.setdefault(it['item_name'], it['image_url'])

zzz_items = {}
def z_item(name, rarity, kind):
    cat = {'agent': 'character', 'engine': 'weapon', 'bangboo': 'bangboo'}[kind]
    cl = {'agent': '代理人', 'engine': '音擎', 'bangboo': '邦布'}[kind]
    ic = zzz_icon.get({'agent': 'agents', 'engine': 'engines', 'bangboo': 'pets'}[kind], {}).get(name)
    prefix = {'agent': 'zzz-a-', 'engine': 'zzz-e-', 'bangboo': 'zzz-b-'}[kind]
    iid = prefix + hsh(name)
    if iid not in zzz_items:
        zzz_items[iid] = item(iid, name, rarity, cat, cl, zzz_official_img.get(name) or ic, limited=False)
    elif zzz_official_img.get(name) and not zzz_items[iid].get('imageUrl'):
        zzz_items[iid]['imageUrl'] = zzz_official_img[name]
    return iid

def item(iid, name, rarity, category='character', cat_label='角色', icon=None, limited=False, weight=1, subtitle=None, accent=None):
    d = {'id': str(iid), 'name': name, 'rarity': rarity, 'category': category, 'categoryLabel': cat_label, 'weight': weight, 'limited': limited}
    if icon: d['imageUrl'] = icon
    if subtitle: d['subtitle'] = subtitle
    if accent: d['accent'] = accent
    return d

for t, d in zzz_types.items():
    for key, kind, rar in [
        ('items_avatar_star_5', 'agent', 5), ('items_avatar_star_4', 'agent', 4),
        ('items_light_cone_star_5', 'engine', 5), ('items_light_cone_star_4', 'engine', 4), ('items_light_cone_star_3', 'engine', 3),
        ('items_pet_star_5', 'bangboo', 5), ('items_pet_star_4', 'bangboo', 4),
    ]:
        for it in d.get(key) or []:
            z_item(it['item_name'], rar, kind)
    for it in d.get('items_up_star_5') or []:
        kind = 'agent' if t in (2001, 2003) else 'engine'
        iid = z_item(it['item_name'], 5, kind)
        zzz_items[iid]['limited'] = True
    for it in d.get('items_up_star_4') or []:
        kind = 'agent' if t in (2001, 2003) else 'engine'
        z_item(it['item_name'], 4, kind)

def zzz_reward_rules(include_s_engine):
    r = [
        {'id': 'zzz-b-res', 'rarity': 3, 'category': 'weapon', 'give': {'residue': 20}, 'label': 'B级信号：信号残响×20'},
        {'id': 'zzz-a-eng', 'rarity': 4, 'category': 'weapon', 'give': {'echo': 8}, 'label': 'A级音擎：信号余波×8'},
        {'id': 'zzz-a-ag-dup', 'rarity': 4, 'category': 'character', 'ownedBeforeMin': 1, 'ownedBeforeMax': 6, 'give': {'echo': 8}, 'label': '第2~7次重复A级代理人：余波×8'},
        {'id': 'zzz-a-ag-max', 'rarity': 4, 'category': 'character', 'ownedBeforeMin': 7, 'give': {'echo': 20}, 'label': '第8次起重复A级代理人：余波×20'},
    ]
    if include_s_engine:
        r.append({'id': 'zzz-s-eng', 'rarity': 5, 'category': 'weapon', 'give': {'echo': 40}, 'label': 'S级音擎：信号余波×40'})
    r += [
        {'id': 'zzz-s-ag-dup', 'rarity': 5, 'category': 'character', 'ownedBeforeMin': 1, 'ownedBeforeMax': 6, 'give': {'echo': 40}, 'label': '第2~7次重复S级代理人：余波×40'},
        {'id': 'zzz-s-ag-max', 'rarity': 5, 'category': 'character', 'ownedBeforeMin': 7, 'give': {'echo': 100}, 'label': '第8次起重复S级代理人：余波×100'},
    ]
    return r

def balance_off_weights(item_ids, up4_ids, map_items):
    iw = {}
    off_c = [i for i in item_ids if '-a-' in i and i not in up4_ids and map_items[i]['rarity'] == 4]
    off_e = [i for i in item_ids if '-e-' in i and map_items[i]['rarity'] == 4 and i not in up4_ids]
    if off_c and off_e:
        for i in off_c: iw[i] = round(1.0 / len(off_c), 6)
        for i in off_e: iw[i] = round(1.0 / len(off_e), 6)
    for u in up4_ids: iw[u] = 1
    return iw

def zzz_event_pool(t, pid, accent, label_text):
    d = zzz_types[t]
    kind_up = 'agent' if t in (2001, 2003) else 'engine'
    up5_ids = [z_item(it['item_name'], 5, kind_up) for it in d.get('items_up_star_5') or []]
    up4_ids = [z_item(it['item_name'], 4, kind_up) for it in d.get('items_up_star_4') or []]
    up5_names = [it['item_name'] for it in d.get('items_up_star_5') or []]

    if kind_up == 'agent':
        s5_ids = [z_item(it['item_name'], 5, 'agent') for it in d.get('items_avatar_star_5') or []]
        a4_ids = [z_item(it['item_name'], 4, 'agent') for it in d.get('items_avatar_star_4') or []]
        ae4_ids = [z_item(it['item_name'], 4, 'engine') for it in d.get('items_light_cone_star_4') or []]
        b3_ids = [z_item(it['item_name'], 3, 'engine') for it in d.get('items_light_cone_star_3') or []]
        all4 = list(dict.fromkeys(up4_ids + a4_ids + ae4_ids))
        all5 = list(dict.fromkeys(up5_ids + s5_ids))
        base_rates = {'5': 0.006, '4': 0.094, '3': 0.90}
        pity5 = {'rarity': 5, 'hardLimit': 90, 'softStartAt': 74, 'softStep': 0.06}
        ref = {'5': {'base': 0.006, 'consolidated': 0.016}, '4': {'base': 0.094, 'consolidated': 0.144}}
        carry = 'zzz-exclusive'
        chance5 = 0.5
        notes = [
            f'核对日期 2026-12-24：绝区零「{label_text}」官方公示：S级代理人基础 0.6%（综合 1.6%，UP 综合 1.067%），90 抽 S 硬保底；50% 概率为本期限定 UP，非 UP 后下次 S 代理人必为 UP。同属「独家频段」的卡池（本包燃夜为昼与璨光清音）共享调频保底计数，与其他频段独立。',
            'A级信号基础 9.4%（官方细分 A级代理人基础 7.05%、A级音擎基础 2.35%），综合 14.4%，10 抽必出 A 或 S。A 级物品 50% 为 UP 代理人组（露西、本均等），非 UP 后下一次 A 级必为 UP；非 UP 分支用权重使非 UP 代理人与 A 音擎各占一半，恰好还原 7.05% / 2.35% 基础细分！',
            '官方公示未给出软保底线性阈值；74 抽起 +6% 为拟合 1.6% 综合率的常见假设参数（纯 0.6% 无软保底的综合率约 1.44%），可在规则工作台关闭或修改。官方「定制调频」可自定义非 UP 的 S 代理人和 UP 的 A 代理人，可在工作台调整物品候选与权重体验。',
        ]
    else:
        s5_ids = [z_item(it['item_name'], 5, 'engine') for it in d.get('items_light_cone_star_5') or []]
        a4_ids = [z_item(it['item_name'], 4, 'agent') for it in d.get('items_avatar_star_4') or []]
        ae4_ids = [z_item(it['item_name'], 4, 'engine') for it in d.get('items_light_cone_star_4') or []]
        b3_ids = [z_item(it['item_name'], 3, 'engine') for it in d.get('items_light_cone_star_3') or []]
        all4 = list(dict.fromkeys(up4_ids + ae4_ids + a4_ids))
        all5 = list(dict.fromkeys(up5_ids + s5_ids))
        base_rates = {'5': 0.01, '4': 0.15, '3': 0.84}
        pity5 = {'rarity': 5, 'hardLimit': 80, 'softStartAt': 65, 'softStep': 0.055}
        ref = {'5': {'base': 0.01, 'consolidated': 0.02}, '4': {'base': 0.15, 'consolidated': 0.18}}
        carry = 'zzz-engine'
        chance5 = 0.75
        notes = [
            f'核对日期 2026-12-24：绝区零「{label_text}」官方公示：S级音擎基础 1.0%（综合 2.0%，本期 UP 综合 1.6%），80 抽 S 硬保底；75% 为本期限定 UP 音擎，非 UP 后下次 S 音擎必为 UP。所有「音擎频段」之间共享保底，与独家/常驻/邦布频段独立。',
            'A级信号基础 15.0%（A级音擎 13.125%、A级代理人 1.875%），综合 18.0%，10 抽 A 或 S；A 级物品 75% 为 UP 音擎组（好斗的阿炮、比格气缸均等），非 UP 后下一次 A 级物品必为 UP 组。通过非 UP 分支内音擎与代理人各半权重，精确还原 13.125% / 1.875% 基础细分。',
            '软保底 65 起 +5.5% 为拟合官方 2.0% 综合率的演示假设（非官方公示分段），可在工作台修改。',
        ]

    iw = balance_off_weights(all4, up4_ids, zzz_items)
    fr = [{'rarity': 5, 'upItemIds': up5_ids, 'chance': chance5, 'guaranteeEnabled': True, 'guaranteeScope': 'carryGroup'}]
    if up4_ids:
        fr.append({'rarity': 4, 'upItemIds': up4_ids, 'chance': chance5, 'guaranteeEnabled': True, 'guaranteeScope': 'carryGroup'})

    return {
        'id': pid, 'name': f"{d.get('title')}（UP {up5_names[0]}）", 'subtitle': f"{label_text} · S UP：{up5_names[0]}",
        'tagline': '同频段多池共享保底', 'accent': accent, 'rarityLabels': labels_for(base_rates, {'5': 'S级', '4': 'A级', '3': 'B级'}),
        'itemIds': all5 + all4 + b3_ids, 'itemWeights': iw,
        'baseRates': base_rates, 'pityRules': [pity5, {'rarity': 4, 'hardLimit': 10}], 'featuredRules': fr,
        'carryGroup': carry, 'cost': {'single': {'encryptedTape': 1}, 'ten': {'encryptedTape': 10}},
        'rewardRules': zzz_reward_rules(kind_up != 'agent'),
        'officialReferenceRates': ref,
        'pricingEquivalent': {'currencyId': 'polychrome', 'perUnit': 160},
        'notes': notes,
    }

zzz_pools = [
    zzz_event_pool(2001, 'zzz-char-1', '#c4f178', '独家频段'),
    zzz_event_pool(2003, 'zzz-char-2', '#6cdcff', '独家频段'),
    zzz_event_pool(3001, 'zzz-engine-1', '#f5b45e', '音擎频段'),
    zzz_event_pool(3003, 'zzz-engine-2', '#b28dff', '音擎频段'),
]

std_d = zzz_types[1001]
std_s_ag = list(dict.fromkeys(z_item(it['item_name'], 5, 'agent') for it in std_d['items_avatar_star_5']))
std_s_eng = list(dict.fromkeys(z_item(it['item_name'], 5, 'engine') for it in std_d['items_light_cone_star_5']))
std_a_ag = list(dict.fromkeys(z_item(it['item_name'], 4, 'agent') for it in std_d['items_avatar_star_4']))
std_a_eng = list(dict.fromkeys(z_item(it['item_name'], 4, 'engine') for it in std_d['items_light_cone_star_4']))
std_b_eng = list(dict.fromkeys(z_item(it['item_name'], 3, 'engine') for it in std_d['items_light_cone_star_3']))
iw_zstd = {}
for i in std_s_ag: iw_zstd[i] = round(1/len(std_s_ag), 6)
for i in std_s_eng: iw_zstd[i] = round(1/len(std_s_eng), 6)
for i in std_a_ag: iw_zstd[i] = round(1/len(std_a_ag), 6)
for i in std_a_eng: iw_zstd[i] = round(1/len(std_a_eng), 6)

zzz_pools.append({
    'id': 'zzz-standard', 'name': '热门卡司（常驻频段）', 'subtitle': '前 5 次十连 8 折 · 首个 S 必为代理人（≤50 抽）· 300 抽自选 S 代理人',
    'tagline': '新人折扣 + 新人保底 + 常驻自选里程碑全实现', 'accent': '#9aa8c7',
    'rarityLabels': labels_for({5: 0, 4: 0, 3: 0}, {'5': 'S级', '4': 'A级', '3': 'B级'}),
    'itemIds': std_s_ag + std_s_eng + std_a_ag + std_a_eng + std_b_eng, 'itemWeights': iw_zstd,
    'baseRates': {'5': 0.006, '4': 0.094, '3': 0.90},
    'pityRules': [{'rarity': 5, 'hardLimit': 90, 'softStartAt': 74, 'softStep': 0.06}, {'rarity': 4, 'hardLimit': 10}],
    'featuredRules': [],
    'plugins': [{'id': 'zzz-standard-newcomer', 'enabled': True, 'scope': 'banner', 'options': {'agentItemIds': std_s_ag, 'rarity': 5, 'hardAt': 50}}],
    'tenPullDiscount': {'currencyId': 'originalTape', 'count': 5, 'costPerTen': 8, 'scope': 'banner'},
    'milestones': [{'id': 'zzz-std-300', 'at': 300, 'scope': 'banner', 'label': '常驻累计 300 抽自选一名 S 级代理人（永久一次）', 'rewardRarity': 5, 'rewardCategory': 'character'}],
    'carryGroup': 'zzz-standard', 'cost': {'single': {'originalTape': 1}, 'ten': {'originalTape': 10}},
    'rewardRules': zzz_reward_rules(True),
    'officialReferenceRates': {'5': {'base': 0.006, 'consolidated': 0.016}, '4': {'base': 0.094, 'consolidated': 0.144}},
    'pricingEquivalent': {'currencyId': 'polychrome', 'perUnit': 160},
    'notes': [
        '官方常驻频段公示：第 1–5 次十连享 8 折（每次 8 个原装母带，单抽不折扣）；首个 S 级信号必为代理人、最多 50 次调频内必得（插件 zzz-standard-newcomer 实现：首次出 S 前只会从 6 名常驻 S 代理人中抽取，且第 50 抽强制触发）。',
        '获得首个 S 后按常规常驻保底执行（S 0.6% 基础，代理人 0.3% / 音擎 0.3%，A 9.4% 基础，保底与其他频段独立）；累计 300 次额外自选一名 S 级代理人（在里程碑卡片下拉选择领取，仅一次）。',
    ],
})

bb_d = zzz_types[5001]
bb_s = list(dict.fromkeys(z_item(it['item_name'], 5, 'bangboo') for it in bb_d['items_pet_star_5']))
bb_a = list(dict.fromkeys(z_item(it['item_name'], 4, 'bangboo') for it in bb_d['items_pet_star_4']))
bb_b = list(dict.fromkeys(z_item(it['item_name'], 3, 'engine') for it in bb_d['items_light_cone_star_3']))
# 保留 B 级音擎原本的 categoryLabel='音擎'，避免污染角色/音擎频段显示

zzz_pools.append({
    'id': 'zzz-bangboo', 'name': '卓越搭档（邦布频段 · 自选 UP）', 'subtitle': '指定 1 个 S 级邦布 · 出 S 必为指定目标 · 换目标不清保底',
    'tagline': '100% 指定 S 邦布 · 用邦布券调频', 'accent': '#ffd166',
    'rarityLabels': {'5': 'S级', '4': 'A级', '3': 'B级'},
    'itemIds': bb_s + bb_a + bb_b, 'itemWeights': {},
    'baseRates': {'5': 0.01, '4': 0.15, '3': 0.84},
    'pityRules': [{'rarity': 5, 'hardLimit': 80, 'softStartAt': 65, 'softStep': 0.055}, {'rarity': 4, 'hardLimit': 10}],
    'featuredRules': [{'rarity': 5, 'upItemIds': bb_s, 'chance': 1, 'guaranteeEnabled': False, 'selectable': True}],
    'carryGroup': 'zzz-bangboo', 'cost': {'single': {'bangbooTicket': 1}, 'ten': {'bangbooTicket': 10}},
    'rewardRules': [
        {'id': 'bb-s', 'rarity': 5, 'give': {'bangbooCoin': 50}, 'label': 'S级信号：邦布币×50'},
        {'id': 'bb-a', 'rarity': 4, 'give': {'bangbooCoin': 10}, 'label': 'A级信号：邦布币×10'},
        {'id': 'bb-b', 'rarity': 3, 'give': {'bangbooCoin': 2}, 'label': 'B级信号：邦布币×2'},
    ],
    'officialReferenceRates': {'5': {'base': 0.01, 'consolidated': 0.02}, '4': {'base': 0.15, 'consolidated': 0.18}},
    'pricingEquivalent': {'currencyId': 'bangbooTicket', 'perUnit': 1},
    'notes': [
        '官方邦布频段公示：S 基础 1.0%（综合 2.0%），至多 80 抽必出所指定的 S 级邦布；随时可更换目标且已调频次数与保底继承（本框架自选切换不清抽数保底，因此匹配）。A 级基础 15%（综合 18%），A 级均等；B 级基础 84%。',
        '邦布币规则：S/A/B 信号分别附赠 50/10/2 邦布币；重复邦布转化核心的细节以游戏内为准（软保底参数为拟合 2.0% 综合率的假设）。',
    ],
})

zzz_pack = {
    'id': 'game-zzz', 'title': '绝区零 · 官方规则卡包', 'shortTitle': '绝区零',
    'gameShortName': '绝区零', 'gameLabel': '绝区零 · 官方公示与当前调频',
    'kind': 'game', 'themeColor': '#c4f178',
    'description': '基于 2026-12-24 官方公示：两个并行独家频段（挽昼 / 知更鸟，共享保底）、两个并行音擎频段（75% 单 UP，共享保底）、含全部新人福利的常驻频段「热门卡司」和自选 UP 邦布频段「卓越搭档」。S/A/B 档位标签、A 级代理人/音擎官方基础细分与信号余波副产物均已建模。',
    'assumptionNote': '基础概率、官方细分（如 A 代理人 7.05%/A 音擎 2.35%）、硬保底与继承均来自官方公示；官方未公布软保底线性参数，包内提供了拟合官方 1.6% / 2.0% 综合率的显式软保底假设，可在工作台关闭。',
    'updatedAt': UPDATED,
    'sources': [
        {'title': '《绝区零》官方调频概率公示入口', 'url': 'https://webstatic.mihoyo.com/static/mihoyo-nap-official-gacha-probability-fe/index.html?lang=zh-cn', 'kind': 'official'},
        {'title': '绝区零官方 gacha_info 当期调频列表（nap）', 'url': 'https://operation-webstatic.mihoyo.com/gacha_info/nap/prod_gf_cn/gacha/list.json', 'kind': 'official'},
        {'title': '《绝区零》3.4 版本限时频段官方公告', 'url': 'https://mp.weixin.qq.com/s?__biz=MzkxMzMwMDE0OQ==&mid=2247502936&idx=3&sn=5e3cec24a4de1e55b05fd8bb2f1edbf4', 'kind': 'official'},
    ],
    'currencies': [
        {'id': 'polychrome', 'name': '菲林', 'symbol': '◆', 'color': '#6ee7f9'},
        {'id': 'encryptedTape', 'name': '加密母带', 'symbol': '▰', 'color': '#f6c86e'},
        {'id': 'originalTape', 'name': '原装母带', 'symbol': '▱', 'color': '#9cb4ff'},
        {'id': 'bangbooTicket', 'name': '邦布券', 'symbol': '●', 'color': '#c4f178'},
        {'id': 'echo', 'name': '信号余波', 'symbol': '✺', 'color': '#d8b4fe'},
        {'id': 'residue', 'name': '信号残响', 'symbol': '✧', 'color': '#b9c6dc'},
        {'id': 'bangbooCoin', 'name': '邦布币', 'symbol': '◉', 'color': '#ffd166'},
    ],
    'initialWallet': {'polychrome': 32000, 'encryptedTape': 30, 'originalTape': 60, 'bangbooTicket': 80, 'echo': 0, 'residue': 0, 'bangbooCoin': 0},
    'exchangeRules': [
        {'id': 'zzz-ex-1', 'from': 'polychrome', 'to': 'encryptedTape', 'fromAmount': 160, 'toAmount': 1, 'label': '160 菲林 → 1 加密母带'},
        {'id': 'zzz-ex-2', 'from': 'polychrome', 'to': 'originalTape', 'fromAmount': 160, 'toAmount': 1, 'label': '160 菲林 → 1 原装母带'},
    ],
    'pricing': {'currencyId': 'polychrome', 'perPull': 160},
    'items': list(zzz_items.values()),
    'pools': zzz_pools,
    'defaultPoolId': 'zzz-char-1',
}
json.dump(zzz_pack, open(f'{OUT}/zzz.json', 'w'), ensure_ascii=False, indent=1)
print('zzz.json written, pools', len(zzz_pools), 'items', len(zzz_pack['items']), flush=True)

# ==================================================================
# 4. WUTHERING WAVES
# ==================================================================
wcat = json.load(open('/tmp/wuwa_catalog_clean.json'))
wchars = wcat['chars']
wweps = wcat['weps']

ww_items = {}
def w_item(name):
    if name in wchars:
        info = wchars[name]
        iid = 'ww-c-' + hsh(name)
        if iid not in ww_items:
            ww_items[iid] = item(iid, name, info['rarity'], 'character', '角色', info['icon'])
        return iid
    if name in wweps:
        info = wweps[name]
        iid = 'ww-w-' + hsh(name)
        if iid not in ww_items:
            ww_items[iid] = item(iid, name, info['rarity'], 'weapon', '武器', info['icon'])
        return iid
    raise KeyError('WuWa item not found in Kurobbs catalog: ' + name)

WW_STD5_C = ['维里奈', '安可', '卡卡罗', '凌阳', '鉴心']
WW_STD4_C = ['秧秧', '炽霞', '白芷', '丹瑾', '散华', '桃祈', '莫特斐', '秋水', '渊武']
WW_EXTRA4_C = ['釉瑚', '灯灯', '卜灵']
WW_STD4_W = ['永夜长明', '不归孤军', '无眠烈火', '袍泽之固', '今州守望', '异响空灵', '行进序曲', '华彩乐段', '呼啸重音', '奇幻变奏', '东落', '西升', '飞逝', '骇行', '异度']
WW_STD3_W = ['暗夜长刃·玄明', '暗夜迅刀·黑闪', '暗夜佩枪·暗星', '暗夜臂铠·夜芒', '暗夜矩阵·暝光', '远行者长刃·辟路', '远行者迅刀·旅迹', '远行者佩枪·洞察', '远行者臂铠·破障', '远行者矩阵·探幽', '源能长刃·测壹', '源能迅刀·测贰', '源能佩枪·测叁', '源能臂铠·测肆', '源能音感仪·测五']
WW_STD5_W = ['浩境粼光', '千古洑流', '停驻之烟', '擎渊怒涛', '漪澜浮录']

for nm in wchars:
    iid = w_item(nm)
    if ww_items[iid]['rarity'] == 5 and nm not in WW_STD5_C:
        ww_items[iid]['limited'] = True
for nm in WW_STD5_W + WW_STD4_W + WW_STD3_W:
    w_item(nm)

def ww_rewards(kind, coral_key):
    r = [
        {'id': 'ww-r3', 'rarity': 3, 'give': {'waveCoral': 15}, 'label': '3星武器：残振珊瑚×15'},
        {'id': 'ww-w4', 'rarity': 4, 'category': 'weapon', 'give': {coral_key: 3}, 'label': '4星武器：珊瑚×3'},
        {'id': 'ww-c4-new', 'rarity': 4, 'category': 'character', 'ownedBeforeMax': 0, 'give': {coral_key: 3}, 'label': '首次获得4星角色：珊瑚×3'},
        {'id': 'ww-c4-dup', 'rarity': 4, 'category': 'character', 'ownedBeforeMin': 1, 'ownedBeforeMax': 6, 'give': {coral_key: 3}, 'label': '第2~7次4星角色：珊瑚×3（另附频段）'},
        {'id': 'ww-c4-max', 'rarity': 4, 'category': 'character', 'ownedBeforeMin': 7, 'give': {coral_key: 8}, 'label': '第8次起4星角色：珊瑚×8'},
        {'id': 'ww-w5', 'rarity': 5, 'category': 'weapon', 'give': {coral_key: 15}, 'label': '5星武器：珊瑚×15'},
    ]
    if kind != 'weapon-event':
        r += [
            {'id': 'ww-c5-new', 'rarity': 5, 'category': 'character', 'ownedBeforeMax': 0, 'give': {coral_key: 15}, 'label': '首次获得5星角色：珊瑚×15'},
            {'id': 'ww-c5-dup', 'rarity': 5, 'category': 'character', 'ownedBeforeMin': 1, 'ownedBeforeMax': 6, 'give': {coral_key: 15}, 'label': '第2~7次5星角色：珊瑚×15'},
            {'id': 'ww-c5-max', 'rarity': 5, 'category': 'character', 'ownedBeforeMin': 7, 'give': {coral_key: 40}, 'label': '第8次起5星角色：珊瑚×40'},
        ]
    if kind == 'char-event':
        coral_label = '幻梦珊瑚' if coral_key == 'dreamCoral' else '余波珊瑚'
        r.append({'id': 'ww-off5-bonus', 'rarity': 5, 'isUp': False, 'give': {coral_key: 30}, 'label': f'非UP 5星角色额外赠礼：{coral_label}×30'})
    return r

def ww_char_pool_config(pid, name, up5_name, up4_names, accent, subtitle, tagline, is_collab=False, preconfig=False):
    coral = 'dreamCoral' if is_collab else 'afterglowCoral'
    cur = 'dreamTide' if is_collab else 'radiantTide'
    carry = 'ww-collab-edge' if is_collab else 'ww-char-event'
    s5_ids = [w_item(up5_name)] + [w_item(n) for n in WW_STD5_C if n != up5_name]
    all4c_names = list(dict.fromkeys(up4_names + WW_STD4_C + [n for n in WW_EXTRA4_C if n in wchars]))
    c4_ids = [w_item(n) for n in all4c_names]
    w4_ids = [w_item(n) for n in WW_STD4_W]
    all4 = c4_ids + w4_ids
    i3 = [w_item(n) for n in WW_STD3_W]
    up4_ids = [w_item(n) for n in up4_names]
    iw = {}
    off_c = [i for i in c4_ids if i not in up4_ids]
    off_w = [i for i in w4_ids if i not in up4_ids]
    for i in off_c: iw[i] = round(1.0 / max(1, len(off_c)), 6)
    for i in off_w: iw[i] = round(1.0 / max(1, len(off_w)), 6)
    for u in up4_ids: iw[u] = 1

    if is_collab:
        notes = [
            f'4.0 版本当前开放的「{name}」角色联动唤取：5★ UP 为{up5_name}，4★ UP 为{"、".join(up4_names)}。官方公告：使用限时【捕梦波纹】唤取。',
            '官方明确：【角色联动唤取】只有在「相同联动主题」（如本次“边缘幻梦”主题下的露西池与丽贝卡池）之间才共享 5★ 保底计数，与常规【角色活动唤取】（安娜池）相互独立！本卡包使用独立 carryGroup 精确体现这一点。',
            '同主题联动池之间共享保底与大保底；获取 4/5 星给联动专属「幻梦珊瑚」而非余波珊瑚（副产物规则中幻梦珊瑚按对应档位数量折算，具体兑换比例以游戏内幻梦珊瑚商店为准）；联动主题还有累计唤取里程碑活动「圆梦调音」（官方资讯：累计最高档位 420 抽主要奖励为 30 捕梦波纹与回音频段，各档已领不重复，详见游戏内活动页）。',
            '联动池 5★/4★ 概率结构按角色活动唤取基础结构配置（0.8%/80、50% UP、6%/10），软保底与常规池一致为假设参数。',
        ]
    else:
        notes = [
            '核对日期 2026-12-24：官方 4.0 公告确认【角色活动唤取】共享 5★ 保底，使用【浮金波纹】。5★ 基础 0.8%、综合 1.8%、至多 80 抽；50% UP，歪后下次 5★ 必为 UP。4★ 基础 6.0%（综合 12.0%）、10 抽 4★+，50% 为任一 UP 角色（均分）且歪后下次 4★ 必 UP。',
            '软保底参数 69 抽起 +5% 为反推拟合官方 1.8% 综合率的假设（无软保底纯 0.8%/80 综合率约 1.60%），官方未公开软保底线性分段，可在工作台调整或关闭。',
            '副产物余波珊瑚按官方公示精确配置（3★ 残振×15、4★ 武器+3、4★ 角色首次/2–7次 +3、第8次起 +8、5★ 角色首次/2–7次 +15、第8次起 +40、非 UP 5★ 额外 +30 余波珊瑚）。回音频段未单独建货币。',
        ]
    if preconfig:
        notes.insert(0, '【下半卡池预配置说明】UP 5★ 角色露希尔（[沙与泪的晨曲]）已由官方 4.0 版本公告确认在下半开放（2027-01-14 起）；截稿时 4.0 下半 4★ UP 名单尚未官宣，下方 4★ UP 暂用 3 名四星占位（可在规则工作台一键修改），故本池不参与当期保底实测结论。')

    return {
        'id': pid, 'name': name, 'subtitle': subtitle, 'tagline': tagline, 'accent': accent,
        'rarityLabels': {'5': '5★', '4': '4★', '3': '3★'},
        'itemIds': s5_ids + all4 + i3, 'itemWeights': iw,
        'baseRates': {'5': 0.008, '4': 0.06, '3': 0.932},
        'pityRules': [{'rarity': 5, 'hardLimit': 80, 'softStartAt': 69, 'softStep': 0.05}, {'rarity': 4, 'hardLimit': 10}],
        'featuredRules': [
            {'rarity': 5, 'upItemIds': [w_item(up5_name)], 'chance': 0.5, 'guaranteeEnabled': True, 'guaranteeScope': 'carryGroup'},
            {'rarity': 4, 'upItemIds': up4_ids, 'chance': 0.5, 'guaranteeEnabled': True, 'guaranteeScope': 'carryGroup'},
        ],
        'carryGroup': carry, 'cost': {'single': {cur: 1}, 'ten': {cur: 10}},
        'rewardRules': ww_rewards('char-event', coral),
        'officialReferenceRates': {'5': {'base': 0.008, 'consolidated': 0.018}, '4': {'base': 0.06, 'consolidated': 0.12}},
        'pricingEquivalent': {'currencyId': 'astrite', 'perUnit': 160},
        'notes': notes,
    }

ww_pools = [
    ww_char_pool_config('ww-char-anna', '沉溺猩红夜色（角色活动唤取 · UP 安娜）', '安娜', ['炽霞', '莫特斐', '灯灯'], '#ff7b6b', '5★ UP：安娜 · 4★ UP：炽霞 / 莫特斐 / 灯灯', '当期开放至 2027-01-14 · 共享角色活动保底'),
    ww_char_pool_config('ww-lucy-collab', '梦 行于月畔（角色联动唤取 · UP 露西）', '露西', ['炽霞', '莫特斐', '灯灯'], '#a78bfa', '5★ UP：露西 · 「边缘幻梦」联动主题', '同主题联动共享 · 独立捕梦波纹与幻梦珊瑚', is_collab=True),
    ww_char_pool_config('ww-rebecca-collab', '怒 烬中重燃（角色联动唤取 · UP 丽贝卡）', '丽贝卡', ['炽霞', '莫特斐', '灯灯'], '#f472b6', '5★ UP：丽贝卡 · 「边缘幻梦」联动主题', '与露西联动池共享保底，独立于常规角色池', is_collab=True),
    ww_char_pool_config('ww-char-lucielle', '沙与泪的晨曲（下半预配置 · 露希尔）', '露希尔', ['秧秧', '白芷', '散华'], '#7dd3fc', '5★ UP：露希尔（4.0 下半 1月14日 开放预配置）', '下半预配置：4★ UP 待官方公告（可在工作台改）', preconfig=True),
]

def ww_weapon_event_pool(pid, name, up_w, up4_w_names, accent, tagline):
    up_id = w_item(up_w)
    s5_all = list(dict.fromkeys([up_id] + [w_item(n) for n in WW_STD5_W]))
    up4_ids = [w_item(n) for n in up4_w_names]
    c4_ids = [w_item(n) for n in WW_STD4_C]
    w4_all = list(dict.fromkeys(up4_ids + [w_item(n) for n in WW_STD4_W]))
    all4 = w4_all + c4_ids
    i3 = [w_item(n) for n in WW_STD3_W]
    iw = {}
    off_c = [i for i in c4_ids if i not in up4_ids]
    off_w = [i for i in w4_all if i not in up4_ids]
    for i in off_c: iw[i] = round(1.0 / len(off_c), 6)
    for i in off_w: iw[i] = round(1.0 / len(off_w), 6)
    for u in up4_ids: iw[u] = 1
    return {
        'id': pid, 'name': name, 'subtitle': f'5★ 专武 100% UP：{up_w} · 4★ UP：{" / ".join(up4_w_names)}', 'tagline': tagline,
        'accent': accent, 'rarityLabels': {'5': '5★', '4': '4★', '3': '3★'},
        'itemIds': s5_all + all4 + i3, 'itemWeights': iw,
        'baseRates': {'5': 0.008, '4': 0.06, '3': 0.932},
        'pityRules': [{'rarity': 5, 'hardLimit': 80, 'softStartAt': 69, 'softStep': 0.05}, {'rarity': 4, 'hardLimit': 10}],
        'featuredRules': [
            {'rarity': 5, 'upItemIds': [up_id], 'chance': 1, 'guaranteeEnabled': False},
            {'rarity': 4, 'upItemIds': up4_ids, 'chance': 0.5, 'guaranteeEnabled': True, 'guaranteeScope': 'carryGroup'},
        ],
        'carryGroup': 'ww-weapon-event', 'cost': {'single': {'forgingTide': 1}, 'ten': {'forgingTide': 10}},
        'rewardRules': ww_rewards('weapon-event', 'afterglowCoral'),
        'officialReferenceRates': {'5': {'base': 0.008, 'consolidated': 0.018}, '4': {'base': 0.06, 'consolidated': 0.12}},
        'pricingEquivalent': {'currencyId': 'astrite', 'perUnit': 160},
        'notes': [
            f'官方武器活动唤取【浮声沉兵】公示规则：使用【铸潮波纹】，5★ 武器基础 0.8%（综合 1.8%）、至多 80 抽，且「当唤取获得 5 星武器时，必定为 UP 武器」（100% UP，没有大小保底歪常驻）。所有归属于武器活动唤取的活动共享 5★ 保底计数。',
            '4★ 内容基础 6.0%（综合 12.0%），10 抽 4★+；4★ 中 50% 为任一 UP 武器（本池为异响空灵、不归孤军、今州守望均分），非 UP 后下一次 4★ 内容必为 UP 武器。',
            '软保底 69 起 +5% 为拟合官方 1.8% 综合率的演示假设，可在工作台调整。',
        ],
    }

ww_pools.append(ww_weapon_event_pool('ww-weapon-yan', '浮声沉兵·魇欲（武器活动唤取 · 100% UP）', '魇欲', ['异响空灵', '不归孤军', '今州守望'], '#fb923c', '当期开放 · 80 硬保底且 5★ 必为 UP 武器'))

sc5 = [w_item(n) for n in WW_STD5_C]
sc4c = [w_item(n) for n in WW_STD4_C]
sc4w = [w_item(n) for n in WW_STD4_W]
sw3 = [w_item(n) for n in WW_STD3_W]
iw_wsc = {}
for i in sc4c: iw_wsc[i] = round(1/len(sc4c), 6)
for i in sc4w: iw_wsc[i] = round(1/len(sc4w), 6)
ww_pools.append({
    'id': 'ww-std-char', 'name': '海上共潮生（角色常驻唤取）', 'subtitle': '5 名常驻 5★ 角色 · 独立常驻计数 · 用唤声涡纹', 'tagline': '独立常驻池 · 5★ 基础 0.8%',
    'accent': '#9aa8c7', 'rarityLabels': {'5': '5★', '4': '4★', '3': '3★'},
    'itemIds': sc5 + sc4c + sc4w + sw3, 'itemWeights': iw_wsc,
    'baseRates': {'5': 0.008, '4': 0.06, '3': 0.932},
    'pityRules': [{'rarity': 5, 'hardLimit': 80, 'softStartAt': 69, 'softStep': 0.05}, {'rarity': 4, 'hardLimit': 10}],
    'featuredRules': [],
    'carryGroup': 'ww-std-char', 'cost': {'single': {'lustrousTide': 1}, 'ten': {'lustrousTide': 10}},
    'rewardRules': ww_rewards('char-standard', 'afterglowCoral'),
    'officialReferenceRates': {'5': {'base': 0.008, 'consolidated': 0.018}, '4': {'base': 0.06, 'consolidated': 0.12}},
    'pricingEquivalent': {'currencyId': 'astrite', 'perUnit': 160},
    'notes': ['官方常驻角色唤取公示：5 星基础 0.8%（综合 1.8%），至多 80 抽，5★ 全部为常驻 5★ 角色（维里奈、安可、卡卡罗、凌阳、鉴心）。使用唤声涡纹，保底独立累计。', '4★ 物品按官方 4954 公示图收录（9 名常驻 4★ 角色与 15 把 4★ 武器）。'],
})

sw5 = [w_item(n) for n in WW_STD5_W]
ww_pools.append({
    'id': 'ww-std-weapon', 'name': '武器常驻唤取（自选 5★ 冬烟武器）', 'subtitle': '指定一把常驻 5★ 武器 · 出 5★ 必为所选武器', 'tagline': '100% 自选常驻专武 · 独立保底',
    'accent': '#7dd3fc', 'rarityLabels': {'5': '5★', '4': '4★', '3': '3★'},
    'itemIds': sw5 + sc4c + sc4w + sw3, 'itemWeights': iw_wsc,
    'baseRates': {'5': 0.008, '4': 0.06, '3': 0.932},
    'pityRules': [{'rarity': 5, 'hardLimit': 80, 'softStartAt': 69, 'softStep': 0.05}, {'rarity': 4, 'hardLimit': 10}],
    'featuredRules': [{'rarity': 5, 'upItemIds': sw5, 'chance': 1, 'guaranteeEnabled': False, 'selectable': True}],
    'carryGroup': 'ww-std-weapon', 'cost': {'single': {'lustrousTide': 1}, 'ten': {'lustrousTide': 10}},
    'rewardRules': ww_rewards('weapon-standard', 'afterglowCoral'),
    'officialReferenceRates': {'5': {'base': 0.008, 'consolidated': 0.018}, '4': {'base': 0.06, 'consolidated': 0.12}},
    'pricingEquivalent': {'currencyId': 'astrite', 'perUnit': 160},
    'notes': ['官方武器常驻唤取公示：可在本活动中自行选择 1 个 5★ 武器，当唤取获得 5★ 武器时必定为所选定的 5★ 武器（通过上方自选下拉框切换目标，切换不重置已抽保底次数）。5★ 0.8%、80 抽硬保底。'],
})

ww_pools.append({
    'id': 'ww-newbie', 'name': '万象新声（新手唤取 · 出 5★ 即关池）', 'subtitle': '最多 50 抽 · 一旦获得 5★ 角色活动关闭 · 50 抽硬保底',
    'tagline': '50 抽上限且出 5★ 关池（与星铁新手池规则不同）', 'accent': '#8cf0b5', 'rarityLabels': {'5': '5★', '4': '4★', '3': '3★'},
    'itemIds': sc5 + sc4c + sc4w + sw3, 'itemWeights': iw_wsc,
    'baseRates': {'5': 0.008, '4': 0.06, '3': 0.932},
    'pityRules': [{'rarity': 5, 'hardLimit': 50}, {'rarity': 4, 'hardLimit': 10}],
    'featuredRules': [],
    'lifecycle': {'maxPulls': 50, 'closeOnRarity': 5, 'allowedBatchSizes': [1, 10], 'finishCurrentBatchOnClose': True},
    'carryGroup': 'ww-newbie', 'cost': {'single': {'lustrousTide': 1}, 'ten': {'lustrousTide': 10}},
    'rewardRules': ww_rewards('char-standard', 'afterglowCoral'),
    'officialReferenceRates': {'5': {'base': 0.008, 'consolidated': 0.024}, '4': {'base': 0.06, 'consolidated': 0.118}},
    'pricingEquivalent': {'currencyId': 'astrite', 'perUnit': 160},
    'notes': [
        '官方公示：最多唤取 50 次，在获得 5★ 角色前持续开放，一旦获得 5★ 角色活动关闭（本框架默认完成已支付的当前十连，下一操作前关池）。独立计数不与其他池合并。',
        '5★ 基础 0.8%、官方综合 2.4%——纯 0.8% 基础率 + 50 抽硬保底的解析综合率约为 2.42%，恰好匹配官方 2.4% 综合值，因此本池不叠加额外软保底假设！官方另有新手自选唤取池（自选 1 名常驻 5★，80 抽上限且获得所选 5★ 后关闭），可在工作台复制本池并开启 selectable 后体验。',
    ],
})

ww_pack = {
    'id': 'game-wuwa', 'title': '鸣潮 · 官方规则卡包', 'shortTitle': '鸣潮',
    'gameShortName': '鸣潮', 'gameLabel': '鸣潮 · 4.0 当期与官方公示卡池',
    'kind': 'game', 'themeColor': '#67e3ad',
    'description': '核对 2026-12-24 鸣潮 4.0 当期与官方概率公示：当期角色活动唤取「沉溺猩红夜色」（UP 安娜）与「边缘幻梦」主题角色联动唤取（UP 露西 / 丽贝卡，同主题共享但独立于常规活动）、下半露希尔预配置池、100% UP 武器活动唤取、常驻角色/自选常驻武器池与出金即关池的新手池。物品头像取自库街区官方图鉴。',
    'assumptionNote': '概率、保底阈值、共享/继承关系、武器池 100% UP、珊瑚分档赠礼均核对自官方公示与 4.0 公告；常规池软保底（69 起 +5%）为拟合官方 1.8% 综合率的假设值，已明确标注且可关闭。下半池露希尔 4★ UP 待官宣已标注预配置。',
    'updatedAt': UPDATED,
    'sources': [
        {'title': '鸣潮官方：角色唤取活动（各版本通用）概率公示', 'url': 'https://mc.kurogames.com/main/news/detail/4954', 'kind': 'official'},
        {'title': '鸣潮 4.0 版本内容说明（官方）', 'url': 'https://mc.kurogames.com/main/news/detail/6045', 'kind': 'official'},
        {'title': '[沉溺猩红夜色]角色活动唤取 / 「魇欲」武器活动唤取公告转载', 'url': 'https://news.17173.com/content/12232026/114734683.shtml', 'kind': 'official'},
        {'title': '库街区官方鸣潮图鉴（角色与武器名称、星级、头像）', 'url': 'https://wiki.kurobbs.com/mc/home', 'kind': 'official'},
    ],
    'currencies': [
        {'id': 'astrite', 'name': '星声', 'symbol': '◆', 'color': '#6ee7f9'},
        {'id': 'radiantTide', 'name': '浮金波纹', 'symbol': '✦', 'color': '#f6c86e'},
        {'id': 'forgingTide', 'name': '铸潮波纹', 'symbol': '⚔', 'color': '#fb923c'},
        {'id': 'lustrousTide', 'name': '唤声涡纹', 'symbol': '✧', 'color': '#9cb4ff'},
        {'id': 'dreamTide', 'name': '捕梦波纹（联动券）', 'symbol': '❖', 'color': '#c084fc'},
        {'id': 'afterglowCoral', 'name': '余波珊瑚', 'symbol': '✺', 'color': '#67e3ad'},
        {'id': 'waveCoral', 'name': '残振珊瑚', 'symbol': '▪', 'color': '#94a3b8'},
        {'id': 'dreamCoral', 'name': '幻梦珊瑚', 'symbol': '✧', 'color': '#e879f9'},
    ],
    'initialWallet': {'astrite': 32000, 'radiantTide': 30, 'forgingTide': 20, 'lustrousTide': 60, 'dreamTide': 30, 'afterglowCoral': 0, 'waveCoral': 0, 'dreamCoral': 0},
    'exchangeRules': [
        {'id': 'ww-ex-1', 'from': 'astrite', 'to': 'radiantTide', 'fromAmount': 160, 'toAmount': 1, 'label': '160 星声 → 1 浮金波纹'},
        {'id': 'ww-ex-2', 'from': 'astrite', 'to': 'forgingTide', 'fromAmount': 160, 'toAmount': 1, 'label': '160 星声 → 1 铸潮波纹'},
        {'id': 'ww-ex-3', 'from': 'astrite', 'to': 'lustrousTide', 'fromAmount': 160, 'toAmount': 1, 'label': '160 星声 → 1 唤声涡纹'},
        {'id': 'ww-ex-4', 'from': 'astrite', 'to': 'dreamTide', 'fromAmount': 160, 'toAmount': 1, 'label': '160 星声 → 1 捕梦波纹（按等额星声折算）'},
    ],
    'pricing': {'currencyId': 'astrite', 'perPull': 160},
    'items': list(ww_items.values()),
    'pools': ww_pools,
    'defaultPoolId': 'ww-char-anna',
}
json.dump(ww_pack, open(f'{OUT}/wuwa.json', 'w'), ensure_ascii=False, indent=1)
print('wuwa.json written, pools', len(ww_pools), 'items', len(ww_pack['items']), flush=True)

# ==================================================================
# 5. ARKNIGHTS
# ==================================================================
chars = json.load(open('/tmp/ak_char_table.json'))
gacha = json.load(open('/tmp/ak_gacha_table.json'))
gpools = gacha['gachaPoolClient']

profs = {'PIONEER', 'WARRIOR', 'TANK', 'SNIPER', 'CASTER', 'MEDIC', 'SUPPORT', 'SPECIAL'}
name_to_cid = {}
for cid, c in chars.items():
    if cid.startswith('char_') and c.get('name') and str(c.get('rarity', '')).startswith('TIER_'):
        r = int(str(c['rarity']).split('_')[1])
        if r >= 3 and c.get('profession') in profs and not c.get('isNotObtainable'):
            name_to_cid[c['name']] = cid

def cid_by_name(nm):
    cid = name_to_cid.get(nm)
    if not cid: raise KeyError('AK operator name not found: ' + nm)
    return cid

limited6_ids_global = set()
for p in gpools:
    lp = p.get('limitParam') or {}
    if lp.get('limitedCharId'): limited6_ids_global.add(lp['limitedCharId'])

extra_lim_names = ['塔露拉', '凛御银灰', '新约能天使', '荒芜拉普兰德', '维什戴尔', '塑心', '缪尔赛思', '缄默德克萨斯', '归溟幽灵鲨', '耀骑士临光', '浊心斯卡蒂', '迷迭香', 'W',
                   '年', '夕', '令', '重岳', '黍', '余', '望', '假日威龙陈', '百炼嘉维尔', '纯烬艾雅法拉', '佩佩', '斩业星熊', '予愿安洁莉娜',
                   '麒麟R夜刀', '灰烬', '艾拉', '玛露西尔']
for nm in extra_lim_names:
    try: limited6_ids_global.add(cid_by_name(nm))
    except KeyError: print('limited name not found (skip)', nm)

mid6_cids = set()
for p in gpools:
    if p['gachaRuleType'] == 'CLASSIC_ATTAIN':
        lst = (p.get('dynMeta') or {}).get('attainRare6CharList') or []
        if len(lst) > len(mid6_cids): mid6_cids = set(lst)

all_recruit_r = {6: [], 5: [], 4: [], 3: []}
for cid, c in chars.items():
    if not cid.startswith('char_'): continue
    if c.get('isNotObtainable') or c.get('profession') not in profs: continue
    if '招募寻访' not in str(c.get('itemObtainApproach') or ''): continue
    rt = str(c.get('rarity', ''))
    if not rt.startswith('TIER_'): continue
    r = int(rt.split('_')[1])
    if r in all_recruit_r and cid not in all_recruit_r[r]: all_recruit_r[r].append(cid)

std6_cids = [cid for cid in all_recruit_r[6] if cid not in limited6_ids_global and cid not in mid6_cids]
for nm in ['娜斯提', '阿斯卡纶', '维娜·维多利亚', '冻河']:
    cid = cid_by_name(nm)
    if cid not in std6_cids: std6_cids.append(cid)
std5_cids = list(all_recruit_r[5])
std4_cids = list(all_recruit_r[4])
std3_cids = list(all_recruit_r[3])
print('AK ranges -> std6:', len(std6_cids), 'std5:', len(std5_cids), 'std4:', len(std4_cids), 'std3:', len(std3_cids), 'mid6:', len(mid6_cids))

ak_items_map = {}
def register_ak_cid(cid, limited=False):
    c = chars[cid]
    r = int(str(c['rarity']).split('_')[1])
    iid = 'ak-' + cid
    ak_items_map[iid] = {
        'id': iid, 'name': c['name'], 'rarity': r, 'category': 'character', 'categoryLabel': f'{r}★',
        'imageUrl': f'https://web.hycdn.cn/arknights/game/assets/char/portrait/{cid}.png',
        'limited': bool(limited), 'weight': 1,
    }
    return iid

def c_id_to_ak_id(cid):
    register_ak_cid(cid, limited=cid in limited6_ids_global)
    return 'ak-' + cid

for arr in [std6_cids, std5_cids, std4_cids, std3_cids, list(mid6_cids), list(limited6_ids_global)]:
    for cid in arr:
        if cid in chars: c_id_to_ak_id(cid)

def up_id(nm): return c_id_to_ak_id(cid_by_name(nm))

def ak_pity_standard(carry):
    return [{'rarity': 6, 'hardLimit': 100, 'softStartAt': 51, 'softStep': 0.02, 'carryGroup': carry}]

ak_pools = []
nasti_id = up_id('娜斯提')
x5_ids = [up_id('响石'), up_id('嘉辛塔')]
s6_all = list(dict.fromkeys([nasti_id] + [c_id_to_ak_id(c) for c in std6_cids]))
s5_all = list(dict.fromkeys(x5_ids + [c_id_to_ak_id(c) for c in std5_cids]))
ak_pools.append({
    'id': 'ak-std-single', 'name': '现实之上六百米（标准寻访复刻 · 娜斯提 UP）',
    'subtitle': '6★ 娜斯提占 6★ 50% · 5★ 响石/嘉辛塔占 5★ 50% · 150 定向选调',
    'tagline': '当前开放（12/16–12/30）· 标准保底共享 + 150 定向选调', 'accent': '#67e3ad',
    'rarityLabels': labels_for({6: 0, 5: 0, 4: 0, 3: 0}),
    'itemIds': s6_all + s5_all + [c_id_to_ak_id(c) for c in std4_cids] + [c_id_to_ak_id(c) for c in std3_cids],
    'baseRates': {'6': 0.02, '5': 0.08, '4': 0.5, '3': 0.4},
    'pityRules': ak_pity_standard('ak-standard'),
    'featuredRules': [
        {'rarity': 6, 'upItemIds': [nasti_id], 'chance': 0.5, 'guaranteeEnabled': False},
        {'rarity': 5, 'upItemIds': x5_ids, 'chance': 0.5, 'guaranteeEnabled': False},
    ],
    'firstTenFloor': {'rarity': 5, 'withinPulls': 10},
    'plugins': [{'id': 'ak-selector-pity', 'enabled': True, 'scope': 'banner', 'options': {'mode': 'consecutive', 'atCount': 150, 'rarity': 6}}],
    'carryGroup': 'ak-standard', 'cost': {'single': {'permit': 1}, 'ten': {'permit': 10}},
    'officialReferenceRates': {'6': {'base': 0.02}, '5': {'base': 0.08}},
    'pricingEquivalent': {'currencyId': 'orundum', 'perUnit': 600},
    'notes': [
        '官方 2026-12-11 公告（ak.hypergryph.com/news/4912）确认：本池为【标准寻访】，UP 6★ 娜斯提占 6★ 出率 50%，5★ 响石 / 嘉辛塔占 5★ 出率 50%；卡池范围与最新常驻标准寻访一致。',
        '官方定向选调规则：如果连续 150 次没有获得该限时寻访 UP 的 6★，则下一次招募到的 6★ 必定为该 UP（是“下一次 6★ 改判归属”，不是第 151 抽强制变 6★！）；该计数在当期池结束清零、不继承到其他标准池，仅生效一次。6★ 基础概率仍由全体标准寻访共享的软保底控制（连续 50 次未出后，第 51 抽起每次 +2%）。',
        '重要方舟差异：方舟没有米系“歪后必中”大保底；5★ 也没有每 10 抽滚动保底，只有“每个新池前 10 次寻访内必定获得一名 5★ 或以上干员，每池限一次”（引擎 firstTenFloor 实现）。',
    ],
})

up6_double = [up_id('阿斯卡纶'), up_id('维娜·维多利亚')]
up5_double = [up_id('晓歌'), up_id('火哨'), up_id('子月')]
s6_d = list(dict.fromkeys(up6_double + [c_id_to_ak_id(c) for c in std6_cids]))
s5_d = list(dict.fromkeys(up5_double + [c_id_to_ak_id(c) for c in std5_cids]))
ak_pools.append({
    'id': 'ak-std-double', 'name': '常驻标准轮换（阿斯卡纶 / 维娜·维多利亚）',
    'subtitle': '6★ 两人合占 6★ 出率 50%（各 25%） · 5★ 三人合占 50%', 'tagline': '当前轮换（12/17–12/31）· 共享标准 6★ 保底',
    'accent': '#9eb6ff', 'rarityLabels': labels_for({6: 0, 5: 0, 4: 0, 3: 0}),
    'itemIds': s6_d + s5_d + [c_id_to_ak_id(c) for c in std4_cids] + [c_id_to_ak_id(c) for c in std3_cids],
    'baseRates': {'6': 0.02, '5': 0.08, '4': 0.5, '3': 0.4},
    'pityRules': ak_pity_standard('ak-standard'),
    'featuredRules': [
        {'rarity': 6, 'upItemIds': up6_double, 'chance': 0.5, 'guaranteeEnabled': False},
        {'rarity': 5, 'upItemIds': up5_double, 'chance': 0.5, 'guaranteeEnabled': False},
    ],
    'firstTenFloor': {'rarity': 5, 'withinPulls': 10},
    'carryGroup': 'ak-standard', 'cost': {'single': {'permit': 1}, 'ten': {'permit': 10}},
    'officialReferenceRates': {'6': {'base': 0.02}, '5': {'base': 0.08}},
    'pricingEquivalent': {'currencyId': 'orundum', 'perUnit': 600},
    'notes': ['当期常驻标准轮换官方发布（2026-12-17 至 12-31）：6★ 阿斯卡纶 / 维娜·维多利亚 合占 6★ 出率 50%，5★ 晓歌 / 火哨 / 子月 合占 5★ 出率 50%。', '与上方「现实之上六百米」同属标准寻访，carryGroup=ak-standard 完全共享 6★ 垫刀与软保底。非米系大小保底池，无歪后必中。'],
})

tl_id = up_id('塔露拉'); oj_id = up_id('奥尔佳')
w5_past = [up_id('凛御银灰'), up_id('新约能天使'), up_id('荒芜拉普兰德')]
six300 = ['塔露拉', '冻河', '凛御银灰', '新约能天使', '荒芜拉普兰德', '维什戴尔', '塑心', '缪尔赛思']
six200 = ['缄默德克萨斯', '归溟幽灵鲨', '耀骑士临光', '浊心斯卡蒂', '迷迭香', 'W']
target_ids_300 = [up_id(n) for n in six300]
target_ids_200 = [up_id(n) for n in six200]
target_ids_all = list(dict.fromkeys(target_ids_300 + target_ids_200 + [oj_id]))
t_costs = {iid: 300 for iid in target_ids_300}
t_costs.update({iid: 200 for iid in target_ids_200})
t_costs[oj_id] = 75

lim6_list = list(dict.fromkeys([tl_id, up_id('冻河')] + w5_past + [c_id_to_ak_id(c) for c in std6_cids]))
lim5_list = list(dict.fromkeys([oj_id] + [c_id_to_ak_id(c) for c in std5_cids]))
iw_lim = {wid: 5 for wid in w5_past}
for iid in lim6_list: iw_lim.setdefault(iid, 1)

ak_pools.append({
    'id': 'ak-limited-4916', 'name': '将雪投火（限定寻访·庆典 · 塔露拉）',
    'subtitle': '6★ 塔露拉(限定)/冻河 合占 70% · 无大小保底 · 往期限定 5 倍权值 · 300 井', 'tagline': '官方庆典限定完整结构（不跨期继承保底）',
    'accent': '#ff8a68', 'rarityLabels': labels_for({6: 0, 5: 0, 4: 0, 3: 0}),
    'itemIds': lim6_list + lim5_list + [c_id_to_ak_id(c) for c in std4_cids] + [c_id_to_ak_id(c) for c in std3_cids],
    'itemWeights': iw_lim,
    'baseRates': {'6': 0.02, '5': 0.08, '4': 0.5, '3': 0.4},
    'pityRules': [{'rarity': 6, 'hardLimit': 100, 'softStartAt': 51, 'softStep': 0.02}],
    'featuredRules': [
        {'rarity': 6, 'upItemIds': [tl_id, up_id('冻河')], 'chance': 0.7, 'guaranteeEnabled': False},
        {'rarity': 5, 'upItemIds': [oj_id], 'chance': 0.5, 'guaranteeEnabled': False},
    ],
    'firstTenFloor': {'rarity': 5, 'withinPulls': 10},
    'spark': {
        'cost': 300, 'targetCosts': t_costs, 'pointsPerPull': 1, 'currencyId': 'contract',
        'targetItemIds': target_ids_all, 'scope': 'banner',
        'expiryConversion': {'currencyId': 'model', 'ratio': 6},
    },
    'milestones': [
        {'id': 'ak-4916-300-extra', 'at': 300, 'scope': 'banner', 'label': '累计 300 次额外赠送限定干员「塔露拉」（仅限一次，不产契约、不影响 6★ 概率）', 'rewardItemId': tl_id},
    ],
    'cost': {'single': {'permit': 1}, 'ten': {'permit': 10}},
    'officialReferenceRates': {'6': {'base': 0.02}, '5': {'base': 0.08}},
    'pricingEquivalent': {'currencyId': 'orundum', 'perUnit': 600},
    'notes': [
        '数据取自官方庆典限定公告《【限定寻访·庆典】【将雪投火】限时寻访即将开启》（ak.hypergryph.com/news/4916.html，活动期 2026-11-01～11-15，作为最近一期官方庆典限定完整规则模板收录）：6★ 塔露拉[限定]\\冻河占 6★ 出率 70%（两人均分各 35%）；5★ 奥尔佳占 5★ 50%。限定寻访没有“歪后必中”大保底！',
        '往期限定 5 倍权值：三名往期限定在 6★ 剩余 30% 中以 5 倍权值出现（itemWeights=5，其余非 UP 常驻 6★ 权重=1，与官方“5 倍权值”公式一致）。',
        '限定寻访之间 6★ 未出计数不继承、当期结束清零（本池未设置共享 carryGroup，6★ 计数独立）。每寻访 1 次得 1 张契约（直接进钱包，井票余额=契约余额）；300 抽额外赠送 1 次塔露拉（不产契约、不影响概率，需点击里程碑领取）。',
        '交换所严格按公告价格：300 档（塔露拉/冻河/凛御银灰/新约能天使/荒芜拉普兰德/维什戴尔/塑心/缪尔赛思）、200 档（缄默德克萨斯/归溟幽灵鲨/耀骑士临光/浊心斯卡蒂/迷迭香/W）、75 档（奥尔佳）；剩余契约 1:6 转为寻访参数模型（点交换所「结算井票」模拟过期结算）。',
    ],
})

c_double = next(p for p in gpools if p['gachaPoolId'] == 'CLASSIC_DOUBLE_80_0_1')
cdm = c_double['dynMeta']
mid6_main = cdm['main6RarityCharId']
mid6_sub = cdm['sub6RarityCharId']
mid5_cids = list(cdm['rare5CharList'])
for cid in mid5_cids: register_ak_cid(cid)
m6_list = list(dict.fromkeys(c_id_to_ak_id(x) for x in [mid6_main, mid6_sub] + list(mid6_cids) if x in chars))
m5_list = list(dict.fromkeys([c_id_to_ak_id(x) for x in mid5_cids] + [c_id_to_ak_id(c) for c in std5_cids]))
print('AK mid5 UP names:', [chars[c]['name'] for c in mid5_cids])

ak_pools.append({
    'id': 'ak-classic', 'name': '中坚寻访（中坚双 UP · 独立保底族）',
    'subtitle': f"6★ {chars[mid6_main]['name']} / {chars[mid6_sub]['name']} · 5★ {'/'.join(chars[c]['name'] for c in mid5_cids)}",
    'tagline': 'carryGroup=ak-classic · 与标准/限定均不互通', 'accent': '#c084fc',
    'rarityLabels': labels_for({6: 0, 5: 0, 4: 0, 3: 0}),
    'itemIds': m6_list + m5_list + [c_id_to_ak_id(c) for c in std4_cids] + [c_id_to_ak_id(c) for c in std3_cids],
    'baseRates': {'6': 0.02, '5': 0.08, '4': 0.5, '3': 0.4},
    'pityRules': [{'rarity': 6, 'hardLimit': 100, 'softStartAt': 51, 'softStep': 0.02, 'carryGroup': 'ak-classic'}],
    'featuredRules': [
        {'rarity': 6, 'upItemIds': [c_id_to_ak_id(mid6_main), c_id_to_ak_id(mid6_sub)], 'chance': 0.5, 'guaranteeEnabled': False},
        {'rarity': 5, 'upItemIds': [c_id_to_ak_id(x) for x in mid5_cids], 'chance': 0.5, 'guaranteeEnabled': False},
    ],
    'firstTenFloor': {'rarity': 5, 'withinPulls': 10},
    'carryGroup': 'ak-classic', 'cost': {'single': {'classicPermit': 1}, 'ten': {'classicPermit': 10}},
    'officialReferenceRates': {'6': {'base': 0.02}, '5': {'base': 0.08}},
    'pricingEquivalent': {'currencyId': 'orundum', 'perUnit': 600},
    'notes': [
        '中坚寻访独立于标准寻访与限定寻访：官方规则调整公告（ak.hypergryph.com/news/2023033352）确认中坚寻访之间共享“连续 50 次未出 6★ 后每次 +2%”的 6★ 计数，不与其他类型寻访继承，没有米系大保底。消耗中坚寻访凭证（可用合成玉按 600:1 兑换）。',
        '6★ UP 取自游戏数据当期中坚双 UP（main/sub 六星），6★ 候选取中坚移出范围名单；5★ 非 UP 名册为近似候选（可在工作台按当期详情增删）。中坚寻访额外给通用凭证，未单独建通用凭证商店。',
    ],
})

nb_g = gacha['newbeeGachaPoolClient'][-1]
ndetail = nb_g['gachaPoolDetail'].replace('\\n', '\n')
m_nb = re.search(r'★★★★★★\(2%\)\s*\n([^\n]+)\n★★★★★\(8%\)\s*\n([^\n]+)\n★★★★\(50%\)\s*\n([^\n]+)\n★★★\(40%\)\s*\n([^\n]+)', ndetail)
nb_ids = {6: [], 5: [], 4: [], 3: []}
if m_nb:
    for r, grp in [(6, 1), (5, 2), (4, 3), (3, 4)]:
        for nm in [x.strip() for x in m_nb.group(grp).split(' / ') if x.strip()]:
            if nm in name_to_cid:
                cid = name_to_cid[nm]
                register_ak_cid(cid)
                nb_ids[r].append(c_id_to_ak_id(cid))
else:
    print('NB detail raw preview:', repr(ndetail[:400]))
price_per = int(nb_g.get('gachaPrice') or 380)
times = int(nb_g.get('gachaTimes') or 21)
ak_pools.append({
    'id': 'ak-newbie', 'name': f"新人特惠寻访（{times} 次内必得 6★ 与 5★）",
    'subtitle': f"单抽 {price_per} 合成玉 · 池上限 {times} 次 · 至少 1 名 6★ 且至少 1 名 5★+", 'tagline': '新手池固定名单 · 消耗合成玉直接抽',
    'accent': '#f6c453', 'rarityLabels': labels_for({6: 0, 5: 0, 4: 0, 3: 0}),
    'itemIds': list(dict.fromkeys(nb_ids[6] + nb_ids[5] + nb_ids[4] + nb_ids[3])),
    'baseRates': {'6': 0.02, '5': 0.08, '4': 0.5, '3': 0.4},
    'pityRules': [{'rarity': 6, 'hardLimit': times}],
    'featuredRules': [],
    'firstTenFloor': {'rarity': 5, 'withinPulls': 10},
    'lifecycle': {'maxPulls': times, 'allowedBatchSizes': [1, 10], 'finishCurrentBatchOnClose': True},
    'cost': {'single': {'orundum': price_per}, 'ten': {'orundum': price_per * 10}},
    'officialReferenceRates': {'6': {'base': 0.02}, '5': {'base': 0.08}},
    'pricingEquivalent': {'currencyId': 'orundum', 'perUnit': price_per},
    'notes': [
        f'取自游戏数据 newbeeGachaPoolClient：gachaPrice={price_per}（单抽 {price_per} 合成玉，十连 {price_per*10}），gachaTimes={times}，官方标题「全部寻访必定获得至少1名5★以上干员和至少1名6★干员！」。',
        f'硬保底设为 {times} 次内必出 6★，前 10 抽内必得一名 5★+，总抽取上限 {times} 次用完后关闭（不是出第一个 6★ 就关，因为官方写的是“至少1名”）。若解析出的物品名单缺失可在工作台检查 itemIds。',
    ],
})
# Ensure newbie itemIds valid
for r in [6, 5, 4, 3]:
    if len(nb_ids[r]) < 5:
        fallback = {6: std6_cids[:6], 5: std5_cids[:16], 4: std4_cids[:17], 3: std3_cids[:12]}[r]
        nb_ids[r] = [c_id_to_ak_id(c) for c in fallback]
ak_pools[-1]['itemIds'] = list(dict.fromkeys(nb_ids[6] + nb_ids[5] + nb_ids[4] + nb_ids[3]))

ak_pack = {
    'id': 'game-arknights', 'title': '明日方舟 · 官方规则卡包', 'shortTitle': '明日方舟',
    'gameShortName': '明日方舟', 'gameLabel': '明日方舟 · 当前寻访与庆典限定模板',
    'kind': 'game', 'themeColor': '#67e3ad',
    'description': '核对 2026-12-24 官方公告与游戏数据：当前标准寻访复刻（娜斯提，含 150 定向选调）、当期标准轮换双 UP（阿斯卡纶/维娜·维多利亚，共享标准保底）、庆典限定【将雪投火】完整复刻（70% UP 组无大保底、往期限定 5 倍权值、300/200/75 契约井与 300 额外赠送、过期 1:6 转化）、独立中坚寻访以及新手特惠池（含每池前 10 次 5★+ 限一次的真实规则）。',
    'assumptionNote': '方舟没有米系大小保底，5★ 也没有滚动 10 抽保底（只有每池前 10 抽内限一次 5★+）！保底按标准/限定/中坚三类严格区分继承。非 UP 物品头像均来自官方头像 CDN。',
    'updatedAt': UPDATED,
    'sources': [
        {'title': '官方【现实之上六百米】限时寻访复刻公告（4912）', 'url': 'https://ak.hypergryph.com/news/4912.html', 'kind': 'official'},
        {'title': '官方【将雪投火】限定寻访·庆典公告（4916）', 'url': 'https://ak.hypergryph.com/news/4916.html', 'kind': 'official'},
        {'title': '官方部分寻访规则调整说明（定向选调与中坚寻访）', 'url': 'https://ak.hypergryph.com/news/2023033352.html', 'kind': 'official'},
        {'title': '当期标准轮换官方发布（12/17–12/31）', 'url': 'https://www.taptap.cn/moment/881972400642590155', 'kind': 'official'},
        {'title': '明日方舟公开游戏数据（角色名册、卡池参数、新手池价格）', 'url': 'https://github.com/Kengxxiao/ArknightsGameData', 'kind': 'reference'},
    ],
    'currencies': [
        {'id': 'orundum', 'name': '合成玉', 'symbol': '◆', 'color': '#6ee7f9'},
        {'id': 'permit', 'name': '寻访凭证', 'symbol': '▣', 'color': '#f6c86e'},
        {'id': 'classicPermit', 'name': '中坚寻访凭证', 'symbol': '▤', 'color': '#c084fc'},
        {'id': 'contract', 'name': '寻访数据契约', 'symbol': '●', 'color': '#fb923c'},
        {'id': 'model', 'name': '寻访参数模型', 'symbol': '⬡', 'color': '#a5b4fc'},
    ],
    'initialWallet': {'orundum': 120000, 'permit': 20, 'classicPermit': 20, 'contract': 0, 'model': 0},
    'exchangeRules': [
        {'id': 'ak-ex-1', 'from': 'orundum', 'to': 'permit', 'fromAmount': 600, 'toAmount': 1, 'label': '600 合成玉 → 1 寻访凭证'},
        {'id': 'ak-ex-2', 'from': 'orundum', 'to': 'classicPermit', 'fromAmount': 600, 'toAmount': 1, 'label': '600 合成玉 → 1 中坚寻访凭证'},
    ],
    'pricing': {'currencyId': 'orundum', 'perPull': 600},
    'items': list(ak_items_map.values()),
    'pools': ak_pools,
    'defaultPoolId': 'ak-std-single',
}
json.dump(ak_pack, open(f'{OUT}/arknights.json', 'w'), ensure_ascii=False, indent=1)
print('arknights.json written, pools', len(ak_pools), 'items', len(ak_pack['items']), flush=True)

# ==================================================================
# 6. ARKNIGHTS: ENDFIELD
# ==================================================================
ef_all = json.load(open('/tmp/ef_pools_full.json'))
ef_by_pid = {e['pool']['poolId']: e for e in ef_all}

ef_items = {}
def build_ef_items(p):
    for it in p['items']:
        iid = it['id']
        cat = 'character' if iid.startswith('chr_') else 'weapon'
        cl = '干员' if cat == 'character' else '武器'
        if iid not in ef_items:
            ef_items[iid] = item(iid, it['name'], int(it['rarity']), cat, cl, it.get('iconUrl') or None, limited=False, subtitle=(it.get('nameEn') or None))

pity_group_map = {
    'char:special': 'ef-pity-char-special',
    'char:rerun': 'ef-pity-char-rerun',
    'pool:standard': 'ef-pity-standard',
    'pool:beginner': 'ef-pity-beginner',
}

def ef_rules_summary(p):
    out = []
    for r in p.get('rules') or []:
        for b in r.get('blocks') or []:
            t = b.get('text')
            if t and ('综合概率' in t or '保底' in t or '基础概率' in t):
                out.append(t)
    return out[:8]

def ef_char_pool(our_id, src_pid, mode, series_key, accent, name_override=None, subtitle_override=None, tagline=None, extra_notes=None):
    p = ef_by_pid[src_pid]['pool']
    build_ef_items(p)
    item_ids = list(dict.fromkeys(it['id'] for it in p['items']))
    iw = {it['id']: 1 for it in p['items']}
    pg = pity_group_map.get(p['pityScope'], p['pityScope'])
    base_rates = {'6': p['star6BaseRate'] / 1e6, '5': p['star5BaseRate'] / 1e6, '4': p['star4BaseRate'] / 1e6}
    pity_rules = [
        {'rarity': 6, 'hardLimit': p['softGuarantee'] or 80, 'carryGroup': pg},
        {'rarity': 5, 'hardLimit': p['star5Pity'] or 10, 'carryGroup': pg},
    ]
    if p.get('promoteStartPull') and p.get('promoteStepValue'):
        pity_rules[0]['softStartAt'] = int(p['promoteStartPull'])
        pity_rules[0]['softStep'] = p['promoteStepValue'] / 1e6
    up_ids = list(p['upItemIds'])
    fr = [{'rarity': 6, 'upItemIds': up_ids, 'chance': 0.5 if p.get('fiftyFifty') else 1, 'guaranteeEnabled': False}] if up_ids else []
    cost_cur = 'baseTicket' if p['poolType'] == 'Standard' else 'charterTicket'
    plugin_opts = {
        'mode': 'reforge' if mode == 'reforge' else 'chartered',
        'rarity': 6,
        'seriesKey': series_key,
        'freeCurrencyId': 'freePull',
        'infoBookCurrencyId': 'charterTicket' if mode != 'reforge' else '',
    }
    plugins = [{'id': 'ef-headhunt-guarantees', 'enabled': True, 'scope': 'banner', 'options': plugin_opts}]
    notes = ef_rules_summary(p)
    notes.append('【引擎实现口径】80/10 抽数保底按 pityScope 共享继承；6★ 出货后下一次恢复 0.8% 基础率。6★ 每次均为 50% UP（本游戏没有米式“歪一次下次必中”的连锁大保底，guaranteeEnabled=false）。')
    notes.append('120 大保底：第 120 次正常寻访若仍未通过正常寻访获得当期 UP，则第 120 抽强制为当期 UP 6★；首次通过正常寻访获得 UP 后该规则消耗（仅生效一次）。加急招募免费十连按基础概率抽取，不计入也不重置 80/10 保底、120 进度与累计奖励抽数（官方明确：即使加急招募免费十连出了 UP，也不会消耗 120 大保底！）。')
    if extra_notes: notes.extend(extra_notes)
    return {
        'id': our_id, 'name': name_override or f"{p['poolName']}（重构/特许 · UP {ef_items[up_ids[0]]['name'] if up_ids else ''}）",
        'subtitle': subtitle_override or p['poolName'],
        'tagline': tagline or '80 小保底跨类型内共享',
        'accent': accent, 'rarityLabels': {'6': '6★', '5': '5★', '4': '4★'},
        'itemIds': item_ids, 'itemWeights': iw,
        'baseRates': base_rates, 'pityRules': pity_rules, 'featuredRules': fr,
        'carryGroup': pg,
        'cost': {'single': {cost_cur: 1}, 'ten': {cost_cur: 10}},
        'rewardRules': [
            {'id': 'ef-wq6', 'rarity': 6, 'give': {'arsenalQuota': 2000}, 'label': '获得6星干员：武库配额×2000'},
            {'id': 'ef-wq5', 'rarity': 5, 'give': {'arsenalQuota': 200}, 'label': '获得5星干员：武库配额×200'},
            {'id': 'ef-wq4', 'rarity': 4, 'give': {'arsenalQuota': 20}, 'label': '获得4星干员：武库配额×20'},
        ],
        'officialReferenceRates': {'6': {'base': 0.008}, '5': {'base': 0.08}, '4': {'base': 0.912}},
        'pricingEquivalent': {'currencyId': 'jade', 'perUnit': 500},
        'plugins': plugins, 'notes': notes,
    }

ef_pools = []
ef_pools.append(ef_char_pool(
    'ef-charter-kay', 'special_1_7_1', 'chartered', 'pool:ef-charter-kay', '#f59e0b',
    name_override='特许寻访（小刻池结构 · 120 单期井 + 30免费十连 + 60情报书）',
    subtitle_override='现行特许寻访通用规则演示 · 80/10 保底跨特许寻访继承，120 不跨池',
    tagline='50% UP 无连锁大保底 · 120 单次保底',
    extra_notes=[
        '官方公示“特许寻访”综合口径：首次获取 UP 及之前，6★ 综合概率（含干员信物与加急奖励等）为 2.0387%；获得首个 UP 后长期 6★ 综合率为 2.2720%（因为 120 大保底只生效一次）。注意这是含赠礼的官方大数据综合口径，付费抽本身的直接档位综合率会略低。另有 60 抽寻访情报书（转为下期 10 张专有凭证，本模拟折算为 10 张通用特许寻访凭证发到钱包供后续池使用）。',
        '时间说明：本示例池「锻砧、行囊与蜜糖」（小刻）公示期为 2026/11/25–2026/12/23，用来精确演示现行“特许寻访”通用机制；截稿时官网公告栏尚未发布下一期新特许寻访细则。当前正在进行的角色池为下方「绯红瑰宝」重构寻访。',
    ],
))
ef_pools.append(ef_char_pool(
    'ef-reforge-luoxi-1', 'rerun_chr_wulfa', 'reforge', 'series-luoxi-reforge', '#ef4444',
    name_override='绯红瑰宝·重构寻访#1（当期 UP 洛茜）',
    subtitle_override='当前进行中（12/16–2027/01/07） · 120 与 30/60/90 赠礼在“同名绯红瑰宝”间继承',
    tagline='当前开放 · 80 小保底跨重构共享，120 仅同名继承',
    extra_notes=[
        '官方《重构寻访》规则（1.5 版本起）：所有「重构寻访」共享 80 抽 6★ 小保底计数（pityScope=char:rerun），5★ 10 抽保底同享；但 120 首次 UP 大保底只在【同名】重构寻访（例如绯红瑰宝 #1 与绯红瑰宝 #2）之间继承，不与其他系列（如伊冯的「绚丽异彩」）继承！',
        '切换体验：在 #1 抽若干抽（哪怕提前歪过六星，只要还没通过正常寻访拿到洛茜，120 计数就还在累积），然后切到「绯红瑰宝 #2（同名下期模拟）」——120 进度、30/60/90 免费十连赠礼状态全部保留；再切到「绚丽异彩（伊冯）」对比——80 垫刀保留，但 120 与加急赠礼独立计算！',
    ],
))
ef_pools.append(ef_char_pool(
    'ef-reforge-luoxi-2', 'rerun_chr_wulfa', 'reforge', 'series-luoxi-reforge', '#fb7185',
    name_override='绯红瑰宝·重构寻访#2（同名下期模拟）',
    subtitle_override='模拟未来的同名复刻实例：继承 #1 的 120 保底计数与 30/60/90 加急赠礼状态',
    tagline='模拟继承演示池（非当前真实排期）',
))
ef_pools.append(ef_char_pool(
    'ef-reforge-yvonne', 'rerun_chr_yvonne', 'reforge', 'series-yvonne-reforge', '#ec4899',
    name_override='绚丽异彩·重构寻访（伊冯系列）',
    subtitle_override='另一重构系列：共享 80/10 保底，但 120 大保底与加急赠礼独立（同名键=绚丽异彩）',
    tagline='对比演示：80 继承 · 120 不跨系列',
))

ps = ef_by_pid['standard']['pool']
build_ef_items(ps)
pg_std = 'ef-pity-standard'
ef_pools.append({
    'id': 'ef-standard', 'name': '基础寻访（常驻 · 300 抽自选调用）',
    'subtitle': '6★ 0.8% · 66 抽起 +5% · 80 硬保底 · 累计 300 次自选常驻 6★', 'tagline': '常驻独立保底 · 300 抽自选一次',
    'accent': '#eab308', 'rarityLabels': {'6': '6★', '5': '5★', '4': '4★'},
    'itemIds': [it['id'] for it in ps['items']], 'itemWeights': {it['id']: 1 for it in ps['items']},
    'baseRates': {'6': 0.008, '5': 0.08, '4': 0.912},
    'pityRules': [
        {'rarity': 6, 'hardLimit': 80, 'softStartAt': 66, 'softStep': 0.05, 'carryGroup': pg_std},
        {'rarity': 5, 'hardLimit': 10, 'carryGroup': pg_std},
    ],
    'featuredRules': [],
    'milestones': [{'id': 'ef-std-300', 'at': 300, 'scope': 'banner', 'label': '累计寻访 300 次：自选调用（自选一名常驻 6★ 干员，仅限一次）', 'rewardRarity': 6, 'rewardCategory': 'character'}],
    'carryGroup': pg_std, 'cost': {'single': {'baseTicket': 1}, 'ten': {'baseTicket': 10}},
    'rewardRules': [
        {'id': 'ef-s-wq6', 'rarity': 6, 'give': {'arsenalQuota': 2000}}, {'id': 'ef-s-wq5', 'rarity': 5, 'give': {'arsenalQuota': 200}}, {'id': 'ef-s-wq4', 'rarity': 4, 'give': {'arsenalQuota': 20}},
    ],
    'officialReferenceRates': {'6': {'base': 0.008}, '5': {'base': 0.08}},
    'pricingEquivalent': {'currencyId': 'jade', 'perUnit': 500},
    'notes': [
        '基础寻访官方规则：6★ 基础 0.8%、5★ 8.0%、4★ 91.2%，最多 80 抽必出 6★，10 抽必出 5★+，连续 65 次未出 6★ 后概率递增；保底独立，不与其他寻访共享。',
        '累计寻访 300 次可额外获得一次【自选调用】机会（从余烬/黎风/艾尔黛拉/别礼/骏卫 5 名常驻 6★ 中任选一名），仅限一次。达到 300 抽后可在里程碑卡片下拉选择并领取。',
    ],
})

pj = ef_by_pid['beginner']['pool']
build_ef_items(pj)
journey_weapon_names = ['遗忘', '破碎君王', '昔日精品', '热熔切割器', '骁勇']
journey_w_ids = []
for nm in journey_weapon_names:
    cand = next((it for it in ef_items.values() if it['name'] == nm and it['rarity'] == 6 and it['category'] == 'weapon'), None)
    if not cand:
        for e in ef_all:
            for it in e['pool']['items']:
                if it['name'] == nm and it['rarity'] == 6 and it['id'].startswith('wpn_'):
                    build_ef_items({'items': [it]})
                    cand = ef_items[it['id']]
                    break
            if cand: break
    if cand: journey_w_ids.append(cand['id'])

ef_pools.append({
    'id': 'ef-beginner', 'name': '启程寻访（主线新手池 · 仅十连 · 40 抽上限）',
    'subtitle': '仅能用十连启程凭证 · 40 抽内必出 6★（无递增） · 满 40 抽送自选 6★ 武器补给', 'tagline': '主线免费票池 · 4 次十连毕业',
    'accent': '#facc15', 'rarityLabels': {'6': '6★', '5': '5★', '4': '4★'},
    'itemIds': [it['id'] for it in pj['items']], 'itemWeights': {it['id']: 1 for it in pj['items']},
    'baseRates': {'6': 0.008, '5': 0.08, '4': 0.912},
    'pityRules': [
        {'rarity': 6, 'hardLimit': 40, 'carryGroup': 'ef-pity-beginner'},
        {'rarity': 5, 'hardLimit': 10, 'carryGroup': 'ef-pity-beginner'},
    ],
    'featuredRules': [],
    'lifecycle': {'maxPulls': 40, 'allowedBatchSizes': [10], 'finishCurrentBatchOnClose': True},
    'plugins': [{'id': 'ef-beginner-journey', 'enabled': True, 'scope': 'banner', 'options': {'atPulls': 40, 'weaponItemIds': journey_w_ids}}],
    'carryGroup': 'ef-pity-beginner', 'cost': {'single': {'journeyTicket': 10}, 'ten': {'journeyTicket': 10}},
    'rewardRules': [
        {'id': 'ef-j-wq6', 'rarity': 6, 'give': {'arsenalQuota': 2000}}, {'id': 'ef-j-wq5', 'rarity': 5, 'give': {'arsenalQuota': 200}}, {'id': 'ef-j-wq4', 'rarity': 4, 'give': {'arsenalQuota': 20}},
    ],
    'officialReferenceRates': {'6': {'base': 0.008}, '5': {'base': 0.08}},
    'pricingEquivalent': {'currencyId': 'jade', 'perUnit': 500},
    'notes': [
        '官方启程寻访规则：仅可使用【十连启程寻访凭证】进行十连（凭证通过推进主线获得，本模拟用 journeyTicket×10 代表一次十连，初始赠送足够 4 次十连的 40 张）；寻访上限 40 次，最多 40 次必出 6★（无软保底递增），10 抽必出 5★+。',
        '累计寻访满 40 次额外赠送【启程武器补给】，可从 遗忘 / 破碎君王 / 昔日精品 / 热熔切割器 / 骁勇 5 把 6★ 武器中自选一把（下方选择目标后自动发放，仅一次）。完成 40 抽并领奖后关池。',
    ],
})

def ef_weapon_bundle_pool(our_id, src_pid, mode, series_key, name, subtitle, accent):
    p = ef_by_pid[src_pid]['pool']
    build_ef_items(p)
    up_id = p['upItemIds'][0]
    item_ids_clean = list(dict.fromkeys(it['id'] for it in p['items']))
    return {
        'id': our_id, 'name': name, 'subtitle': subtitle,
        'tagline': '1 次申领 = 随机 10 件武器（必含 5★+） · 消耗 1980 武库配额',
        'accent': accent, 'rarityLabels': {'6': '6★', '5': '5★', '4': '4★'},
        'itemIds': item_ids_clean, 'itemWeights': {i: 1 for i in item_ids_clean},
        'baseRates': {'6': 0.04, '5': 0.15, '4': 0.81},
        'pityRules': [],
        'featuredRules': [{'rarity': 6, 'upItemIds': [up_id], 'chance': 0.25, 'guaranteeEnabled': False}],
        'itemsPerUnit': 10, 'unitLabel': '次申领',
        'lifecycle': {'allowedBatchSizes': [10], 'finishCurrentBatchOnClose': True},
        'cost': {'single': {'arsenalQuota': 1980}, 'ten': {'arsenalQuota': 1980}},
        'plugins': [{'id': 'ef-arsenal', 'enabled': True, 'scope': 'banner', 'options': {'mode': mode, 'seriesKey': series_key, 'upItemId': up_id}}],
        'officialReferenceRates': {'6': {'base': 0.04}},
        'pricingEquivalent': {'currencyId': 'arsenalQuota', 'perUnit': 1980},
        'notes': ef_rules_summary(p) + [
            '【操作与计数说明】官方规定每次申领出 10 件武器且不能只抽单件，本池只开放“十连/申领”操作：点 1 次「申领 10 件武器」代表 1 次申领；自定义「连续抽取 N」中的 N 代表执行 N 次申领（界面单位显示为“次申领”，统计与蒙特卡洛同样按申领次数计）。',
            '获得 6★ 时 UP 占 25%，其余 6 把非 UP 6★ 各 12.5%（权重均等）。补充武库箱可自选非 UP 6★（下方下拉框指定，默认第一把非 UP 6★）；赠礼不占用保底计数。武库配额可通过干员寻访获得（6★/5★/4★ 干员分别给 2000/200/20）或使用初始预算。',
        ],
    }

normal_weapon_pid = next((pid for pid, e in ef_by_pid.items() if e['pool']['poolName'] == '恣游申领'), None) or next(pid for pid, e in ef_by_pid.items() if e['pool']['poolType'] == 'Normal' and pid.startswith('weaponbox_1_7'))
ef_pools.append(ef_weapon_bundle_pool(
    'ef-weapon-normal', normal_weapon_pid, 'normal', f'normal-{normal_weapon_pid}',
    f"武库申领（{ef_by_pid[normal_weapon_pid]['pool']['poolName']} · 普通申领）", '普通武库申领规则 · 4 次与 8 次保底均不跨池继承', '#f97316',
))
ef_pools.append(ef_weapon_bundle_pool(
    'ef-weapon-reforge', 'rerun_wpn_wulfa', 'reforge', 'series-chiliao-arsenal',
    '赤獠申领·重构申领#1（UP 狼之绯）', '重构申领：4 次 6★ 仅当期实例，8 次 UP 与 10/18/26 赠礼跨同名继承', '#dc2626',
))

ef_pack = {
    'id': 'game-endfield', 'title': '明日方舟：终末地 · 正式服规则卡包', 'shortTitle': '终末地',
    'gameShortName': '终末地', 'gameLabel': '明日方舟：终末地 · 正式服多池族体系',
    'kind': 'game', 'themeColor': '#f2cc00',
    'description': '基于终末地正式服官网研发通讯、当期公告与同步游戏数据，收录正式服核心池族：特许寻访（80/10 跨池共享、120 单期大保底、30 加急免费十连、60 情报书、240 信物）、当前开放的重构寻访「绯红瑰宝·洛茜」及同名继承演示池、独立基础寻访（300 自选）、主线启程寻访（仅十连、40 抽上限 + 自选武器补给）、按“1 次申领 = 10 件武器”结算的普通武库申领与重构申领。',
    'assumptionNote': '所有概率（角色 6★0.8%/5★8%/4★91.2%、66 抽起 +5%、80 硬保底；武器单件 6★4% UP 25%/5★15%/4★81%）与规则结构均核对自正式服公示与同步游戏数据；加急招募不影响保底等细则来自官方研发通讯与公告原文。同名继承靠 seriesKey 精确区分。',
    'updatedAt': UPDATED,
    'sources': [
        {'title': '终末地官网「雪凇幽梦」研发通讯（首次公开重构寻访与重构申领完整规则）', 'url': 'https://endfield.hypergryph.com/news/4776', 'kind': 'official'},
        {'title': '终末地官网「绯红瑰宝」重构寻访1与「赤獠申领」重构申领1开放公告', 'url': 'https://endfield.hypergryph.com/news/7200', 'kind': 'official'},
        {'title': '终末地官网「锻砧、行囊与蜜糖」特许寻访说明', 'url': 'https://endfield.hypergryph.com/news/8535', 'kind': 'official'},
        {'title': '终末地官网《公测前瞻》研发通讯（加急免费十连不影响 120 大保底）', 'url': 'https://endfield.hypergryph.com/news/8564', 'kind': 'official'},
        {'title': '终末地官网干员情报', 'url': 'https://endfield.hypergryph.com/operator', 'kind': 'official'},
        {'title': 'fz.wiki 终末地卡池数据库（同步游戏内概率与物品结构）', 'url': 'https://www.fz.wiki/wiki/%E5%8D%A1%E6%B1%A0', 'kind': 'reference'},
    ],
    'currencies': [
        {'id': 'jade', 'name': '嵌晶玉', 'symbol': '◆', 'color': '#f2cc00'},
        {'id': 'charterTicket', 'name': '特许寻访凭证', 'symbol': '▰', 'color': '#fb923c'},
        {'id': 'baseTicket', 'name': '基础寻访凭证', 'symbol': '▱', 'color': '#cbd5e1'},
        {'id': 'journeyTicket', 'name': '启程寻访券（10=1次十连）', 'symbol': '▣', 'color': '#fde047'},
        {'id': 'arsenalQuota', 'name': '武库配额', 'symbol': '⚙', 'color': '#38bdf8'},
        {'id': 'freePull', 'name': '加急招募次数（10=一次十连）', 'symbol': '✦', 'color': '#4ade80'},
    ],
    'initialWallet': {'jade': 60000, 'charterTicket': 40, 'baseTicket': 40, 'journeyTicket': 40, 'arsenalQuota': 39600, 'freePull': 0},
    'exchangeRules': [
        {'id': 'ef-ex-1', 'from': 'jade', 'to': 'charterTicket', 'fromAmount': 500, 'toAmount': 1, 'label': '500 嵌晶玉 → 1 特许寻访凭证'},
        {'id': 'ef-ex-2', 'from': 'jade', 'to': 'baseTicket', 'fromAmount': 500, 'toAmount': 1, 'label': '500 嵌晶玉 → 1 基础寻访凭证'},
    ],
    'pricing': {'currencyId': 'jade', 'perPull': 500},
    'items': list(ef_items.values()),
    'pools': ef_pools,
    'defaultPoolId': 'ef-reforge-luoxi-1',
}
json.dump(ef_pack, open(f'{OUT}/endfield.json', 'w'), ensure_ascii=False, indent=1)
print('endfield.json written, pools', len(ef_pools), 'items', len(ef_pack['items']), flush=True)
