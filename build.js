import { build } from "esbuild";
import { cp, rm, readFile, writeFile } from "node:fs/promises";
await rm("dist", { recursive: true, force: true });
await cp("static", "dist", { recursive: true });
const bundle = async (name, extra = {}) =>
  build({
    entryPoints: ["src/" + name + ".js"],
    outfile: "dist/" + name + ".js",
    minify: true,
    bundle: true,
    legalComments: "eof",
    ...extra,
  });
await bundle("app");
await bundle("lua", { define: { process: "undefined", "process.env": "{}" } });
await bundle("ts");
const read = (name) => readFile("node_modules/" + name, "utf8");
await writeFile(
  "dist/python.js",
  (await read("pyodide/pyodide.asm.js")) +
    "\n" +
    (await read("pyodide/pyodide.js")),
);
for (const file of [
  "pyodide.asm.wasm",
  "python_stdlib.zip",
  "pyodide-lock.json",
])
  await cp("node_modules/pyodide/" + file, "dist/" + file);
for (const file of ["sql-wasm.js", "sql-wasm.wasm"])
  await cp("node_modules/sql.js/dist/" + file, "dist/" + file);
