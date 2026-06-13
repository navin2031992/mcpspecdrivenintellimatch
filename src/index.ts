#!/usr/bin/env node
import 'dotenv/config';
import path from 'path';
import { createServer } from './server';

const specsDir = process.env['SPECS_DIR'] ?? path.join(__dirname, '..', 'specs');
const connectionsFile =
  process.env['CONNECTIONS_FILE'] ?? path.join(__dirname, '..', 'config', 'connections.yaml');

createServer({ specsDir, connectionsFile }).catch((err) => {
  console.error('[fatal]', err instanceof Error ? err.message : err);
  process.exit(1);
});
