self.onmessage = async ({ data: { lang, code, stdin, files, buffer } }) => {
  const lines = stdin ? stdin.replace(/\r/g, "").split("\n") : [];
  let pending = "",
    size = 0;
  const send = postMessage.bind(self);
  function append(text) {
    if ((size += text.length) > 100000) throw Error("Output limit reached");
    pending += text;
  }
  function read(prompt = "") {
    if (!buffer)
      throw Error(
        "Interactive input requires an isolated browser context. Open /editor in a new tab.",
      );
    append(String(prompt));
    const flag = new Int32Array(buffer, 0, 1);
    Atomics.store(flag, 0, 0);
    send({ prompt: pending });
    pending = "";
    Atomics.wait(flag, 0, 0);
    const length = Atomics.load(flag, 0) - 1;
    return new TextDecoder().decode(new Uint8Array(buffer, 4, length).slice());
  }
  function write(...parts) {
    const line = parts
      .map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x)))
      .join(" ");
    append(line + "\n");
  }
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
        stdin: () => read(),
      });
      const decoder = new TextDecoder();
      const stream = {
        write(bytes) {
          append(decoder.decode(bytes, { stream: true }));
          return bytes.length;
        },
      };
      py.setStdout(stream);
      py.setStderr(stream);
      await py.runPythonAsync(code);
      py.runPython("import sys; sys.stdout.flush(); sys.stderr.flush()");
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
    } else if (lang === "Lua") runLua(code, read, write, append);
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
    send({ output: pending.replace(/\n$/, "") });
  } catch (err) {
    const message = String(err).replace(
      /  File "\/lib\/python[^]*?(?=  File "<exec>")/,
      "",
    );
    send({
      output: (pending + message).slice(-110000),
      error: true,
    });
  }
};
