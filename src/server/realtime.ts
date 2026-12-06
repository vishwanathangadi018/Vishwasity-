import type { Response } from 'express';
import { db } from '../db/index.ts';
import { adminActivityLogs } from '../db/schema.ts';
import { generateUuid } from './auth.ts';

const sseClients = new Set<Response>();

export function registerSseClient(res: Response): void {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });
  res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: Date.now() })}\n\n`);
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);

  res.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
}

export function broadcastSync(entity: string, action = 'updated'): void {
  const payload = JSON.stringify({
    type: 'sync',
    entity,
    action,
    timestamp: Date.now(),
  });
  for (const client of sseClients) {
    try {
      client.write(`data: ${payload}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

export async function logAdminActivity(
  adminId: string | null,
  adminEmail: string,
  action: string,
  entityType: string,
  entityId: string | null,
  details: string
): Promise<void> {
  try {
    await db.insert(adminActivityLogs).values({
      id: generateUuid(),
      adminId,
      adminEmail,
      action,
      entityType,
      entityId,
      details,
    });
  } catch (error) {
    console.error('Failed to log admin activity:', error);
  }
}
