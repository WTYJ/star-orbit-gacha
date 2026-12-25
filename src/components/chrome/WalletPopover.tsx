import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Coins, Infinity as InfinityIcon } from 'lucide-react';
import { estimateWalletUnits } from '../../engine/engine';
import { useGachaStore } from '../../state/GachaStore';
import { integer } from '../../utils/format';

export function WalletPopover() {
  const {
    activePack: pack,
    currentPool: pool,
    state,
    prefs,
    updatePrefs,
    topUpWallet,
    setWalletAmount,
    exchange,
    notify,
  } = useGachaStore();

  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const estimate = useMemo(() => {
    if (!pack || !pool || !state) return null;
    return estimateWalletUnits(pack, pool, state);
  }, [pack, pool, state]);

  if (!pack || !pool || !state || !estimate) return null;

  const unitLabel = pool.unitLabel || '抽';
  const primaryCurrency = pack.currencies.find((c) => c.id === estimate.primaryCurrencyId);
  const ticketCurrency = pack.currencies.find((c) => c.id === estimate.ticketCurrencyId);
  const sameCurrency = estimate.primaryCurrencyId === estimate.ticketCurrencyId;
  const activeRule = pack.exchangeRules.find((r) => r.to === estimate.ticketCurrencyId);
  const unitCostEntries = Object.entries(
    (pool.itemsPerUnit || 1) > 1 ? pool.cost.ten || pool.cost.single : pool.cost.single,
  ).filter(([, v]) => v > 0);
  const perUnitTickets = Math.max(1, unitCostEntries[0]?.[1] ?? 1);
  const perUnitPrimary = activeRule ? activeRule.fromAmount * perUnitTickets : perUnitTickets;

  const otherCurrencies = pack.currencies.filter(
    (c) => c.id !== estimate.primaryCurrencyId && c.id !== estimate.ticketCurrencyId,
  );

  const isLow = !prefs.freeMode && estimate.totalUnits < ((pool.itemsPerUnit || 1) > 1 ? 1 : 10);

  return (
    <div className="popover-anchor" ref={wrapRef}>
      <button
        type="button"
        className={`header-pill wallet-pill ${prefs.freeMode ? 'free' : isLow ? 'low' : 'budget'} ${open ? 'open' : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="资源模式与库存设置"
        onClick={() => setOpen((v) => !v)}
      >
        {prefs.freeMode ? (
          <>
            <InfinityIcon size={14} />
            <span>无限抽</span>
          </>
        ) : (
          <>
            <Coins size={14} />
            <span>
              {integer(estimate.totalUnits)} {unitLabel}
            </span>
          </>
        )}
        <ChevronDown size={13} className={`chevron-icon ${open ? 'rotated' : ''}`} />
      </button>

      {open && (
        <div className="header-popover wallet-popover" role="dialog" aria-label="资源与库存">
          <div className="popover-section-title">抽卡资源模式</div>
          <div className="segmented full-width-segmented">
            <button
              type="button"
              className={prefs.freeMode ? 'active' : ''}
              onClick={() => updatePrefs({ freeMode: true })}
            >
              ∞ 无限畅抽
            </button>
            <button
              type="button"
              className={!prefs.freeMode ? 'active' : ''}
              onClick={() => updatePrefs({ freeMode: false })}
            >
              按库存扣款
            </button>
          </div>

          {prefs.freeMode ? (
            <p className="popover-hint">
              当前不扣除库存，可随意体验。切换到「按库存扣款」即可填入自己的原石/抽数预算。
            </p>
          ) : (
            <div className="wallet-estimate-banner">
              <div>
                <span>当前卡池可用</span>
                <strong>
                  {integer(estimate.totalUnits)} <small>{unitLabel}</small>
                </strong>
              </div>
              <small>
                {sameCurrency
                  ? `${primaryCurrency?.name || ''} ${integer(state.wallet[estimate.primaryCurrencyId] || 0)}`
                  : `直接 ${integer(estimate.directTicketUnits)} + 折算 ${integer(estimate.convertedUnits)}${
                      estimate.remainderPrimary > 0
                        ? `（余 ${integer(estimate.remainderPrimary)} ${primaryCurrency?.name || ''}）`
                        : ''
                    }`}
              </small>
            </div>
          )}

          <div className="wallet-editor-list">
            {primaryCurrency && (
              <div className="wallet-edit-row">
                <div className="wallet-edit-label">
                  <span style={{ color: primaryCurrency.color }}>{primaryCurrency.symbol}</span>
                  <span>{primaryCurrency.name}</span>
                </div>
                <input
                  type="number"
                  min={0}
                  aria-label={primaryCurrency.name}
                  value={state.wallet[primaryCurrency.id] || 0}
                  onChange={(e) => setWalletAmount(primaryCurrency.id, Number(e.target.value))}
                />
              </div>
            )}

            {!sameCurrency && ticketCurrency && (
              <div className="wallet-edit-row">
                <div className="wallet-edit-label">
                  <span style={{ color: ticketCurrency.color }}>{ticketCurrency.symbol}</span>
                  <span>{ticketCurrency.name}</span>
                </div>
                <input
                  type="number"
                  min={0}
                  aria-label={ticketCurrency.name}
                  value={state.wallet[ticketCurrency.id] || 0}
                  onChange={(e) => setWalletAmount(ticketCurrency.id, Number(e.target.value))}
                />
              </div>
            )}

            <div className="wallet-quick-topups">
              <button
                type="button"
                className="chip"
                onClick={() => {
                  const targetCid = sameCurrency ? estimate.primaryCurrencyId : estimate.ticketCurrencyId;
                  const addAmt = (pool.itemsPerUnit || 1) > 1 ? perUnitTickets : perUnitTickets * 10;
                  topUpWallet(targetCid, addAmt);
                }}
              >
                +{(pool.itemsPerUnit || 1) > 1 ? `1 ${unitLabel}` : `10 ${unitLabel}`}
              </button>
              <button
                type="button"
                className="chip"
                onClick={() => {
                  const targetCid = sameCurrency ? estimate.primaryCurrencyId : estimate.ticketCurrencyId;
                  const addAmt = (pool.itemsPerUnit || 1) > 1 ? perUnitTickets * 4 : perUnitTickets * 90;
                  topUpWallet(targetCid, addAmt);
                }}
              >
                +{(pool.itemsPerUnit || 1) > 1 ? `4 ${unitLabel}` : `90 ${unitLabel}`}
              </button>
              {primaryCurrency && !sameCurrency && (
                <button
                  type="button"
                  className="chip"
                  onClick={() => topUpWallet(primaryCurrency.id, perUnitPrimary * 10)}
                >
                  +{integer(perUnitPrimary * 10)} {primaryCurrency.name}
                </button>
              )}
            </div>
          </div>

          {!prefs.freeMode && activeRule && (
            <label className="popover-switch">
              <span>票券不足时自动用「{primaryCurrency?.name}」补票</span>
              <input
                type="checkbox"
                checked={prefs.autoConvert}
                onChange={(e) => updatePrefs({ autoConvert: e.target.checked })}
              />
            </label>
          )}

          {pack.exchangeRules.length > 0 && (
            <div className="popover-section">
              <div className="popover-section-title">手动兑换</div>
              {pack.exchangeRules.map((rule) => {
                const maxTimes = Math.floor((state.wallet[rule.from] || 0) / rule.fromAmount);
                return (
                  <div className="exchange-row" key={rule.id}>
                    <span>{rule.label}</span>
                    <div>
                      <button
                        type="button"
                        className="button ghost tiny"
                        disabled={maxTimes < 1}
                        onClick={() => notify(exchange(rule.id, 1).message)}
                      >
                        ×1
                      </button>
                      <button
                        type="button"
                        className="button ghost tiny"
                        disabled={maxTimes < 10}
                        onClick={() => notify(exchange(rule.id, 10).message)}
                      >
                        ×10
                      </button>
                      <button
                        type="button"
                        className="button ghost tiny"
                        disabled={maxTimes < 1}
                        onClick={() => notify(exchange(rule.id, maxTimes).message)}
                      >
                        全换
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {otherCurrencies.length > 0 && (
            <details className="popover-details">
              <summary>其他货币余额（{otherCurrencies.length}）</summary>
              <div className="wallet-editor-list" style={{ marginTop: 8 }}>
                {otherCurrencies.map((c) => (
                  <div className="wallet-edit-row" key={c.id}>
                    <div className="wallet-edit-label">
                      <span style={{ color: c.color }}>{c.symbol}</span>
                      <span>{c.name}</span>
                    </div>
                    <input
                      type="number"
                      min={0}
                      value={state.wallet[c.id] || 0}
                      onChange={(e) => setWalletAmount(c.id, Number(e.target.value))}
                    />
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
