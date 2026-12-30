#!/usr/bin/env node
// Browser check, run by hand against a build (not part of `npm test`): on a phone
// no signed-in page may be wider than the screen. A page whose content cannot
// shrink pushes the whole screen sideways and cuts off buttons and the header.
//   APP=http://127.0.0.1:5310 EMAIL=you@example.test PASSWORD=... node scripts/check-phone-overflow.mjs
// Needs Playwright (`npx playwright install chromium`). Exits 1 if a page is too wide.
import { chromium, devices } from "playwright";

const APP = process.env.APP ?? "http://127.0.0.1:5173";
const PAGES = ["", "/notes", "/settings", "/activity", "/actions", "/review", "/timeline", "/people", "/world", "/groups", "/review-queue", "/graph", "/orphans", "/media", "/profile"]
  .map((p) => `/dashboard${p}`)
  .concat(["/collections", "/collections/templates", "/lexicon"]);

const browser = await chromium.launch();
const context = await browser.newContext({ ...devices["iPhone 13"], defaultBrowserType: undefined });
await context.addInitScript(() => localStorage.setItem("menerio-consent", "essential"));
const page = await context.newPage();
await page.goto(`${APP}/auth`);
await page.getByLabel(/email/i).first().fill(process.env.EMAIL ?? "");
await page.getByLabel(/password/i).first().fill(process.env.PASSWORD ?? "");
await page.getByRole("button", { name: /^sign in$/i }).last().click();
await page.waitForURL(/dashboard|wizard/);

let failed = 0;
for (const path of PAGES) {
  await page.goto(`${APP}${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (over > 0) failed += 1;
  console.log(`${over > 0 ? "WIDE" : "ok  "} ${path} (${over}px too wide)`);
}
await browser.close();
process.exit(failed ? 1 : 0);
