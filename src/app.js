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
  { tag: tags.keyword, color: "#c5b3fa" },
  { tag: tags.comment, color: "#999" },
  { tag: [tags.string, tags.number], color: "#addbc6" },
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
let reply = null,
  prefix = "";
io.oninput = () => {
  if (reply && !io.value.startsWith(prefix)) {
    io.value = draft.output;
    io.setSelectionRange(io.value.length, io.value.length);
    return;
  }
  draft[tab] = io.value;
  save();
};
function submit() {
  if (!reply) return;
  const answer = io.value.slice(prefix.length);
  const send = reply;
  reply = null;
  draft.output = io.value = prefix + answer + "\n";
  io.readOnly = true;
  io.placeholder = "";
  status.textContent = draft.status = "Running…";
  io.scrollTop = io.scrollHeight;
  send(answer);
}
io.onkeydown = (e) => {
  if (reply && e.key === "Enter" && !e.isComposing) {
    e.preventDefault();
    submit();
  }
};
io.onbeforeinput = (e) => {
  if (!reply || e.isComposing) return;
  if (e.inputType === "insertLineBreak" || e.inputType === "insertParagraph") {
    e.preventDefault();
    submit();
    return;
  }
  if (
    io.selectionStart < prefix.length ||
    (e.inputType === "deleteContentBackward" &&
      io.selectionStart === prefix.length &&
      io.selectionEnd === prefix.length)
  )
    e.preventDefault();
};
$("#input").onclick = () => {
  panel("input");
  io.focus();
};
$("#output").onclick = () => {
  if (reply) io.focus();
  else panel("output");
};
function start() {
  if (cancel) {
    cancel();
    return;
  }
  io.readOnly = true;
  $("#input").disabled = true;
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
      reply = null;
      io.readOnly = false;
      $("#input").disabled = false;
      draft.output +=
        (failed && draft.output && !draft.output.endsWith("\n") ? "\n" : "") +
        result;
      draft.status = failed ? "Stopped" : "Done";
      if (tab === "output") {
        panel("output");
        io.scrollTop = io.scrollHeight;
      }
      save();
    },
    (prompt, send) => {
      prefix = draft.output + prompt;
      draft.output = prefix;
      reply = send;
      draft.status = "Enter ↵";
      panel("output");
      io.readOnly = false;
      io.placeholder = "Type here and press Enter";
      io.focus();
      io.setSelectionRange(prefix.length, prefix.length);
      io.scrollTop = io.scrollHeight;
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
  const batch =
    lang === "SQL" || lang === "JavaScript" || lang === "TypeScript";
  $("#input").hidden = !batch;
  if (["Running…", "Enter ↵"].includes(draft.status)) draft.status = "";
  panel(batch ? draft.tab : "output");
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
        if (io.readOnly) return;
        io.focus();
        const floor = reply ? prefix.length : 0;
        io.setRangeText(
          text,
          Math.max(floor, io.selectionStart),
          Math.max(floor, io.selectionEnd),
          "end",
        );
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
