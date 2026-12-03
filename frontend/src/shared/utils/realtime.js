import { useEffect, useRef } from 'react';
import { API_BASE_URL } from './constants';

const SCOPE_CONFIG = {
  admin: {
    accessKey: 'adminToken',
    refreshKey: 'adminRefreshToken',
    refreshUrl: '/admin/auth/refresh',
  },
  vendor: {
    accessKey: 'vendor-token',
    refreshKey: 'vendor-refresh-token',
    refreshUrl: '/vendor/auth/refresh',
  },
  delivery: {
    accessKey: 'delivery-token',
    refreshKey: 'delivery-refresh-token',
    refreshUrl: '/delivery/auth/refresh',
  },
  user: {
    accessKey: 'token',
    refreshKey: 'refresh-token',
    refreshUrl: '/user/auth/refresh',
  },
};

const activeChannels = new Map();
const refreshPromises = new Map();

const refreshScopeToken = async (scope) => {
  const cfg = SCOPE_CONFIG[scope];
  if (!cfg || typeof window === 'undefined') return null;
  const refreshToken = window.localStorage.getItem(cfg.refreshKey);
  if (!refreshToken) return null;

  if (refreshPromises.has(scope)) {
    return refreshPromises.get(scope);
  }

  const job = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}${cfg.refreshUrl}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) return null;
      const body = await res.json().catch(() => null);
      const nextAccess = body?.data?.accessToken || body?.accessToken;
      const nextRefresh = body?.data?.refreshToken || body?.refreshToken;
      if (nextAccess) window.localStorage.setItem(cfg.accessKey, nextAccess);
      if (nextRefresh) window.localStorage.setItem(cfg.refreshKey, nextRefresh);
      return nextAccess || null;
    } catch {
      return null;
    } finally {
      refreshPromises.delete(scope);
    }
  })();

  refreshPromises.set(scope, job);
  return job;
};

const parseSseBlock = (block) => {
  const lines = block.split(/\r?\n/);
  let eventName = 'message';
  const dataLines = [];
  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  if (!dataLines.length) return null;
  const raw = dataLines.join('\n');
  let payload = {};
  try {
    payload = JSON.parse(raw);
  } catch {
    payload = { raw };
  }
  return { eventName, payload };
};

const startChannelLoop = (key, descriptor) => {
  let backoffMs = 1000;

  const pump = async () => {
    while (!descriptor.stopped) {
      let url = '';
      const headers = { Accept: 'text/event-stream' };

      if (descriptor.kind === 'auth') {
        const cfg = SCOPE_CONFIG[descriptor.scope];
        const token = typeof window !== 'undefined' ? window.localStorage.getItem(cfg?.accessKey) : null;
        if (!token) {
          await new Promise((r) => setTimeout(r, 2500));
          continue;
        }
        url = `${API_BASE_URL}/realtime/stream`;
        headers.Authorization = `Bearer ${token}`;
      } else {
        url = `${API_BASE_URL}/realtime/track/${encodeURIComponent(descriptor.orderId)}`;
      }

      const controller = new AbortController();
      descriptor.abortController = controller;

      try {
        const response = await fetch(url, {
          method: 'GET',
          headers,
          cache: 'no-store',
          signal: controller.signal,
        });

        if (response.status === 401 && descriptor.kind === 'auth') {
          await refreshScopeToken(descriptor.scope);
          await new Promise((r) => setTimeout(r, backoffMs));
          backoffMs = Math.min(backoffMs * 2, 15000);
          continue;
        }

        if (!response.ok || !response.body) {
          await new Promise((r) => setTimeout(r, backoffMs));
          backoffMs = Math.min(backoffMs * 2, 15000);
          continue;
        }

        backoffMs = 1000;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!descriptor.stopped) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const parts = buffer.split(/\r?\n\r?\n/);
          buffer = parts.pop() || '';
          for (const block of parts) {
            const parsed = parseSseBlock(block);
            if (!parsed || parsed.eventName === 'connected') continue;
            const envelope = {
              eventName: parsed.eventName,
              ...(parsed.payload && typeof parsed.payload === 'object' ? parsed.payload : {}),
            };
            for (const fn of [...descriptor.listeners]) {
              try {
                fn(envelope);
              } catch {
                // Keep stream alive if one subscriber throws.
              }
            }
          }
        }
      } catch (err) {
        if (descriptor.stopped || err?.name === 'AbortError') break;
      }

      if (!descriptor.stopped) {
        await new Promise((r) => setTimeout(r, backoffMs));
        backoffMs = Math.min(backoffMs * 2, 15000);
      }
    }
  };

  pump();
};

