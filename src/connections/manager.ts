import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import axios, { type AxiosInstance } from 'axios';

// ─── Config Shapes ────────────────────────────────────────────────────────────

export interface HttpConnectionConfig {
  type: 'http';
  baseUrl: string;
  timeout?: number;
  headers?: Record<string, string>;
  auth?:
    | { type: 'bearer'; token: string }
    | { type: 'basic'; username: string; password: string }
    | { type: 'api-key'; header: string; key: string }
    | { type: 'none' };
}

export interface PostgresConnectionConfig {
  type: 'postgres';
  host: string;
  port?: number;
  database: string;
  user: string;
  password: string;
  ssl?: boolean;
  pool?: { min?: number; max?: number };
}

export interface MssqlConnectionConfig {
  type: 'mssql';
  server: string;
  port?: number;
  database: string;
  user: string;
  password: string;
  options?: Record<string, unknown>;
}

export interface MysqlConnectionConfig {
  type: 'mysql';
  host: string;
  port?: number;
  database: string;
  user: string;
  password: string;
  ssl?: boolean;
}

export interface UiConnectionConfig {
  type: 'ui';
  baseUrl: string;
  auth?: {
    username?: string;
    password?: string;
  };
}

export type ConnectionConfig =
  | HttpConnectionConfig
  | PostgresConnectionConfig
  | MssqlConnectionConfig
  | MysqlConnectionConfig
  | UiConnectionConfig;

// ─── Manager ──────────────────────────────────────────────────────────────────

export class ConnectionManager {
  private configs = new Map<string, ConnectionConfig>();
  private httpClients = new Map<string, AxiosInstance>();
  // DB pools held as unknown to avoid loading drivers unless needed
  private pgPools = new Map<string, unknown>();
  private mssqlPools = new Map<string, unknown>();
  private mysqlPools = new Map<string, unknown>();

  load(configPath: string): void {
    const resolved = path.resolve(configPath);
    if (!fs.existsSync(resolved)) {
      console.error(`[connections] Config not found: ${resolved} — using empty connection set`);
      return;
    }

    const raw = fs.readFileSync(resolved, 'utf-8');
    const parsed = yaml.load(raw) as { connections?: Record<string, ConnectionConfig> };

    for (const [name, cfg] of Object.entries(parsed.connections ?? {})) {
      this.configs.set(name, resolveEnvVars(cfg) as ConnectionConfig);
    }

    console.error(`[connections] Loaded ${this.configs.size} connection(s)`);
  }

  getConfig(name: string): ConnectionConfig {
    const cfg = this.configs.get(name);
    if (!cfg) throw new Error(`Connection "${name}" is not defined in connections config`);
    return cfg;
  }

  getHttpClient(name: string): AxiosInstance {
    if (!this.httpClients.has(name)) {
      const cfg = this.getConfig(name) as HttpConnectionConfig;
      if (cfg.type !== 'http') throw new Error(`Connection "${name}" is not type http`);

      const client = axios.create({
        baseURL: cfg.baseUrl,
        timeout: cfg.timeout ?? 30000,
        headers: { Accept: 'application/json', ...cfg.headers },
      });

      const auth = cfg.auth;
      if (auth?.type === 'bearer' && auth.token) {
        client.defaults.headers.common['Authorization'] = `Bearer ${auth.token}`;
      } else if (auth?.type === 'basic' && auth.username && auth.password) {
        client.defaults.auth = { username: auth.username, password: auth.password };
      } else if (auth?.type === 'api-key' && auth.header && auth.key) {
        client.defaults.headers.common[auth.header] = auth.key;
      }

      this.httpClients.set(name, client);
    }
    return this.httpClients.get(name)!;
  }

  getPgPool(name: string): unknown {
    if (!this.pgPools.has(name)) {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { Pool } = requireDriver('pg', 'npm install pg @types/pg') as {
        Pool: new (cfg: object) => unknown;
      };
      const cfg = this.getConfig(name) as PostgresConnectionConfig;
      const pool = new Pool({
        host: cfg.host,
        port: cfg.port ?? 5432,
        database: cfg.database,
        user: cfg.user,
        password: cfg.password,
        ssl: cfg.ssl ? { rejectUnauthorized: true } : false,
        min: cfg.pool?.min ?? 1,
        max: cfg.pool?.max ?? 5,
      });
      this.pgPools.set(name, pool);
    }
    return this.pgPools.get(name)!;
  }

  async getMssqlPool(name: string): Promise<unknown> {
    if (!this.mssqlPools.has(name)) {
      const mssql = requireDriver('mssql', 'npm install mssql @types/mssql') as {
        connect: (cfg: object) => Promise<unknown>;
      };
      const cfg = this.getConfig(name) as MssqlConnectionConfig;
      const pool = await mssql.connect({
        server: cfg.server,
        port: cfg.port,
        database: cfg.database,
        user: cfg.user,
        password: cfg.password,
        options: { encrypt: true, trustServerCertificate: false, ...cfg.options },
      });
      this.mssqlPools.set(name, pool);
    }
    return this.mssqlPools.get(name)!;
  }

  getMysqlPool(name: string): unknown {
    if (!this.mysqlPools.has(name)) {
      const mysql = requireDriver('mysql2/promise', 'npm install mysql2') as {
        createPool: (cfg: object) => unknown;
      };
      const cfg = this.getConfig(name) as MysqlConnectionConfig;
      const pool = mysql.createPool({
        host: cfg.host,
        port: cfg.port ?? 3306,
        database: cfg.database,
        user: cfg.user,
        password: cfg.password,
      });
      this.mysqlPools.set(name, pool);
    }
    return this.mysqlPools.get(name)!;
  }

  async closeAll(): Promise<void> {
    const tasks: Promise<void>[] = [];
    for (const pool of this.pgPools.values()) {
      tasks.push((pool as { end: () => Promise<void> }).end());
    }
    for (const pool of this.mssqlPools.values()) {
      tasks.push((pool as { close: () => Promise<void> }).close());
    }
    for (const pool of this.mysqlPools.values()) {
      tasks.push((pool as { end: () => Promise<void> }).end());
    }
    await Promise.allSettled(tasks);
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function resolveEnvVars(obj: unknown): unknown {
  if (typeof obj === 'string') {
    return obj.replace(/\$\{([^}]+)\}/g, (_, key: string) => process.env[key] ?? '');
  }
  if (Array.isArray(obj)) return obj.map(resolveEnvVars);
  if (obj !== null && typeof obj === 'object') {
    return Object.fromEntries(
      Object.entries(obj as Record<string, unknown>).map(([k, v]) => [k, resolveEnvVars(v)])
    );
  }
  return obj;
}

function requireDriver(moduleName: string, installHint: string): unknown {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require(moduleName);
  } catch {
    throw new Error(
      `DB driver "${moduleName}" is not installed. Run: ${installHint}`
    );
  }
}

export const connectionManager = new ConnectionManager();
