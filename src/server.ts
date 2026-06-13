import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

import { connectionManager } from './connections/manager';
import { loadSpecs } from './loader/index';
import { executeAction } from './executor/index';
import type { ToolSpec } from './types/spec';

export async function createServer(opts: {
  specsDir: string;
  connectionsFile: string;
}): Promise<void> {
  // Load connections first so executors can use them
  connectionManager.load(opts.connectionsFile);

  // Load all tool specs from YAML/JSON files
  const tools = loadSpecs(opts.specsDir);
  const toolMap = new Map<string, ToolSpec>(tools.map((t) => [t.name, t]));

  const server = new Server(
    { name: 'intellimatch-isuite-mcp', version: '1.0.0' },
    { capabilities: { tools: {} } }
  );

  // ─── List Tools ─────────────────────────────────────────────────────────────
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    })),
  }));

  // ─── Call Tool ──────────────────────────────────────────────────────────────
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    const toolSpec = toolMap.get(name);
    if (!toolSpec) {
      return {
        content: [{ type: 'text', text: `Tool "${name}" not found` }],
        isError: true,
      };
    }

    const input = (args ?? {}) as Record<string, unknown>;

    try {
      const result = await executeAction(toolSpec.action, input, connectionManager);
      const text =
        typeof result === 'string' ? result : JSON.stringify(result, null, 2);

      return { content: [{ type: 'text', text }] };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[server] Tool "${name}" failed:`, message);
      return {
        content: [{ type: 'text', text: `Error: ${message}` }],
        isError: true,
      };
    }
  });

  // ─── Connect Transport ───────────────────────────────────────────────────────
  const transport = new StdioServerTransport();
  await server.connect(transport);

  console.error(
    `[server] IntelliMatch/iSuite MCP running — ${tools.length} tool(s) available`
  );

  // Graceful shutdown
  process.on('SIGINT', async () => {
    await connectionManager.closeAll();
    process.exit(0);
  });
  process.on('SIGTERM', async () => {
    await connectionManager.closeAll();
    process.exit(0);
  });
}
