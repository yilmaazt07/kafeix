import type { Request, Response } from 'express';

type Listener = (data: unknown) => void;

/**
 * Süreç içi yayın kanalları. Tek sunucu örneği için yeterlidir; çok örnekli
 * kurulumlarda paylaşımlı bir pub/sub (ör. Redis) gerekir.
 */
const channels = new Map<string, Set<Listener>>();

export function subscribe(channel: string, listener: Listener): () => void {
  const listeners = channels.get(channel) ?? new Set<Listener>();
  listeners.add(listener);
  channels.set(channel, listeners);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) channels.delete(channel);
  };
}

export function publish(channel: string, data: unknown): void {
  for (const listener of channels.get(channel) ?? []) listener(data);
}

/**
 * SSE yanıtını açar, `channel` kanalındaki olayları istemciye yazar ve
 * bağlantı kapanınca aboneliği/heartbeat'i temizler.
 */
export function openEventStream(req: Request, res: Response, channel: string): void {
  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.write(': baglanti kuruldu\n\n');

  const unsubscribe = subscribe(channel, (data) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  });

  // Yük dengeleyicilerin boşta bağlantıyı kesmemesi için periyodik yorum satırı.
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
    res.end();
  });
}
