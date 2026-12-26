import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { BannerConfig, BannerPack } from '../../engine/types';

const ITEMS_PER_PAGE = 40;

export function WorkshopItemsTab({
  draftObj,
  currentPool,
  applyDraft,
  mutatePool,
}: {
  draftObj: BannerPack;
  currentPool: BannerConfig;
  applyDraft: (mutator: (draft: BannerPack) => void) => void;
  mutatePool: (mutator: (pool: BannerConfig) => void) => void;
}) {
  const [newItemName, setNewItemName] = useState('');
  const [newItemRarity, setNewItemRarity] = useState(5);
  const [newItemCategory, setNewItemCategory] = useState('角色');
  const [itemSearch, setItemSearch] = useState('');
  const [itemRarityFilter, setItemRarityFilter] = useState('all');
  const [itemPage, setItemPage] = useState(0);

  useEffect(() => {
    setItemPage(0);
  }, [currentPool.id]);

  const filteredPoolItemIds = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    const map = new Map(draftObj.items.map((i) => [i.id, i]));
    return currentPool.itemIds.filter((id) => {
      const it = map.get(id);
      if (!it) return false;
      if (itemRarityFilter !== 'all' && String(it.rarity) !== itemRarityFilter) return false;
      if (q && !it.name.toLowerCase().includes(q) && !it.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [draftObj.items, currentPool.itemIds, itemSearch, itemRarityFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPoolItemIds.length / ITEMS_PER_PAGE));
  const safePage = Math.min(itemPage, totalPages - 1);
  const pagedItemIds = filteredPoolItemIds.slice(safePage * ITEMS_PER_PAGE, (safePage + 1) * ITEMS_PER_PAGE);

  return (
    <section className="panel-card form-section">
      <div className="panel-title-row">
        <div>
          <h2>卡池物品名单、改名与池内权重</h2>
          <p>可随时添加新角色/武器，或调整某项物品在本池同星级中的相对权重。</p>
        </div>
        <span className="muted small-text">共 {currentPool.itemIds.length} 项</span>
      </div>

      <div className="add-item-row">
        <input placeholder="输入新角色或武器名称…" value={newItemName} onChange={(e) => setNewItemName(e.target.value)} />
        <select value={newItemCategory} onChange={(e) => setNewItemCategory(e.target.value)}>
          <option value="角色">角色</option>
          <option value="武器">武器</option>
          <option value="光锥">光锥</option>
          <option value="音擎">音擎</option>
          <option value="干员">干员</option>
        </select>
        <select value={newItemRarity} onChange={(e) => setNewItemRarity(Number(e.target.value))}>
          {Object.keys(currentPool.baseRates)
            .sort((a, b) => Number(b) - Number(a))
            .map((r) => (
              <option key={r} value={r}>
                {currentPool.rarityLabels[r] || `${r}★`}
              </option>
            ))}
        </select>
        <button
          type="button"
          className="button secondary small"
          disabled={!newItemName.trim()}
          onClick={() => {
            const id = `custom-item-${Date.now().toString(36)}`;
            applyDraft((next) => {
              next.items.push({
                id,
                name: newItemName.trim(),
                rarity: newItemRarity,
                category: 'item',
                categoryLabel: newItemCategory,
                weight: 1,
              });
              const target = next.pools.find((p) => p.id === currentPool.id);
              target?.itemIds.push(id);
            });
            setNewItemName('');
          }}
        >
          <Plus size={14} /> 加入卡池
        </button>
      </div>

      <div className="item-filter-bar">
        <input
          type="search"
          placeholder="搜索池内名称…"
          value={itemSearch}
          onChange={(e) => {
            setItemSearch(e.target.value);
            setItemPage(0);
          }}
        />
        <select
          value={itemRarityFilter}
          onChange={(e) => {
            setItemRarityFilter(e.target.value);
            setItemPage(0);
          }}
        >
          <option value="all">全部星级 ({currentPool.itemIds.length})</option>
          {Object.keys(currentPool.baseRates)
            .sort((a, b) => Number(b) - Number(a))
            .map((r) => (
              <option key={r} value={r}>
                {currentPool.rarityLabels[r] || `${r}★`}
              </option>
            ))}
        </select>
      </div>

      <div className="item-editor-header">
        <span>星级</span>
        <span>名称（可直接改名）</span>
        <span>池内权重</span>
        <span />
      </div>

      <div className="item-editor-scroll">
        {pagedItemIds.map((id) => {
          const item = draftObj.items.find((i) => i.id === id);
          if (!item) return null;
          const effectiveWeight = currentPool.itemWeights?.[id] ?? item.weight ?? 1;
          return (
            <div className="item-editor-row" key={id}>
              <span className="item-edit-rarity">{currentPool.rarityLabels[String(item.rarity)] || `${item.rarity}★`}</span>
              <input
                value={item.name}
                onChange={(e) =>
                  applyDraft((next) => {
                    const target = next.items.find((i) => i.id === item.id);
                    if (target) target.name = e.target.value;
                  })
                }
              />
              <input
                className="weight-input"
                title="同星级组内相对权重（如 5 表示 5 倍权值）"
                type="number"
                min="0.01"
                step="0.5"
                value={effectiveWeight}
                onChange={(e) => {
                  const w = Math.max(0.01, Number(e.target.value) || 1);
                  mutatePool((p) => {
                    p.itemWeights = { ...(p.itemWeights || {}), [id]: w };
                  });
                }}
              />
              <button
                type="button"
                className="icon-button small"
                title="从本池移除"
                onClick={() =>
                  mutatePool((p) => {
                    p.itemIds = p.itemIds.filter((x) => x !== id);
                    if (p.itemWeights) delete p.itemWeights[id];
                    p.featuredRules = p.featuredRules
                      .filter((f) => !(f.upItemIds.length === 1 && f.upItemIds[0] === id))
                      .map((f) => ({ ...f, upItemIds: f.upItemIds.filter((x) => x !== id) }));
                    if (p.spark) p.spark.targetItemIds = p.spark.targetItemIds.filter((x) => x !== id);
                  })
                }
              >
                <Trash2 size={14} />
              </button>
            </div>
          );
        })}
        {!pagedItemIds.length && <div className="empty-state">没有匹配的池内物品</div>}
      </div>

      {totalPages > 1 && (
        <div className="item-pagination">
          <span>
            第 {safePage * ITEMS_PER_PAGE + 1}–{Math.min((safePage + 1) * ITEMS_PER_PAGE, filteredPoolItemIds.length)} / 共{' '}
            {filteredPoolItemIds.length} 项
          </span>
          <div className="inline-actions">
            <button
              type="button"
              className="button ghost tiny"
              disabled={safePage === 0}
              onClick={() => setItemPage((p) => Math.max(0, p - 1))}
            >
              上一页
            </button>
            <button
              type="button"
              className="button ghost tiny"
              disabled={safePage >= totalPages - 1}
              onClick={() => setItemPage((p) => Math.min(totalPages - 1, p + 1))}
            >
              下一页
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
