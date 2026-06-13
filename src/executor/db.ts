import type { ConnectionManager } from '../connections/manager';
import type { DbAction } from '../types/spec';
import { resolveParamRef } from '../template';

export async function executeDb(
  action: DbAction,
  input: Record<string, unknown>,
  connections: ConnectionManager
): Promise<unknown> {
  const cfg = connections.getConfig(action.connection);

  // SECURITY: Param values are resolved from user input but NEVER interpolated
  // into the SQL string. They are passed as separate parameterized arguments to
  // prevent SQL injection regardless of what values the user provides.
  const paramValues = (action.params ?? []).map((ref) => resolveParamRef(ref, input));

  if (cfg.type === 'postgres') {
    return executePg(action, paramValues, connections);
  }
  if (cfg.type === 'mssql') {
    return executeMssql(action, paramValues, connections);
  }
  if (cfg.type === 'mysql') {
    return executeMysql(action, paramValues, connections);
  }

  throw new Error(`Unsupported DB type "${cfg.type}" for connection "${action.connection}"`);
}

async function executePg(
  action: DbAction,
  params: unknown[],
  connections: ConnectionManager
): Promise<unknown> {
  const pool = connections.getPgPool(action.connection) as {
    query: (sql: string, params: unknown[]) => Promise<{ rows: unknown[] }>;
  };
  const result = await pool.query(action.query, params);
  const rows = result.rows;
  if (rows.length > action.rowLimit) {
    console.error(`[db] Result truncated to ${action.rowLimit} rows`);
    return rows.slice(0, action.rowLimit);
  }
  return rows;
}

async function executeMssql(
  action: DbAction,
  params: unknown[],
  connections: ConnectionManager
): Promise<unknown> {
  const pool = (await connections.getMssqlPool(action.connection)) as {
    request: () => {
      input: (name: string, val: unknown) => void;
      query: (sql: string) => Promise<{ recordset: unknown[] }>;
    };
  };
  const request = pool.request();
  // Map positional params to @param1, @param2, ... as used in MSSQL specs
  params.forEach((val, i) => request.input(`param${i + 1}`, val));

  const result = await request.query(action.query);
  const rows = result.recordset;
  if (rows.length > action.rowLimit) {
    console.error(`[db] Result truncated to ${action.rowLimit} rows`);
    return rows.slice(0, action.rowLimit);
  }
  return rows;
}

async function executeMysql(
  action: DbAction,
  params: unknown[],
  connections: ConnectionManager
): Promise<unknown> {
  const pool = connections.getMysqlPool(action.connection) as {
    execute: (sql: string, params: unknown[]) => Promise<[unknown[]]>;
  };
  const [rows] = await pool.execute(action.query, params);
  const arr = rows as unknown[];
  if (arr.length > action.rowLimit) {
    console.error(`[db] Result truncated to ${action.rowLimit} rows`);
    return arr.slice(0, action.rowLimit);
  }
  return arr;
}
