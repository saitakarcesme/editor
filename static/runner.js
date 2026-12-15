self.onmessage = async ({ data: { lang, code, stdin, files } }) => {
  const lines = stdin ? stdin.replace(/\r/g, "").split("\n") : [];
  const read = () => lines.shift();
  const chunks = [];
  let size = 0;
  function write(...parts) {
    const line = parts
      .map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x)))
      .join(" ");
    if ((size += line.length + 1) > 100000) throw Error("Output limit reached");
    chunks.push(line);
  }
  const send = postMessage.bind(self);
  try {
    if (lang === "Python") {
      self.fetch = async (url) => {
        const file = String(url).split("/").pop();
        if (!Object.hasOwn(files, file))
          throw Error("Unavailable offline resource: " + file);
        return new Response(files[file], {
          headers: {
            "Content-Type": file.endsWith(".wasm")
              ? "application/wasm"
              : "application/octet-stream",
          },
        });
      };
      const py = await loadPyodide({
        indexURL: "https://runtime.invalid/",
        stdout: write,
        stderr: write,
        stdin: read,
      });
      await py.runPythonAsync(code);
    } else if (lang === "SQL") {
      const SQL = await initSqlJs({ wasmBinary: files["sql-wasm.wasm"] });
      const db = new SQL.Database();
      db.run("CREATE TABLE stdin (line INTEGER PRIMARY KEY, value TEXT)");
      for (const line of lines)
        db.run("INSERT INTO stdin(value) VALUES (?)", [line]);
      for (const { columns, values } of db.exec(code)) {
        write(columns.join("  |  "));
        for (const row of values)
          write(row.map((x) => x ?? "NULL").join("  |  "));
      }
    } else if (lang === "Lua") runLua(code, read, write);
    else {
      const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
      const run = new AsyncFunction(
        "console",
        "input",
        "prompt",
        "print",
        "stdin",
        '"use strict";\n' + (lang === "TypeScript" ? compile(code) : code),
      );
      await run(
        { log: write, info: write, warn: write, error: write, debug: write },
        read,
        read,
        write,
        stdin,
      );
    }
    send({ output: chunks.join("\n") });
  } catch (err) {
    const message = String(err).replace(
      /  File "\/lib\/python[^]*?(?=  File "<exec>")/,
      "",
    );
    send({
      output: [...chunks, message].join("\n").slice(0, 110000),
      error: true,
    });
  }
};
