import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '@/types/common';

export interface RealtimeEventPayload {
  module: string;
  action: string;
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
  targetRoles?: string[];
  targetUserIds?: string[];
  silent?: boolean;
  timestamp?: string;
}

interface SseClient {
  id: string;
  userId: string;
  role: string;
  res: Response;
  heartbeat: ReturnType<typeof setInterval>;
}

const clients = new Map<string, SseClient>();
let seq = 0;

function flushRes(res: Response) {
  const anyRes = res as any;
  if (typeof anyRes.flush === 'function') {
    try {
      anyRes.flush();
    } catch {
      // ignore
    }
  }
}

export function handleSseStream(req: Request, res: Response) {
  const admin = (req as AuthenticatedRequest).admin as any;
  const userId = String(admin?._id || '');
  const role = String(admin?.role || 'owner');
  const clientId = `${Date.now()}-${++seq}`;

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof (res as any).flushHeaders === 'function') {
    (res as any).flushHeaders();
  }

  res.write(`data: ${JSON.stringify({ type: 'connected', userId, role, timestamp: new Date().toISOString() })}\n\n`);
  flushRes(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: heartbeat ${Date.now()}\n\n`);
      flushRes(res);
    } catch {
      cleanup();
    }
  }, 25000);

  const cleanup = () => {
    clearInterval(heartbeat);
    clients.delete(clientId);
  };

  clients.set(clientId, { id: clientId, userId, role, res, heartbeat });
  req.on('close', cleanup);
  req.on('error', cleanup);
}

export function publishRealtimeEvent(event: RealtimeEventPayload) {
  const payload = {
    type: 'trade_event',
    ...event,
    timestamp: event.timestamp || new Date().toISOString(),
  };
  const encoded = `data: ${JSON.stringify(payload)}\n\n`;

  const hasRoleFilter = Array.isArray(event.targetRoles) && event.targetRoles.length > 0;
  const hasUserFilter = Array.isArray(event.targetUserIds) && event.targetUserIds.length > 0;

  for (const client of clients.values()) {
    let shouldSend = false;

    // Owner always receives all workflow events
    if (client.role === 'owner') {
      shouldSend = true;
    } else if (hasUserFilter && event.targetUserIds!.includes(client.userId)) {
      shouldSend = true;
    } else if (hasRoleFilter && event.targetRoles!.includes(client.role)) {
      // If specific targetUserIds are given for sales, don't broadcast to unrelated sales reps
      if (client.role === 'sales' && hasUserFilter) {
        shouldSend = event.targetUserIds!.includes(client.userId);
      } else {
        shouldSend = true;
      }
    } else if (!hasRoleFilter && !hasUserFilter) {
      shouldSend = true;
    }

    // Also echo back to operator's own tabs so multi-tab / nav badges stay synced
    if (event.operatorId && client.userId === event.operatorId) {
      shouldSend = true;
    }

    if (!shouldSend) continue;

    try {
      client.res.write(encoded);
      flushRes(client.res);
    } catch {
      clearInterval(client.heartbeat);
      clients.delete(client.id);
    }
  }
}

module.exports = {
  handleSseStream,
  publishRealtimeEvent,
};

export {};
