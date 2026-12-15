// Opaque origin. The frame gets runtime bytes, never access to the parent DOM.
const bridge = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob: data:; connect-src 'none'">
<script>
onmessage=({data,ports:[port]})=>{
 if(!port)return
 // WebKit blocks blob:null workers under COEP. A data worker retains an opaque origin.
 const safari=/AppleWebKit/.test(navigator.userAgent)&&!/Chrome|Chromium|Edg/.test(navigator.userAgent)
 const url=safari?'data:text/javascript;charset=utf-8,'+encodeURIComponent(data.source):URL.createObjectURL(new Blob([data.source],{type:'text/javascript'}))
 const worker=new Worker(url)
 const buffer=typeof SharedArrayBuffer==='function'?new SharedArrayBuffer(1048580):null
 port.onmessage=({data})=>{
   const bytes=new TextEncoder().encode(data)
   if(bytes.length>buffer.byteLength-4){port.postMessage({error:true,output:'Input too long'});return}
   new Uint8Array(buffer,4).set(bytes)
   const flag=new Int32Array(buffer,0,1)
   Atomics.store(flag,0,bytes.length+1)
   Atomics.notify(flag,0)
 }
 worker.onmessage=e=>port.postMessage(e.data)
 worker.onerror=e=>port.postMessage({error:true,output:e.message||'Runtime error'})
 worker.postMessage({...data.job,buffer})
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
export function execute(lang, code, stdin, done, onInput) {
  const control = new AbortController();
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.allow = "cross-origin-isolated *";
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
  let waiting = false,
    remaining = 30000,
    since;
  function resume() {
    since = performance.now();
    timeout = setTimeout(
      () => finish("Time limit reached (30 s).", true),
      remaining,
    );
  }
  port1.onmessage = ({ data }) => {
    if (waiting || control.signal.aborted) return;
    if (typeof data?.prompt === "string") {
      waiting = true;
      clearTimeout(timeout);
      remaining = Math.max(0, remaining - (performance.now() - since));
      onInput(data.prompt.slice(0, 100000), (answer) => {
        if (!waiting || control.signal.aborted) return;
        waiting = false;
        resume();
        port1.postMessage(answer);
      });
      return;
    }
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
      resume();
    };
    frame.srcdoc = bridge;
    document.body.append(frame);
  }
  prepare().catch((e) => finish(e.message, true));
  return () => finish("Execution stopped.", true);
}
