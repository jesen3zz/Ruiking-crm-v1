import { useEffect, useRef } from 'react';
import { API_BASE_URL } from '@/config/serverApiConfig';
import { getAuthHeaders } from '@/request/tradeApi';

export interface TradeRealtimeEvent {
  type: 'connected' | 'trade_event';
  module?: string;
  action?: string;
  title?: string;
  detail?: string;
  targetId?: string;
  piId?: string;
  targetLabel?: string;
  link?: string;
  level?: 'info' | 'success' | 'warning' | 'error';
  operatorId?: string;
  operatorName?: string;
  operatorRole?: string;
  silent?: boolean;
  timestamp?: string;
}

type Listener = (event: TradeRealtimeEvent) => void;

const listeners = new Set<Listener>();
let abortController: AbortController | null = null;
let reconnectTimer: number | null = null;
let isRunning = false;

function dispatch(event: TradeRealtimeEvent) {
  for (const fn of listeners) {
    try {
      fn(event);
    } catch {
      // ignore subscriber errors
    }
  }
}

async function connectLoop() {
  if (!isRunning) return;
  const headers = getAuthHeaders();
  if (!headers['Authorization']) {
    reconnectTimer = window.setTimeout(connectLoop, 3000);
    return;
  }

  abortController = new AbortController();
  try {
    const res = await fetch(`${API_BASE_URL}events/stream`, {
      method: 'GET',
      headers: {
        ...headers,
        Accept: 'text/event-stream',
      },
      credentials: 'include',
      signal: abortController.signal,
    });

    if (!res.ok || !res.body) {
      throw new Error(`SSE HTTP ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (isRunning) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split(/\r?\n\r?\n/);
      buffer = chunks.pop() || '';

      for (const chunk of chunks) {
        const lines = chunk.split(/\r?\n/);
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const parsed = JSON.parse(jsonStr) as TradeRealtimeEvent;
            dispatch(parsed);
          } catch {
            // ignore malformed JSON
          }
        }
      }
    }
  } catch {
    // Reconnect silently unless stopped
  }

  if (isRunning) {
    reconnectTimer = window.setTimeout(connectLoop, 3000);
  }
}

export function startTradeRealtime() {
  if (isRunning) return;
  isRunning = true;
  connectLoop();
}

export function stopTradeRealtime() {
  isRunning = false;
  if (reconnectTimer !== null) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (abortController) {
    abortController.abort();
    abortController = null;
  }
}

export function subscribeTradeRealtime(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Subscribe a page/component to automatically re-fetch whenever a real-time
 * event arrives for any of the specified modules (or '*' for all modules).
 */
export function useRealtimeRefresh(modules: string[], onRefresh: () => void) {
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;
  const modulesKey = modules.join(',');

  useEffect(() => {
    const allowed = new Set(modulesKey.split(',').filter(Boolean));
    let debounceTimer: number | null = null;

    const unsubscribe = subscribeTradeRealtime((event) => {
      if (event.type !== 'trade_event') return;
      if (allowed.has('*') || (event.module && allowed.has(event.module))) {
        if (debounceTimer !== null) window.clearTimeout(debounceTimer);
        debounceTimer = window.setTimeout(() => {
          refreshRef.current();
        }, 250);
      }
    });

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      unsubscribe();
    };
  }, [modulesKey]);
}
