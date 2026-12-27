import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComboMonteCarloOptions, MonteCarloOptions, MonteCarloResult } from '../engine/analytics';
import type { BannerPack } from '../engine/types';
import type { MonteCarloWorkerMessage, MonteCarloWorkerRequest } from '../workers/monteCarlo.worker';

export function useMonteCarlo() {
  const workerRef = useRef<Worker | null>(null);
  const busyRef = useRef(false);
  const requestIdRef = useRef(0);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [completed, setCompleted] = useState(0);
  const [result, setResult] = useState<MonteCarloResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const destroyWorker = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    busyRef.current = false;
  }, []);

  const cancel = useCallback(() => {
    requestIdRef.current += 1;
    destroyWorker();
    setRunning(false);
  }, [destroyWorker]);

  useEffect(() => () => destroyWorker(), [destroyWorker]);

  const ensureWorker = useCallback((): Worker => {
    if (workerRef.current) return workerRef.current;
    const worker = new Worker(new URL('../workers/monteCarlo.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<MonteCarloWorkerMessage>) => {
      const data = event.data;
      if (data.requestId !== undefined && data.requestId !== requestIdRef.current) return;
      if (data.type === 'progress') {
        setProgress(data.ratio);
        setCompleted(data.completed);
      } else if (data.type === 'done') {
        busyRef.current = false;
        setResult(data.result);
        setProgress(1);
        setRunning(false);
      } else {
        busyRef.current = false;
        setError(data.message);
        setRunning(false);
      }
    };
    worker.onerror = (event) => {
      setError(event.message || '蒙特卡洛 Worker 运行异常');
      setRunning(false);
      destroyWorker();
    };
    workerRef.current = worker;
    return worker;
  }, [destroyWorker]);

  const dispatch = useCallback(
    (payload: MonteCarloWorkerRequest, keepPreviousResult = false) => {
      // 若上一轮重模拟仍在运行，立即终止以释放 CPU；若 Worker 已空闲则直接复用，免去重复加载模块开销
      if (busyRef.current) destroyWorker();
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      busyRef.current = true;

      setError(null);
      if (!keepPreviousResult) setResult(null);
      setProgress(0);
      setCompleted(0);
      setRunning(true);

      const worker = ensureWorker();
      worker.postMessage({ ...payload, requestId });
    },
    [destroyWorker, ensureWorker],
  );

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
