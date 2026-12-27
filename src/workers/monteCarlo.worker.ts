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
  | { requestId?: number; kind?: 'single'; pack: BannerPack; poolId: string; options: MonteCarloOptions }
  | { requestId?: number; kind: 'combo'; pack: BannerPack; options: ComboMonteCarloOptions };

export type MonteCarloWorkerMessage =
  | { requestId?: number; type: 'progress'; ratio: number; completed: number }
  | { requestId?: number; type: 'done'; result: MonteCarloResult }
  | { requestId?: number; type: 'error'; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<MonteCarloWorkerRequest>) => void) | null;
  postMessage: (message: MonteCarloWorkerMessage) => void;
};

scope.onmessage = (event) => {
  const payload = event.data;
  const requestId = payload.requestId;
  try {
    const onProgress = (ratio: number, completed: number) => {
      scope.postMessage({ requestId, type: 'progress', ratio, completed });
    };
    const result =
      payload.kind === 'combo'
        ? runComboMonteCarlo(payload.pack, payload.options, onProgress)
        : (() => {
            const pool = payload.pack.pools.find((p) => p.id === payload.poolId);
            if (!pool) throw new Error('未找到要模拟的卡池');
            return runMonteCarlo(payload.pack, pool, payload.options, onProgress);
          })();
    scope.postMessage({ requestId, type: 'done', result });
  } catch (error) {
    scope.postMessage({
      requestId,
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
