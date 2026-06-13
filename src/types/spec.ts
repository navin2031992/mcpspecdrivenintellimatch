import { z } from 'zod';

// ─── Action Schemas ───────────────────────────────────────────────────────────

export const HttpActionSchema = z.object({
  type: z.literal('http'),
  connection: z.string(),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
  path: z.string(),
  params: z.record(z.string()).optional(),
  body: z.record(z.unknown()).optional(),
  headers: z.record(z.string()).optional(),
  resultPath: z.string().optional(),
});

export const DbActionSchema = z.object({
  type: z.literal('db'),
  connection: z.string(),
  query: z.string(),
  params: z.array(z.string()).optional(),
  rowLimit: z.number().int().positive().default(500),
});

export const LogActionSchema = z.object({
  type: z.literal('log'),
  source: z.enum(['file', 'http']),
  connection: z.string().optional(),
  path: z.string().optional(),
  endpoint: z.string().optional(),
  lines: z.number().int().positive().default(100),
  filter: z.string().optional(),
  params: z.record(z.string()).optional(),
});

const UiStepSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('navigate'), url: z.string() }),
  z.object({ action: z.literal('click'), selector: z.string() }),
  z.object({
    action: z.literal('fill'),
    selector: z.string(),
    value: z.string(),
  }),
  z.object({
    action: z.literal('waitFor'),
    selector: z.string(),
    timeout: z.number().optional(),
  }),
  z.object({ action: z.literal('screenshot'), fullPage: z.boolean().default(false) }),
  z.object({ action: z.literal('getText'), selector: z.string(), as: z.string() }),
  z.object({ action: z.literal('getTable'), selector: z.string(), as: z.string() }),
  z.object({
    action: z.literal('selectOption'),
    selector: z.string(),
    value: z.string(),
  }),
]);

export const UiActionSchema = z.object({
  type: z.literal('ui'),
  connection: z.string().optional(),
  browser: z.enum(['chromium', 'firefox', 'webkit']).default('chromium'),
  headless: z.boolean().default(true),
  steps: z.array(UiStepSchema),
});

export const ActionSchema = z.discriminatedUnion('type', [
  HttpActionSchema,
  DbActionSchema,
  LogActionSchema,
  UiActionSchema,
]);

// ─── Tool Spec ────────────────────────────────────────────────────────────────

export const ToolSpecSchema = z.object({
  name: z.string().regex(
    /^[a-z][a-z0-9_]*$/,
    'Tool name must be lowercase letters, numbers, and underscores'
  ),
  description: z.string().min(1),
  inputSchema: z.object({
    type: z.literal('object'),
    properties: z.record(z.unknown()),
    required: z.array(z.string()).optional(),
  }),
  action: ActionSchema,
  tags: z.array(z.string()).optional(),
});

export const SpecFileSchema = z.object({
  app: z.enum(['intellimatch', 'isuite', 'shared']),
  version: z.string().default('1.0'),
  tools: z.array(ToolSpecSchema),
});

// ─── Exported Types ───────────────────────────────────────────────────────────

export type HttpAction = z.infer<typeof HttpActionSchema>;
export type DbAction = z.infer<typeof DbActionSchema>;
export type LogAction = z.infer<typeof LogActionSchema>;
export type UiAction = z.infer<typeof UiActionSchema>;
export type UiStep = z.infer<typeof UiStepSchema>;
export type Action = z.infer<typeof ActionSchema>;
export type ToolSpec = z.infer<typeof ToolSpecSchema>;
export type SpecFile = z.infer<typeof SpecFileSchema>;
