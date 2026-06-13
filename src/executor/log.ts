import fs from 'fs';
import path from 'path';
import type { ConnectionManager } from '../connections/manager';
import type { LogAction } from '../types/spec';
import { interpolate, interpolateObject } from '../template';

export async function executeLog(
  action: LogAction,
  input: Record<string, unknown>,
  connections: ConnectionManager
): Promise<unknown> {
  if (action.source === 'file') {
    return readLogFile(action, input);
  }
  if (action.source === 'http') {
    return fetchLogHttp(action, input, connections);
  }
  throw new Error(`Unsupported log source "${action.source}"`);
}

async function readLogFile(
  action: LogAction,
  input: Record<string, unknown>
): Promise<unknown> {
  if (!action.path) throw new Error('Log action with source "file" requires a path');

  const logPath = interpolate(action.path, input);

  // Prevent path traversal: file must live under LOG_BASE_DIR
  const baseDir = path.resolve(process.env['LOG_BASE_DIR'] ?? '/var/log');
  const resolved = path.resolve(logPath);
  if (!resolved.startsWith(baseDir + path.sep) && resolved !== baseDir) {
    throw new Error(
      `Log path "${logPath}" is outside the allowed directory (LOG_BASE_DIR: ${baseDir})`
    );
  }

  if (!fs.existsSync(resolved)) {
    throw new Error(`Log file not found: ${resolved}`);
  }

  const content = fs.readFileSync(resolved, 'utf-8');
  let lines = content.split('\n').filter((l) => l.trim().length > 0);

  if (action.filter) {
    const filterStr = interpolate(action.filter, input);
    lines = lines.filter((l) => l.includes(filterStr));
  }

  return {
    file: resolved,
    totalLines: lines.length,
    lines: lines.slice(-(action.lines ?? 100)),
  };
}

async function fetchLogHttp(
  action: LogAction,
  input: Record<string, unknown>,
  connections: ConnectionManager
): Promise<unknown> {
  if (!action.connection) throw new Error('Log action with source "http" requires a connection');

  const client = connections.getHttpClient(action.connection);
  const endpoint = action.endpoint ? interpolate(action.endpoint, input) : '/logs';
  const params = action.params ? interpolateObject(action.params, input) : {};

  const response = await client.get(endpoint, { params });
  return response.data;
}
