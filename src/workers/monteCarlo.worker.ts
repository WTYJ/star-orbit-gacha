import '../plugins/gameMechanics';
import { runMonteCarlo, type MonteCarloOptions, type MonteCarloResult } from '../engine/analytics';
import type { BannerPack } from '../engine/types';

export interface MonteCarloWorkerRequest {
  pack: BannerPack;
  poolId: string;
  options: MonteCarloOptions;
}

export type MonteCarloWorkerMessage =
  | { type: 'progress'; ratio: number; completed: number }
  | { type: 'done'; result: MonteCarloResult }
  | { type: 'error'; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<MonteCarloWorkerRequest>) => void) | null;
  postMessage: (message: MonteCarloWorkerMessage) => void;
};

scope.onmessage = (event) => {
  const { pack, poolId, options } = event.data;
  try {
    const pool = pack.pools.find((p) => p.id === poolId);
    if (!pool) throw new Error('未找到要模拟的卡池');
    const result = runMonteCarlo(pack, pool, options, (ratio, completed) => {
      scope.postMessage({ type: 'progress', ratio, completed });
    });
    scope.postMessage({ type: 'done', result });
  } catch (error) {
    scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
