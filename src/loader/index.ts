import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import { SpecFileSchema, type ToolSpec } from '../types/spec';

function scanForSpecFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...scanForSpecFiles(fullPath));
    } else if (/\.(yaml|yml|json)$/i.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

export function loadSpecs(specsDir: string): ToolSpec[] {
  const resolvedDir = path.resolve(specsDir);
  const files = scanForSpecFiles(resolvedDir);

  if (files.length === 0) {
    console.error(`[loader] No spec files found in ${resolvedDir}`);
  }

  const tools: ToolSpec[] = [];

  for (const filePath of files) {
    const rel = path.relative(process.cwd(), filePath);
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const raw = filePath.endsWith('.json') ? JSON.parse(content) : yaml.load(content);

      const parsed = SpecFileSchema.parse(raw);
      tools.push(...parsed.tools);
      console.error(`[loader] ✓ ${rel} — ${parsed.tools.length} tool(s) (app: ${parsed.app})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[loader] ✗ ${rel} — ${msg}`);
    }
  }

  // Warn on duplicate tool names
  const seen = new Set<string>();
  for (const tool of tools) {
    if (seen.has(tool.name)) {
      console.error(`[loader] WARNING: Duplicate tool name "${tool.name}" — last definition wins`);
    }
    seen.add(tool.name);
  }

  console.error(`[loader] Loaded ${tools.length} total tool(s)`);
  return tools;
}
