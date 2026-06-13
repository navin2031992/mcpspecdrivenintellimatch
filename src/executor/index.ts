import type { ConnectionManager } from '../connections/manager';
import type { Action } from '../types/spec';
import { executeHttp } from './http';
import { executeDb } from './db';
import { executeLog } from './log';
import { executeUi } from './ui';

export async function executeAction(
  action: Action,
  input: Record<string, unknown>,
  connections: ConnectionManager
): Promise<unknown> {
  switch (action.type) {
    case 'http':
      return executeHttp(action, input, connections);
    case 'db':
      return executeDb(action, input, connections);
    case 'log':
      return executeLog(action, input, connections);
    case 'ui':
      return executeUi(action, input, connections);
    default: {
      const exhaustive: never = action;
      throw new Error(`Unknown action type: ${(exhaustive as { type: string }).type}`);
    }
  }
}
