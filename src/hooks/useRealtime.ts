"use client";

import { useEffect, useRef } from 'react';

/**
 * Lightweight PostgreSQL-compatible subscription hook.
 * Data mutations refresh directly through authenticated `/api/*` endpoints.
 */
export function useRealtime(
  table: string,
  filter: string,
  onEvent: (payload: { new: unknown; old: unknown }) => void
) {
  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;

  useEffect(() => {
    if (!table || !filter) return;
    // Reserved for optional SSE / WebSocket channel expansion in production.
    return () => {};
  }, [table, filter]);
}
