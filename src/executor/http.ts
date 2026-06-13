import type { AxiosError } from 'axios';
import type { ConnectionManager } from '../connections/manager';
import type { HttpAction } from '../types/spec';
import { interpolate, interpolateObject } from '../template';

export async function executeHttp(
  action: HttpAction,
  input: Record<string, unknown>,
  connections: ConnectionManager
): Promise<unknown> {
  const client = connections.getHttpClient(action.connection);

  const url = interpolate(action.path, input);
  const params = action.params ? interpolateObject(action.params, input) : undefined;
  const body = action.body ? interpolateObject(action.body, input) : undefined;
  const headers = action.headers ? interpolateObject(action.headers, input) : undefined;

  try {
    const response = await client.request({
      method: action.method,
      url,
      params,
      data: body,
      headers,
    });

    const data = response.data as unknown;

    if (action.resultPath) {
      return resolveDotPath(action.resultPath, data as Record<string, unknown>);
    }
    return data;
  } catch (err) {
    const axiosErr = err as AxiosError;
    if (axiosErr.response) {
      throw new Error(
        `HTTP ${axiosErr.response.status} from ${action.connection}: ` +
          JSON.stringify(axiosErr.response.data)
      );
    }
    throw err;
  }
}

function resolveDotPath(dotPath: string, obj: Record<string, unknown>): unknown {
  return dotPath.split('.').reduce<unknown>((acc, key) => {
    if (acc === null || acc === undefined || typeof acc !== 'object') return undefined;
    return (acc as Record<string, unknown>)[key];
  }, obj);
}
