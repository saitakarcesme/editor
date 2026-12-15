// Opaque origin. The frame gets runtime bytes, never access to the parent DOM.
const bridge = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'">
<script>
onmessage=({data,ports:[port]})=>{
 if(!port)return
 const url=URL.createObjectURL(new Blob([data.source],{type:'text/javascript'}))
 const worker=new Worker(url)
 worker.onmessage=e=>port.postMessage(e.data)
 worker.onerror=e=>port.postMessage({error:true,output:e.message||'Runtime error'})
 worker.postMessage(data.job)
}
<\/script>`;
const assets = {
  Python: [
    "python.js",
    "pyodide.asm.wasm",
    "python_stdlib.zip",
    "pyodide-lock.json",
  ],
  SQL: ["sql-wasm.js", "sql-wasm.wasm"],
  Lua: ["lua.js"],
  TypeScript: ["ts.js"],
  JavaScript: [],
};
export function execute(lang, code, stdin, done) {
  const control = new AbortController();
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.sandbox = "allow-scripts";
  const { port1, port2 } = new MessageChannel();
  let timeout;
  function finish(output, error = false) {
    if (control.signal.aborted) return;
    control.abort();
    clearTimeout(timeout);
    frame.remove();
    port1.close();
    port2.close();
    done(String(output).slice(0, 110000), !!error);
  }
  port1.onmessage = ({ data }) => {
    if (typeof data?.output === "string") finish(data.output, data.error);
  };
  timeout = setTimeout(
    () => finish("Runtime download timed out.", true),
    60000,
  );
  async function prepare() {
    const files = {};
    const scripts = await Promise.all(
      [...assets[lang], "runner.js"].map(async (name) => {
        const r = await fetch("/assets/editor/" + name, {
          signal: control.signal,
        });
        if (!r.ok) throw Error("Could not load " + name);
        if (name.endsWith(".js")) return r.text();
        files[name] = await r.arrayBuffer();
        return "";
      }),
    );
    if (control.signal.aborted) return;
    frame.onload = () => {
      frame.contentWindow.postMessage(
        { source: scripts.join("\n;\n"), job: { lang, code, stdin, files } },
        "*",
        [port2],
      );
      clearTimeout(timeout);
      timeout = setTimeout(
        () => finish("Time limit reached (30 s).", true),
        30000,
      );
    };
    frame.srcdoc = bridge;
    document.body.append(frame);
  }
  prepare().catch((e) => finish(e.message, true));
  return () => finish("Execution stopped.", true);
}
