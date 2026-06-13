import type { ConnectionManager, UiConnectionConfig } from '../connections/manager';
import type { UiAction, UiStep } from '../types/spec';
import { interpolate } from '../template';

export async function executeUi(
  action: UiAction,
  input: Record<string, unknown>,
  connections: ConnectionManager
): Promise<unknown> {
  // Playwright is an optional dependency — fail fast with a clear message
  let playwrightMod: typeof import('playwright');
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    playwrightMod = require('playwright') as typeof import('playwright');
  } catch {
    throw new Error(
      'playwright is not installed. Run: npm install playwright && npx playwright install chromium'
    );
  }

  // Build template context: merge user input + connection config
  const connectionCfg: Record<string, unknown> = {};
  if (action.connection) {
    const cfg = connections.getConfig(action.connection) as UiConnectionConfig;
    connectionCfg['baseUrl'] = cfg.baseUrl;
    connectionCfg['auth'] = cfg.auth ?? {};
  }
  const context: Record<string, unknown> = { ...input, connection: connectionCfg };

  const browserMap = {
    chromium: playwrightMod.chromium,
    firefox: playwrightMod.firefox,
    webkit: playwrightMod.webkit,
  };
  const browserType = browserMap[action.browser ?? 'chromium'];

  const browser = await browserType.launch({ headless: action.headless ?? true });
  const page = await browser.newPage();
  const results: Record<string, unknown> = {};

  try {
    for (const step of action.steps) {
      await runStep(step, page, context, results);
    }
    return results;
  } finally {
    await browser.close();
  }
}

async function runStep(
  step: UiStep,
  page: import('playwright').Page,
  context: Record<string, unknown>,
  results: Record<string, unknown>
): Promise<void> {
  switch (step.action) {
    case 'navigate':
      await page.goto(interpolate(step.url, context));
      break;

    case 'click':
      await page.click(interpolate(step.selector, context));
      break;

    case 'fill':
      await page.fill(
        interpolate(step.selector, context),
        interpolate(step.value, context)
      );
      break;

    case 'waitFor':
      await page.waitForSelector(interpolate(step.selector, context), {
        timeout: step.timeout ?? 10000,
      });
      break;

    case 'screenshot': {
      const buffer = await page.screenshot({ type: 'png', fullPage: step.fullPage });
      results['screenshot'] = buffer.toString('base64');
      results['screenshotMimeType'] = 'image/png';
      break;
    }

    case 'getText': {
      const text = await page.textContent(interpolate(step.selector, context));
      results[step.as] = text ?? '';
      break;
    }

    case 'getTable': {
      const tableData = await page.evaluate((sel: string) => {
        const table = document.querySelector(sel);
        if (!table) return [] as Record<string, string>[];
        const headers = Array.from(table.querySelectorAll('th')).map(
          (th: Element) => th.textContent?.trim() ?? ''
        );
        return Array.from(table.querySelectorAll('tbody tr')).map((tr: Element) =>
          Object.fromEntries(
            Array.from(tr.querySelectorAll('td')).map((td: Element, i: number) => [
              headers[i] ?? `col${i}`,
              td.textContent?.trim() ?? '',
            ])
          )
        );
      }, interpolate(step.selector, context));
      results[step.as] = tableData;
      break;
    }

    case 'selectOption':
      await page.selectOption(
        interpolate(step.selector, context),
        interpolate(step.value, context)
      );
      break;

    default:
      console.error(`[ui] Unknown step action — skipping`);
  }
}
