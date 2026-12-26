import { useEffect, useState } from 'react';

export function PluginOptionsEditor({
  pluginId,
  value,
  onChange,
}: {
  pluginId: string;
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}) {
  const [text, setText] = useState(() => JSON.stringify(value));
  const [bad, setBad] = useState(false);

  useEffect(() => {
    setText(JSON.stringify(value));
    setBad(false);
  }, [value]);

  // 为常见内置插件提供可视化数字表单，参数键与引擎插件 100% 一致
  if (pluginId === 'capturing-radiance') {
    const streak = typeof value.consecutiveDelayedCycles === 'number' ? value.consecutiveDelayedCycles : 3;
    const chance = typeof value.randomChance === 'number' ? value.randomChance : 0;
    return (
      <div className="field-grid-2">
        <label className="field-block">
          <span>连歪几次后下次小保底必触发明光</span>
          <input
            type="number"
            min={1}
            max={10}
            value={streak}
            onChange={(e) =>
              onChange({ ...value, consecutiveDelayedCycles: Math.max(1, Number(e.target.value) || 1) })
            }
          />
        </label>
        <label className="field-block">
          <span>每次小保底随机触发明光概率（%）</span>
          <input
            type="number"
            step="0.1"
            min={0}
            max={100}
            value={Number((chance * 100).toFixed(2))}
            onChange={(e) =>
              onChange({ ...value, randomChance: Math.min(1, Math.max(0, (Number(e.target.value) || 0) / 100)) })
            }
          />
        </label>
      </div>
    );
  }

  if (pluginId === 'ak-selector-pity') {
    const atCount = typeof value.atCount === 'number' ? value.atCount : 150;
    return (
      <label className="field-block">
        <span>连续多少抽未出 UP 后，下一只高星必为 UP</span>
        <input
          type="number"
          min={1}
          max={1000}
          value={atCount}
          onChange={(e) => onChange({ ...value, atCount: Math.max(1, Number(e.target.value) || 150) })}
        />
      </label>
    );
  }

  if (pluginId === 'ef-headhunt-guarantees') {
    const upLimit = typeof value.upLimit === 'number' ? value.upLimit : 120;
    return (
      <label className="field-block">
        <span>多少抽触发首次 UP 大保底（默认 120，每池/系列限一次）</span>
        <input
          type="number"
          min={1}
          max={1000}
          value={upLimit}
          onChange={(e) => onChange({ ...value, upLimit: Math.max(1, Number(e.target.value) || 120) })}
        />
      </label>
    );
  }

  if (pluginId === 'sp-non-reset-pity') {
    const hardLimit = typeof value.hardLimit === 'number' ? value.hardLimit : 100;
    const softStartAt = typeof value.softStartAt === 'number' ? value.softStartAt : 66;
    const penult = typeof value.penultimateRate === 'number' ? value.penultimateRate : 0.3;
    const exponent = typeof value.exponent === 'number' ? value.exponent : 2.0;
    return (
      <div className="field-grid-2">
        <label className="field-block">
          <span>限定硬保底抽数</span>
          <input
            type="number"
            min={2}
            max={500}
            value={hardLimit}
            onChange={(e) => onChange({ ...value, hardLimit: Math.max(2, Number(e.target.value) || 100) })}
          />
        </label>
        <label className="field-block">
          <span>软保底递增起始抽</span>
          <input
            type="number"
            min={1}
            max={hardLimit - 1}
            value={softStartAt}
            onChange={(e) => onChange({ ...value, softStartAt: Math.max(1, Number(e.target.value) || 66) })}
          />
        </label>
        <label className="field-block">
          <span>硬保底前一抽限定概率（%）</span>
          <input
            type="number"
            step="0.5"
            min={0.4}
            max={100}
            value={Number((penult * 100).toFixed(2))}
            onChange={(e) =>
              onChange({ ...value, penultimateRate: Math.min(1, Math.max(0.004, (Number(e.target.value) || 30) / 100)) })
            }
          />
        </label>
        <label className="field-block">
          <span>递增曲线指数（1=线性，2=二次递增）</span>
          <input
            type="number"
            step="0.1"
            min={0.2}
            max={5}
            value={exponent}
            onChange={(e) => onChange({ ...value, exponent: Math.min(5, Math.max(0.2, Number(e.target.value) || 2)) })}
          />
        </label>
      </div>
    );
  }

  if (pluginId === 'nte-board-pity') {
    const hardLimit = typeof value.hardLimit === 'number' ? value.hardLimit : 90;
    const transformAt = typeof value.transformAt === 'number' ? value.transformAt : 71;
    const baseRate = typeof value.baseRate === 'number' ? value.baseRate : 0.0099;
    const transformRate = typeof value.transformRate === 'number' ? value.transformRate : 0.1959;
    return (
      <div className="field-grid-2">
        <label className="field-block">
          <span>硬保底抽数</span>
          <input
            type="number"
            min={2}
            max={500}
            value={hardLimit}
            onChange={(e) => onChange({ ...value, hardLimit: Math.max(2, Number(e.target.value) || 90) })}
          />
        </label>
        <label className="field-block">
          <span>触发变格棋盘起始抽</span>
          <input
            type="number"
            min={2}
            max={hardLimit}
            value={transformAt}
            onChange={(e) => onChange({ ...value, transformAt: Math.max(2, Number(e.target.value) || 71) })}
          />
        </label>
        <label className="field-block">
          <span>基准棋盘 S 级单抽概率（%）</span>
          <input
            type="number"
            step="0.01"
            min={0.01}
            max={100}
            value={Number((baseRate * 100).toFixed(2))}
            onChange={(e) =>
              onChange({ ...value, baseRate: Math.min(1, Math.max(0.0001, (Number(e.target.value) || 0.99) / 100)) })
            }
          />
        </label>
        <label className="field-block">
          <span>变格棋盘 S 级单抽概率（%）</span>
          <input
            type="number"
            step="0.1"
            min={0.1}
            max={100}
            value={Number((transformRate * 100).toFixed(2))}
            onChange={(e) =>
              onChange({ ...value, transformRate: Math.min(1, Math.max(0.001, (Number(e.target.value) || 19.59) / 100)) })
            }
          />
        </label>
      </div>
    );
  }

  if (pluginId === 'nte-arc-research') {
    const sHardLimit = typeof value.sHardLimit === 'number' ? value.sHardLimit : 60;
    const upHardLimit = typeof value.upHardLimit === 'number' ? value.upHardLimit : 80;
    const upChance = typeof value.upChance === 'number' ? value.upChance : 0.25;
    return (
      <div className="field-grid-2">
        <label className="field-block">
          <span>S 级弧盘小保底抽数</span>
          <input
            type="number"
            min={10}
            max={500}
            value={sHardLimit}
            onChange={(e) => onChange({ ...value, sHardLimit: Math.max(10, Number(e.target.value) || 60) })}
          />
        </label>
        <label className="field-block">
          <span>当期限定弧盘大保底抽数</span>
          <input
            type="number"
            min={sHardLimit}
            max={500}
            value={upHardLimit}
            onChange={(e) => onChange({ ...value, upHardLimit: Math.max(sHardLimit, Number(e.target.value) || 80) })}
          />
        </label>
        <label className="field-block">
          <span>出 S 弧盘时当期 UP 占比（%）</span>
          <input
            type="number"
            step="1"
            min={1}
            max={100}
            value={Number((upChance * 100).toFixed(1))}
            onChange={(e) =>
              onChange({ ...value, upChance: Math.min(1, Math.max(0.01, (Number(e.target.value) || 25) / 100)) })
            }
          />
        </label>
      </div>
    );
  }

  return (
    <div className="plugin-options-editor">
      <input
        value={text}
        className={bad ? 'invalid-input' : ''}
        onChange={(e) => {
          setText(e.target.value);
          try {
            const parsed = JSON.parse(e.target.value);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
            setBad(false);
            onChange(parsed);
          } catch {
            setBad(true);
          }
        }}
      />
      {bad && <small className="field-error">请输入合法 JSON 对象</small>}
    </div>
  );
}
