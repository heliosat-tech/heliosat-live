// The browser that draws, without a window and with the graphics card of the computer.
import { homedir } from "node:os";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

export async function launch(playwright) {
  const { chromium } = await import(playwright),
    cache = join(homedir(), "Library/Caches/ms-playwright");
  const shell =
    existsSync(cache) &&
    readdirSync(cache)
      .filter(name => name.startsWith("chromium_headless_shell"))
      .map(name => join(cache, name, "chrome-headless-shell-mac-arm64"))
      .find(existsSync);
  return chromium.launch({
    ...(shell && {
      executablePath: join(
        shell,
        readdirSync(shell).find(name => /^(chrome-)?headless[-_]shell$/.test(name)),
      ),
    }),
    args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--force-color-profile=srgb"],
  });
}
/** Opens the page and waits until everything is loaded. Errors of the page stop the work. */
export async function open(browser, url, query = "") {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  let broken = null;
  page.on("pageerror", error => {
    broken ??= error;
  });
  page.on("console", m => {
    if (m.type() === "error") console.error("page:", m.text());
  });
  await page.goto(`${url}/src/stage.html${query}`);
  await page.waitForFunction(() => window.ready || window.failed, null, { timeout: 60_000 }).catch(() => {});
  const failed = await page.evaluate(() => window.failed ?? null);
  if (failed || broken) throw new Error(failed ?? broken.message);
  return page;
}