export const subscribeRealtime = (scope, listener) => {
  if (typeof window === 'undefined' || !SCOPE_CONFIG[scope] || typeof listener !== 'function') {
    return () => {};
  }
  const key = `auth:${scope}`;
  let descriptor = activeChannels.get(key);
  if (!descriptor) {
    descriptor = {
      kind: 'auth',
      scope,
      listeners: new Set(),
      stopped: false,
      abortController: null,
    };
    activeChannels.set(key, descriptor);
    startChannelLoop(key, descriptor);
  }
  descriptor.listeners.add(listener);

  return () => {
    descriptor.listeners.delete(listener);
    if (descriptor.listeners.size === 0) {
      descriptor.stopped = true;
      descriptor.abortController?.abort();
      activeChannels.delete(key);
    }
  };
};

export const subscribePublicOrderTracking = (orderId, listener) => {
  const cleanId = String(orderId || '').trim();
  if (typeof window === 'undefined' || !cleanId || typeof listener !== 'function') {
    return () => {};
  }
  const key = `track:${cleanId}`;
  let descriptor = activeChannels.get(key);
  if (!descriptor) {
    descriptor = {
      kind: 'track',
      orderId: cleanId,
      listeners: new Set(),
      stopped: false,
      abortController: null,
    };
    activeChannels.set(key, descriptor);
    startChannelLoop(key, descriptor);
  }
  descriptor.listeners.add(listener);

  return () => {
    descriptor.listeners.delete(listener);
    if (descriptor.listeners.size === 0) {
      descriptor.stopped = true;
      descriptor.abortController?.abort();
      activeChannels.delete(key);
    }
  };
};

export const matchesRealtimeOrder = (event, idOrOrder) => {
  if (!event) return true;
  if (event.eventName === 'cash:update') return true;
  const target =
    typeof idOrOrder === 'object' && idOrOrder !== null
      ? [idOrOrder.orderId, idOrOrder.id, idOrOrder._id]
      : [idOrOrder];
  const targetSet = new Set(target.map((v) => String(v || '').trim()).filter(Boolean));
  if (targetSet.size === 0) return true;
  const evtOrderId = String(event.orderId || '').trim();
  const evtOrderRef = String(event.orderRef || '').trim();
  return targetSet.has(evtOrderId) || targetSet.has(evtOrderRef);
};

export const matchesRealtimeReturn = (event, returnIdOrObj) => {
  if (!event) return true;
  const target =
    typeof returnIdOrObj === 'object' && returnIdOrObj !== null
      ? [returnIdOrObj._id, returnIdOrObj.id]
      : [returnIdOrObj];
  const targetSet = new Set(target.map((v) => String(v || '').trim()).filter(Boolean));
  if (targetSet.size === 0) return true;
  return targetSet.has(String(event.returnId || '').trim());
};

/**
 * Subscribe to authenticated realtime SSE events (`order:update`, `return:update`, `cash:update`)
 * for an auth scope (`'user' | 'vendor' | 'delivery' | 'admin'`).
 */
export const useRealtimeStream = (scope, onEvent, { enabled = true, events = null } = {}) => {
  const handlerRef = useRef(onEvent);
  const eventsRef = useRef(events);

  useEffect(() => {
    handlerRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    eventsRef.current = events;
  }, [events]);

  useEffect(() => {
    if (!enabled || !scope) return undefined;
    let debounceTimer = null;
    const pendingEvents = new Map();

    const unsub = subscribeRealtime(scope, (evt) => {
      const allowed = eventsRef.current;
      if (Array.isArray(allowed) && allowed.length > 0 && !allowed.includes(evt.eventName)) {
        return;
      }
      const key = `${evt.eventName || 'update'}:${evt.orderId || ''}:${evt.returnId || ''}`;
      pendingEvents.set(key, evt);
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        const batch = [...pendingEvents.values()];
        pendingEvents.clear();
        for (const item of batch) {
          handlerRef.current?.(item);
        }
      }, 120);
    });

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      pendingEvents.clear();
      unsub();
    };
  }, [scope, enabled]);
};

export const usePublicOrderTrackingStream = (orderId, onEvent, enabled = true) => {
  const handlerRef = useRef(onEvent);

  useEffect(() => {
    handlerRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!enabled || !orderId) return undefined;
    let debounceTimer = null;
    const pendingEvents = new Map();

    const unsub = subscribePublicOrderTracking(orderId, (evt) => {
      const key = `${evt.eventName || 'update'}:${evt.orderId || ''}`;
      pendingEvents.set(key, evt);
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        const batch = [...pendingEvents.values()];
        pendingEvents.clear();
        for (const item of batch) {
          handlerRef.current?.(item);
        }
      }, 120);
    });

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      pendingEvents.clear();
      unsub();
    };
  }, [orderId, enabled]);
};
