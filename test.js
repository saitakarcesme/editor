import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1140, height: 910 } });
page.on("pageerror", (e) => console.log(e.message));
page.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 200));
});
const results = [];
try {
  await page.goto(process.env.URL || "http://127.0.0.1:8793/editor");
  for (const [lang, code, expected] of [
    [
      "Python",
      `def fibonacci(count):
    a, b = 0, 1
    for _ in range(count):
        print(a, end="  ")
        a, b = b, a + b
    print()

fibonacci(int(input()))`,
      "0  1  1  2  3  5  8  13",
    ],
    [
      "TypeScript",
      "const n: number = Number(input())\nconsole.log(n ** 2)",
      "64",
    ],
    ["JavaScript", "console.log(Number(input()) + 2)", "10"],
    ["Lua", 'print(io.read("*n") + 3)', "11"],
    [
      "SQL",
      `WITH RECURSIVE numbers(n) AS (
    SELECT 1
    UNION ALL
    SELECT n + 1 FROM numbers
    WHERE n < CAST((SELECT value FROM stdin) AS INTEGER)
)
SELECT n, n * n AS square FROM numbers;`,
      "8  |  64",
    ],
  ]) {
    await page.selectOption("select", lang);
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(code);
    await page.click("#input");
    await page.fill("#io", "8");
    await page.click("#run");
    await page.waitForFunction(
      () => !document.querySelector("select").disabled,
      null,
      { timeout: 85000 },
    );
    const value = await page.inputValue("#io");
    console.log(lang, value.slice(0, 350));
    results.push(value.includes(expected));
    await page.reload();
    await page.waitForSelector(".cm-content");
    assert.equal(await page.inputValue("#io"), value);
    if (process.env.SHOTS && ["Python", "SQL"].includes(lang))
      await page.screenshot({ path: "screenshots/" + lang + ".png" });
  }
  assert.ok(results.every(Boolean));
} finally {
  await browser.close();
}
