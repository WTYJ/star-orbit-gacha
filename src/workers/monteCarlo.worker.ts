import '../plugins/gameMechanics';
import {
  runComboMonteCarlo,
  runMonteCarlo,
  type ComboMonteCarloOptions,
  type MonteCarloOptions,
  type MonteCarloResult,
} from '../engine/analytics';
import type { BannerPack } from '../engine/types';

export type MonteCarloWorkerRequest =
  | { kind?: 'single'; pack: BannerPack; poolId: string; options: MonteCarloOptions }
  | { kind: 'combo'; pack: BannerPack; options: ComboMonteCarloOptions };

export type MonteCarloWorkerMessage =
  | { type: 'progress'; ratio: number; completed: number }
  | { type: 'done'; result: MonteCarloResult }
  | { type: 'error'; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<MonteCarloWorkerRequest>) => void) | null;
  postMessage: (message: MonteCarloWorkerMessage) => void;
};

scope.onmessage = (event) => {
  const payload = event.data;
  try {
    const onProgress = (ratio: number, completed: number) => {
      scope.postMessage({ type: 'progress', ratio, completed });
    };
    const result =
      payload.kind === 'combo'
        ? runComboMonteCarlo(payload.pack, payload.options, onProgress)
        : (() => {
            const pool = payload.pack.pools.find((p) => p.id === payload.poolId);
            if (!pool) throw new Error('未找到要模拟的卡池');
            return runMonteCarlo(payload.pack, pool, payload.options, onProgress);
          })();
    scope.postMessage({ type: 'done', result });
  } catch (error) {
    scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
