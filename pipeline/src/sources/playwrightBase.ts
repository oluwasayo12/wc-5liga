import { Browser, BrowserContext, chromium, Page } from "playwright";
import { config } from "../config";
import { child } from "../logger";

const log = child("playwright");

let _browser: Browser | null = null;

export async function getBrowser(): Promise<Browser> {
  if (_browser && _browser.isConnected()) return _browser;
  _browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  log.info("Playwright browser launched");
  return _browser;
}

export async function closeBrowser(): Promise<void> {
  if (_browser) {
    await _browser.close().catch(() => undefined);
    _browser = null;
  }
}

export async function withPage<T>(fn: (page: Page) => Promise<T>): Promise<T> {
  const browser = await getBrowser();
  const ctx: BrowserContext = await browser.newContext({
    userAgent: config.scraper.userAgent,
    viewport: { width: 1280, height: 900 },
  });
  ctx.setDefaultTimeout(config.scraper.timeoutMs);
  const page = await ctx.newPage();
  try {
    return await fn(page);
  } finally {
    await ctx.close().catch(() => undefined);
  }
}
