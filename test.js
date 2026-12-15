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
    for (const width of [390, 720, 1140]) {
      await page.setViewportSize({ width, height: 910 });
      const layout = await page.evaluate(() => {
        const panels = [...document.querySelectorAll("section")];
        const [upper, lower] = panels.map(
          (el) => el.getBoundingClientRect().height,
        );
        const sizes = [
          ...document.querySelectorAll(".cm-line, .cm-line span, #io"),
        ].map((el) => {
          const style = getComputedStyle(el);
          return [
            style.fontSize,
            style.fontWeight,
            style.fontStyle,
            style.fontFamily,
          ].join("/");
        });
        return {
          ratio: upper / lower,
          widths: panels.map(
            (el) => el.querySelector("nav").scrollWidth - el.clientWidth,
          ),
          fonts: [...new Set(sizes)],
        };
      });
      assert.ok(Math.abs(layout.ratio - 3) < 0.02);
      assert.ok(layout.widths.every((w) => w <= 1));
      assert.equal(layout.fonts.length, 1);
      assert.match(layout.fonts[0], /^16px\/400\/normal\//);
    }
    if (lang === "SQL") {
      await page.click("#input");
      await page.fill("#io", "8");
    }
    await page.click("#run");
    if (lang !== "SQL") {
      await page.waitForFunction(
        () => document.querySelector("#status").textContent === "Enter ↵",
        null,
        { timeout: 15000 },
      );
      await page.keyboard.type("8");
      await page.keyboard.press("Enter");
    }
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
  await page.selectOption("select", "Python");
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(
    'name=input("Adın? ")\nprint("Selam",name)\nn=int(input("Not: "))\nprint(n+1)',
  );
  const waitForInput = () =>
    page.waitForFunction(
      () => document.querySelector("#status").textContent === "Enter ↵",
    );
  await page.click("#run");
  await waitForInput();
  await page.keyboard.press("Backspace");
  assert.equal(await page.inputValue("#io"), "Adın? ");
  await page.keyboard.insertText("Çağrı");
  await page.keyboard.press("Enter");
  await waitForInput();
  assert.equal(await page.inputValue("#io"), "Adın? Çağrı\nSelam Çağrı\nNot: ");
  await page.keyboard.type("9");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => !document.querySelector("select").disabled);
  assert.equal(
    await page.inputValue("#io"),
    "Adın? Çağrı\nSelam Çağrı\nNot: 9\n10",
  );
  await page.click("#run");
  await waitForInput();
  await page.click("#run");
  assert.equal(await page.innerText("#status"), "Stopped");
  console.log(
    "Repeated prompts, Turkish text, protected output and Stop passed",
  );
} finally {
  await browser.close();
}
