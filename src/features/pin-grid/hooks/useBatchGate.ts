// src/features/pin-grid/hooks/useBatchGate.ts
import { useReducer, useEffect, useRef, useCallback, useMemo } from 'react';
import { getProfile, type Profile } from '@/perf/netProfile';
import { schedulePhoto, CANCELLED } from '@/perf/imageScheduler';
import { reportBatchReveal } from '@/perf/metrics';
import { isImageWarmed, markImageWarmed } from '@/hooks/useCohesiveImageGroup';
import type { PinItem, PinStatus, RevealReason, BatchInfo } from '../model/types';

export const PHOTO_TIMEOUT_MS = 12000;
export const DEFAULT_BATCH_SIZE = 10;

// Tighter, crisp synchronized reveal windows so batches appear together without stalling
export const GATE_DEADLINES: Record<Profile, { soft: number; hard: number }> = {
  high: { soft: 1200, hard: 2400 },
  mid: { soft: 1600, hard: 3400 },
  low: { soft: 2200, hard: 4800 },
};

interface GateState {
  pinStatus: Record<string, PinStatus>;
  revealedPins: Set<string>;
  stragglerPins: Set<string>;
  batches: Record<number, BatchInfo>;
  retryCounts: Record<string, number>;
}

type GateAction =
  | { type: 'SYNC_BATCH'; batchIndex: number; pinIds: string[]; preReadyIds: string[]; startTime: number }
  | { type: 'SET_PIN_STATUS'; pinId: string; status: PinStatus; isStraggler?: boolean }
  | { type: 'REVEAL_BATCH'; batchIndex: number; readyPinIds: string[]; reason: RevealReason; ms: number }
  | { type: 'RECORD_RETRY'; pinId: string };

function gateReducer(state: GateState, action: GateAction): GateState {
  switch (action.type) {
    case 'SYNC_BATCH': {
      const { batchIndex, pinIds, preReadyIds, startTime } = action;
      const existing = state.batches[batchIndex];
      const existingSame =
        existing &&
        existing.pinIds.length === pinIds.length &&
        existing.pinIds.every((id, i) => id === pinIds[i]);
      if (existingSame) return state;

      const nextStatus = { ...state.pinStatus };
      const nextRevealed = new Set(state.revealedPins);
      const preReadySet = new Set(preReadyIds);

      for (const id of pinIds) {
        if (preReadySet.has(id)) {
          nextStatus[id] = 'ready';
        } else if (!nextStatus[id]) {
          nextStatus[id] = 'pending';
        }
      }

      const allAlreadyReady =
        pinIds.length > 0 && pinIds.every((id) => nextStatus[id] === 'ready');

      if (allAlreadyReady) {
        for (const id of pinIds) {
          nextRevealed.add(id);
        }
      }

      return {
        ...state,
        pinStatus: nextStatus,
        revealedPins: nextRevealed,
        batches: {
          ...state.batches,
          [batchIndex]: {
            batchIndex,
            pinIds,
            startTime,
            revealed: allAlreadyReady,
            reason: allAlreadyReady ? 'all' : undefined,
          },
        },
      };
    }

    case 'SET_PIN_STATUS': {
      const { pinId, status, isStraggler } = action;
      if (state.pinStatus[pinId] === status && (!isStraggler || state.revealedPins.has(pinId))) {
        return state;
      }

      const nextStatus = { ...state.pinStatus, [pinId]: status };
      const nextRevealed = new Set(state.revealedPins);
      const nextStragglers = new Set(state.stragglerPins);

      if (status === 'ready' && isStraggler) {
        nextRevealed.add(pinId);
        nextStragglers.add(pinId);
      }

      return {
        ...state,
        pinStatus: nextStatus,
        revealedPins: nextRevealed,
        stragglerPins: nextStragglers,
      };
    }

    case 'REVEAL_BATCH': {
      const { batchIndex, readyPinIds, reason } = action;
      const batch = state.batches[batchIndex];
      if (!batch || batch.revealed) return state;

      const nextRevealed = new Set(state.revealedPins);
      for (const id of readyPinIds) {
        nextRevealed.add(id);
      }

      return {
        ...state,
        revealedPins: nextRevealed,
        batches: {
          ...state.batches,
          [batchIndex]: {
            ...batch,
            revealed: true,
            reason,
          },
        },
      };
    }

    case 'RECORD_RETRY': {
      return {
        ...state,
        retryCounts: {
          ...state.retryCounts,
          [action.pinId]: (state.retryCounts[action.pinId] || 0) + 1,
        },
      };
    }

    default:
      return state;
  }
}

