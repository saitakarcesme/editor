# Editor

[Open Editor](https://ibrahimsait.blog/editor) · [Screenshots and usage](https://ibrahimsait.blog/projects/editor)

A monochrome practice editor with a 75/25 code and console split. CodeMirror handles line numbers, indentation, paired delimiters, undo and keyboard shortcuts. Run with Cmd/Ctrl + Enter. Use Stop to cancel. Drafts are stored per language in the current browser tab. Closing the tab can discard work.

Press **Run** first. When a program requests a line, type in **Output** and press Enter. Prompts and previous answers stay visible. Waiting for input pauses the 30-second execution budget. For SQL, populate the stdin table using the Input tab. JavaScript and TypeScript can also read that tab as the optional stdin string.

Each run starts a fresh worker in an opaque sandboxed frame. Runtimes are served with the app, and the editor never submits code to an execution API. Use a modern browser with WebAssembly. Avoid running untrusted resource-intensive code.

| Language | Runtime | Read | Write |
| --- | --- | --- | --- |
| Python | Pyodide, bundled standard library | input() | print() |
| JavaScript | Browser worker, no Node modules | input() or stdin | console.log() |
| TypeScript | Sucrase type stripping, no type checking | input() or stdin | console.log() |
| Lua | Fengari | io.read() | print() |
| SQL | SQLite in memory | SELECT value FROM stdin ORDER BY line | SELECT |

## Development

Use Node 22 or later. Run npm ci, npm run build and npm start. Visit http://127.0.0.1:8793/editor. With Chrome installed, run npm test in a second terminal. Set SHOTS=1 to capture both screenshots. To test a deployed page set URL to the editor address.

The /editor response must set Cross-Origin-Opener-Policy to same-origin and Cross-Origin-Embedder-Policy to require-corp over HTTPS or loopback for SharedArrayBuffer. For static deployment serve dist/index.html at /editor and the remaining files at /assets/editor/. The blog builds an independent source snapshot under applications/editor.

![Python](screenshots/Python.png)
![SQLite](screenshots/SQL.png)
