/**
 * Minimal, safe template engine for spec interpolation.
 *
 * Resolves {{key}} and {{nested.key}} patterns from an input context.
 * Only allows alphanumeric paths — no code execution, no eval, no prototype access.
 */
export function interpolate(template: string, context: Record<string, unknown>): string {
  return template.replace(/\{\{([a-zA-Z0-9_.]+)\}\}/g, (_match, path: string) => {
    const value = resolvePath(path, context);
    if (value === null || value === undefined) return '';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  });
}

export function interpolateObject<T>(template: T, context: Record<string, unknown>): T {
  if (typeof template === 'string') {
    return interpolate(template, context) as unknown as T;
  }
  if (Array.isArray(template)) {
    return template.map((item) => interpolateObject(item, context)) as unknown as T;
  }
  if (template !== null && typeof template === 'object') {
    return Object.fromEntries(
      Object.entries(template as Record<string, unknown>).map(([k, v]) => [
        k,
        interpolateObject(v, context),
      ])
    ) as unknown as T;
  }
  return template;
}

/**
 * Resolves a {{fieldName}} template ref to its raw value (not stringified).
 * Used for DB params to preserve type information (number stays number, etc.).
 */
export function resolveParamRef(ref: string, context: Record<string, unknown>): unknown {
  const match = ref.match(/^\{\{([a-zA-Z0-9_.]+)\}\}$/);
  if (match) {
    const value = resolvePath(match[1], context);
    return value ?? null;
  }
  return ref;
}

function resolvePath(dotPath: string, obj: Record<string, unknown>): unknown {
  const keys = dotPath.split('.');
  let current: unknown = obj;
  for (const key of keys) {
    if (current === null || current === undefined) return undefined;
    if (typeof current !== 'object' || Array.isArray(current)) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}