export interface UseBatchGateOptions {
  batchSize?: number;
  onFail?: 'placeholder' | 'hide';
}

export function useBatchGate(pins: PinItem[], options: UseBatchGateOptions = {}) {
  const { batchSize = DEFAULT_BATCH_SIZE } = options;

  const [state, dispatch] = useReducer(gateReducer, {
    pinStatus: {},
    revealedPins: new Set<string>(),
    stragglerPins: new Set<string>(),
    batches: {},
    retryCounts: {},
  });

  const stateRef = useRef(state);
  stateRef.current = state;

  const pinMap = useMemo(() => {
    const map = new Map<string, PinItem>();
    for (const p of pins) map.set(p.id, p);
    return map;
  }, [pins]);

  // Group pins into cohesive batches
  const batchList = useMemo(() => {
    const list: PinItem[][] = [];
    for (let i = 0; i < pins.length; i += batchSize) {
      list.push(pins.slice(i, i + batchSize));
    }
    return list;
  }, [pins, batchSize]);

  const timersRef = useRef<Map<number, NodeJS.Timeout[]>>(new Map());
  const inFlightPinsRef = useRef<Set<string>>(new Set());

  const loadPinPhoto = useCallback((pin: PinItem, priority: 1 | 2 = 2) => {
    const pinId = pin.id;
    if (!pin.photo || isImageWarmed(pin.photo)) {
      if (pin.photo) markImageWarmed(pin.photo);
      const isStraggler = Object.values(stateRef.current.batches).some(
        (b) => b.pinIds.includes(pinId) && b.revealed
      );
      dispatch({ type: 'SET_PIN_STATUS', pinId, status: 'ready', isStraggler });
      return;
    }

    if (inFlightPinsRef.current.has(pinId)) return;
    inFlightPinsRef.current.add(pinId);

    let timeoutId: NodeJS.Timeout | null = null;
    let settled = false;

    timeoutId = setTimeout(() => {
      if (!settled) {
        settled = true;
        inFlightPinsRef.current.delete(pinId);
        dispatch({ type: 'SET_PIN_STATUS', pinId, status: 'failed' });
      }
    }, PHOTO_TIMEOUT_MS);

    schedulePhoto(pin.photo, { priority, scope: 'pins' })
      .then(() => {
        if (!settled) {
          settled = true;
          inFlightPinsRef.current.delete(pinId);
          if (timeoutId) clearTimeout(timeoutId);
          markImageWarmed(pin.photo);

          const currentBatches = stateRef.current.batches;
          let isStraggler = false;
          for (const b of Object.values(currentBatches)) {
            if (b.pinIds.includes(pinId) && b.revealed) {
              isStraggler = true;
              break;
            }
          }

          dispatch({ type: 'SET_PIN_STATUS', pinId, status: 'ready', isStraggler });
        }
      })
      .catch((err: Error) => {
        if (!settled && err.message !== CANCELLED) {
          settled = true;
          inFlightPinsRef.current.delete(pinId);
          if (timeoutId) clearTimeout(timeoutId);
          dispatch({ type: 'SET_PIN_STATUS', pinId, status: 'failed' });

          const count = stateRef.current.retryCounts[pinId] || 0;
          if (count < 2) {
            const delay = count === 0 ? 1500 : 4000;
            setTimeout(() => {
              dispatch({ type: 'RECORD_RETRY', pinId });
              loadPinPhoto(pin, 2);
            }, delay);
          }
        }
      });
  }, []);

  const retry = useCallback(
    (pinId: string) => {
      const pin = pinMap.get(pinId);
      if (!pin) return;
      inFlightPinsRef.current.delete(pinId);
      dispatch({ type: 'RECORD_RETRY', pinId });
      dispatch({ type: 'SET_PIN_STATUS', pinId, status: 'pending' });
      loadPinPhoto(pin, 1);
    },
    [pinMap, loadPinPhoto]
  );

  const triggerReveal = useCallback((batchIndex: number, reason: RevealReason) => {
    const batch = stateRef.current.batches[batchIndex];
    if (!batch || batch.revealed) return;

    const duration = performance.now() - batch.startTime;
    const readyPinIds: string[] = [];
    let readyCount = 0;
    let failedCount = 0;

    for (const id of batch.pinIds) {
      const s = stateRef.current.pinStatus[id];
      if (s === 'ready') {
        readyPinIds.push(id);
        readyCount++;
      } else if (s === 'failed') {
        failedCount++;
      } else if (reason === 'hard') {
        // On hard deadline, reveal remaining pending pins too so nothing stays permanently hidden
        readyPinIds.push(id);
      }
    }

    requestAnimationFrame(() => {
      dispatch({
        type: 'REVEAL_BATCH',
        batchIndex,
        readyPinIds,
        reason,
        ms: duration,
      });

      reportBatchReveal({
        ms: Math.round(duration),
        pins: batch.pinIds.length,
        readyAtReveal: readyCount,
        failed: failedCount,
        reason,
      });
    });

    const existingTimers = timersRef.current.get(batchIndex);
    if (existingTimers) {
      existingTimers.forEach(clearTimeout);
      timersRef.current.delete(batchIndex);
    }
  }, []);

  // Initialize and re-sync batches whenever pins change (including filter/sort updates)
  useEffect(() => {
    const profile = getProfile();
    const deadlines = GATE_DEADLINES[profile];

    batchList.forEach((batchPins, batchIndex) => {
      const pinIds = batchPins.map((p) => p.id);
      const existing = stateRef.current.batches[batchIndex];
      const existingSame =
        existing &&
        existing.pinIds.length === pinIds.length &&
        existing.pinIds.every((id, i) => id === pinIds[i]);

      if (!existingSame) {
        const preReadyIds = batchPins
          .filter((p) => !p.photo || isImageWarmed(p.photo) || stateRef.current.pinStatus[p.id] === 'ready')
          .map((p) => p.id);

        const startTime = performance.now();
        dispatch({ type: 'SYNC_BATCH', batchIndex, pinIds, preReadyIds, startTime });

        // Clear any stale timers for this batch slot
        const oldTimers = timersRef.current.get(batchIndex);
        if (oldTimers) {
          oldTimers.forEach(clearTimeout);
          timersRef.current.delete(batchIndex);
        }

        const allPreReady = pinIds.length > 0 && preReadyIds.length === pinIds.length;
        if (!allPreReady) {
          const priority: 1 | 2 = batchIndex === 0 ? 1 : 2;
          batchPins.forEach((pin) => {
            if (!preReadyIds.includes(pin.id)) {
              loadPinPhoto(pin, priority);
            }
          });

          const softTimer = setTimeout(() => {
            const currentBatch = stateRef.current.batches[batchIndex];
            if (currentBatch && !currentBatch.revealed) {
              const readyCount = currentBatch.pinIds.filter(
                (id) => stateRef.current.pinStatus[id] === 'ready'
              ).length;
              const threshold = Math.ceil(0.75 * currentBatch.pinIds.length);
              if (readyCount >= threshold) {
                triggerReveal(batchIndex, 'soft');
              }
            }
          }, deadlines.soft);

          const hardTimer = setTimeout(() => {
            const currentBatch = stateRef.current.batches[batchIndex];
            if (currentBatch && !currentBatch.revealed) {
              triggerReveal(batchIndex, 'hard');
            }
          }, deadlines.hard);

          timersRef.current.set(batchIndex, [softTimer, hardTimer]);
        }
      }
    });
  }, [batchList, loadPinPhoto, triggerReveal]);

  // Rule A: All pins in a batch settled -> reveal batch simultaneously
  useEffect(() => {
    Object.values(state.batches).forEach((batch) => {
      if (!batch.revealed) {
        const allSettled = batch.pinIds.every((id) => {
          const s = state.pinStatus[id];
          return s === 'ready' || s === 'failed';
        });

        if (allSettled && batch.pinIds.length > 0) {
          triggerReveal(batch.batchIndex, 'all');
        }
      }
    });
  }, [state.pinStatus, state.batches, triggerReveal]);

  useEffect(() => {
    const timerMap = timersRef.current;
    return () => {
      timerMap.forEach((timers) => timers.forEach(clearTimeout));
      timerMap.clear();
    };
  }, []);

  const isBatchLoading = useMemo(() => {
    return batchList.some((_, idx) => {
      const b = state.batches[idx];
      return !b || !b.revealed;
    });
  }, [batchList, state.batches]);

  const isInitialBatchPending = useMemo(() => {
    if (pins.length === 0) return false;
    const firstBatch = state.batches[0];
    return !firstBatch || !firstBatch.revealed;
  }, [pins.length, state.batches]);

  return {
    pinStatus: state.pinStatus,
    revealedPins: state.revealedPins,
    stragglerPins: state.stragglerPins,
    batches: state.batches,
    isBatchLoading,
    isInitialBatchPending,
    retry,
  };
}
