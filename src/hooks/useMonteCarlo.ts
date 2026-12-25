import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComboMonteCarloOptions, MonteCarloOptions, MonteCarloResult } from '../engine/analytics';
import type { BannerPack } from '../engine/types';
import type { MonteCarloWorkerMessage, MonteCarloWorkerRequest } from '../workers/monteCarlo.worker';

export function useMonteCarlo() {
  const workerRef = useRef<Worker | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [completed, setCompleted] = useState(0);
  const [result, setResult] = useState<MonteCarloResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cancel = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setRunning(false);
  }, []);

  useEffect(() => () => workerRef.current?.terminate(), []);

  const dispatch = useCallback((payload: MonteCarloWorkerRequest, keepPreviousResult = false) => {
    workerRef.current?.terminate();
    setError(null);
    if (!keepPreviousResult) setResult(null);
    setProgress(0);
    setCompleted(0);
    setRunning(true);

    const worker = new Worker(new URL('../workers/monteCarlo.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<MonteCarloWorkerMessage>) => {
      const data = event.data;
      if (data.type === 'progress') {
        setProgress(data.ratio);
        setCompleted(data.completed);
      } else if (data.type === 'done') {
        setResult(data.result);
        setProgress(1);
        setRunning(false);
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      } else {
        setError(data.message);
        setRunning(false);
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      }
    };
    worker.onerror = (event) => {
      setError(event.message || '蒙特卡洛 Worker 运行异常');
      setRunning(false);
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };
    worker.postMessage(payload);
  }, []);

  const run = useCallback(
    (pack: BannerPack, poolId: string, options: MonteCarloOptions, keepPreviousResult = false) => {
      dispatch({ kind: 'single', pack, poolId, options }, keepPreviousResult);
    },
    [dispatch],
  );

  const runCombo = useCallback(
    (pack: BannerPack, options: ComboMonteCarloOptions, keepPreviousResult = false) => {
      dispatch({ kind: 'combo', pack, options }, keepPreviousResult);
    },
    [dispatch],
  );

  return { running, progress, completed, result, error, run, runCombo, cancel };
}
