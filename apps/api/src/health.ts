import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { createConnection } from 'node:net';

export function parseNetworkAddress(
  value: string,
  defaultPort: number,
): { host: string; port: number } {
  const normalized = value.replace(/^https?:\/\//u, '');
  const [host = 'localhost', port] = normalized.split(':');
  return { host, port: Number(port ?? defaultPort) };
}

export interface StorageReadinessTarget {
  path: string;
  writable: boolean;
}

export async function storageReady(
  paths: Array<string | StorageReadinessTarget>,
): Promise<boolean> {
  try {
    await Promise.all(
      paths.map((target) => {
        const normalized = typeof target === 'string' ? { path: target, writable: true } : target;
        return access(normalized.path, constants.R_OK | (normalized.writable ? constants.W_OK : 0));
      }),
    );
    return true;
  } catch {
    return false;
  }
}

export async function tcpReady(address: string, defaultPort: number, timeoutMs = 1_000) {
  const target = parseNetworkAddress(address, defaultPort);
  return new Promise<boolean>((resolve) => {
    const socket = createConnection(target);
    const finish = (ready: boolean) => {
      socket.destroy();
      resolve(ready);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}
