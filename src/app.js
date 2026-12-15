import { EditorState, Prec } from "@codemirror/state";
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  bracketMatching,
  indentUnit,
  indentOnInput,
  StreamLanguage,
  syntaxHighlighting,
  HighlightStyle,
} from "@codemirror/language";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { tags } from "@lezer/highlight";
import { python } from "@codemirror/lang-python";
import { javascript } from "@codemirror/lang-javascript";
import { sql, SQLite } from "@codemirror/lang-sql";
import { lua } from "@codemirror/legacy-modes/mode/lua";
import { execute } from "./execute";
const $ = (s) => document.querySelector(s);
const languages = {
  Python: ["main.py", python(), "input()"],
  JavaScript: ["main.js", javascript(), "input()"],
  TypeScript: ["main.ts", javascript({ typescript: true }), "input()"],
  Lua: ["main.lua", StreamLanguage.define(lua), "io.read()"],
  SQL: ["query.sql", sql({ dialect: SQLite }), "SELECT * FROM stdin"],
};
const colors = HighlightStyle.define([
  { tag: tags.keyword, color: "#fff", fontWeight: "bold" },
  { tag: tags.comment, color: "#919191", fontStyle: "italic" },
  { tag: [tags.string, tags.number], color: "#ccc" },
  { tag: tags.operator, color: "#aaa" },
]);
const selector = $("select"),
  io = $("#io"),
  run = $("#run"),
  status = $("#status");
let lang = "Python",
  tab = "output",
  cancel,
  draft;
const view = new EditorView({ parent: $("#code") });
function save() {
  try {
    sessionStorage.setItem("editor:language", lang);
    sessionStorage.setItem(
      "editor:" + lang,
      JSON.stringify({
        ...draft,
        code: view.state.doc.toString(),
        cursor: view.state.selection.main.head,
        tab,
      }),
    );
  } catch {
    status.textContent = "Storage full";
  }
}
window.addEventListener("pagehide", save);
function panel(next) {
  tab = next;
  for (const name of ["output", "input"])
    $("#" + name).setAttribute("aria-pressed", String(tab === name));
  io.value = draft[tab];
  io.setAttribute("aria-label", tab === "input" ? "Input" : "Output");
  io.placeholder =
    tab === "input" ? "One line per value · " + languages[lang][2] : "";
  status.textContent = tab === "output" ? draft.status : "";
}
io.oninput = () => {
  draft[tab] = io.value;
  save();
};
$("#input").onclick = () => {
  panel("input");
  io.focus();
};
$("#output").onclick = () => panel("output");
function start() {
  if (cancel) {
    cancel();
    return;
  }
  draft.status = "Running…";
  draft.output = "";
  panel("output");
  run.classList.add("busy");
  run.querySelector("b").textContent = "Stop";
  selector.disabled = true;
  cancel = execute(
    lang,
    view.state.doc.toString(),
    draft.input,
    (result, failed) => {
      cancel = null;
      selector.disabled = false;
      run.classList.remove("busy");
      run.querySelector("b").textContent = "Run";
      draft.output = result;
      draft.status = failed ? "Stopped" : "Done";
      if (tab === "output") panel("output");
      save();
    },
  );
}
run.onclick = start;
if (!/Mac/.test(navigator.platform)) $("kbd").textContent = "Ctrl ↵";
function openLanguage(name) {
  lang = selector.value = name;
  draft = {
    input: "",
    output: "",
    code: "",
    cursor: 0,
    tab: "output",
    status: "",
  };
  try {
    Object.assign(draft, JSON.parse(sessionStorage.getItem("editor:" + lang)));
  } catch {}
  const [file, syntax] = languages[lang];
  $("#file").textContent = file;
  view.setState(
    EditorState.create({
      doc: draft.code,
      selection: { anchor: draft.cursor },
      extensions: [
        syntax,
        indentUnit.of("    "),
        EditorState.tabSize.of(4),
        history(),
        bracketMatching(),
        closeBrackets(),
        indentOnInput(),
        drawSelection(),
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        EditorView.lineWrapping,
        syntaxHighlighting(colors),
        EditorView.contentAttributes.of({
          "aria-label": "Code",
          autocapitalize: "off",
          spellcheck: "false",
        }),
        EditorView.theme({}, { dark: true }),
        Prec.high(
          keymap.of([
            {
              key: "Mod-Enter",
              run: () => {
                start();
                return true;
              },
            },
            indentWithTab,
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...historyKeymap,
          ]),
        ),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) save();
          const n = u.state.selection.main.head,
            line = u.state.doc.lineAt(n);
          $("#position").textContent =
            "Ln " + line.number + "   Col " + (n - line.from + 1);
        }),
      ],
    }),
  );
  $("#position").textContent =
    "Ln " +
    view.state.doc.lineAt(draft.cursor).number +
    "   Col " +
    (draft.cursor - view.state.doc.lineAt(draft.cursor).from + 1);
  panel(draft.tab);
}
selector.onchange = () => {
  save();
  openLanguage(selector.value);
  save();
  view.focus();
};
let initial;
try {
  initial = sessionStorage.getItem("editor:language");
} catch {}
openLanguage(Object.hasOwn(languages, initial) ? initial : "Python");
for (const [i, nav] of document.querySelectorAll("nav").entries()) {
  const tools = $("template").content.firstElementChild.cloneNode(true);
  nav.append(tools);
  const [copy, paste] = tools.querySelectorAll("button");
  let timer;
  function show(message) {
    clearTimeout(timer);
    tools.firstElementChild.textContent = message;
    timer = setTimeout(() => (tools.firstElementChild.textContent = ""), 1400);
  }
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(
        i ? io.value : view.state.doc.toString(),
      );
      show("Copied");
    } catch {
      show("Allow clipboard");
    }
  };
  paste.onclick = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return;
      if (i) {
        io.focus();
        io.setRangeText(text, io.selectionStart, io.selectionEnd, "end");
        io.oninput();
      } else {
        view.dispatch(view.state.replaceSelection(text));
        view.focus();
      }
      show("Pasted");
    } catch {
      show("Allow clipboard");
    }
  };
}
const canvas = $("canvas"),
  ctx = canvas.getContext("2d");
function dust() {
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  for (let i = 0; i < (innerWidth * innerHeight) / 1200; i++) {
    ctx.fillStyle = "rgba(255,255,255," + Math.random() * 0.55 + ")";
    ctx.beginPath();
    ctx.arc(
      Math.random() * innerWidth,
      Math.random() * innerHeight,
      0.3 + Math.random(),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
}
window.addEventListener("resize", dust);
dust();
