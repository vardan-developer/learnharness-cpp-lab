import {
  createElement,
  Cpu,
  Boxes,
  SquareFunction,
  Play,
  RotateCcw,
  Copy,
  Check,
  Lightbulb,
  CodeXml,
  Terminal,
  ChevronDown,
} from "lucide";
import { tools, standards, targets, levels, maxCode } from "./shared.js";
const icons = {
  cpp_assembly: Cpu,
  cpp_memory_layout: Boxes,
  cpp_type_inspector: SquareFunction,
};
const icon = (shape, size = 16) =>
  createElement(shape, {
    width: size,
    height: size,
    "aria-hidden": "true",
    "stroke-width": 1.8,
  });
function el(tag, cls, ...parts) {
  const node = document.createElement(tag);
  node.className = cls;
  node.append(...parts);
  return node;
}
const div = (cls, ...parts) => el("div", cls, ...parts);
function button(label, shape, run, cls = "") {
  const b = el("button", cls, icon(shape), label);
  b.type = "button";
  b.onclick = run;
  return b;
}
function copy(text) {
  const b = button(
    "",
    Copy,
    async () => {
      try {
        await navigator.clipboard.writeText(text);
        b.replaceChildren(icon(Check));
        b.title = "Copied";
      } catch {
        b.replaceChildren("Select text to copy");
      }
    },
    "cl-copy",
  );
  b.title = "Copy assembly";
  b.setAttribute("aria-label", b.title);
  return b;
}
function assembly(output) {
  const grid = div("cl-grid");
  for (const item of output.outputs) {
    const title = div(
      "cl-row",
      el("strong", "", item.target),
      el("span", "cl-tag", "-" + output.optimization),
    );
    const card = div("cl-card", title);
    if (item.error) card.append(el("pre", "cl-error", item.error));
    else {
      title.append(copy(item.assembly));
      const asm = el("pre", "cl-asm");
      for (const line of item.assembly.split("\n")) {
        const tokens = line.match(/^([a-z][a-z0-9.]*)(\s.*)?$/i);
        if (tokens)
          asm.append(
            "  ",
            el("b", "cl-instruction", tokens[1]),
            tokens[2] || "",
            "\n",
          );
        else asm.append(el("span", "cl-muted", line), "\n");
      }
      card.append(asm);
    }
    if (item.warning) card.append(el("pre", "cl-error", item.warning));
    grid.append(card);
  }
  return grid;
}
function table(headers, rows) {
  const t = el("table", "");
  t.append(
    el("thead", "", el("tr", "", ...headers.map((s) => el("th", "", s)))),
  );
  const body = el("tbody", "");
  for (const row of rows)
    body.append(el("tr", "", ...row.map((c) => el("td", "", c))));
  t.append(body);
  return div("cl-scroll", t);
}
const shade = (i) => "cl-color-" + (i % 5);
function layout(o) {
  const known = o.padding !== undefined;
  const stats = div("cl-stats");
  for (const [label, value] of [
    ["Size", o.size],
    ["Alignment", o.alignment],
    ["Padding", o.padding],
  ]) {
    if (value !== undefined)
      stats.append(
        div("", el("span", "cl-muted", label), el("strong", "", value + " B")),
      );
  }
  const root = div(
    "cl-card",
    div("cl-row", icon(Boxes), el("strong", "", o.record)),
    stats,
  );
  if (known && o.size <= 256) {
    const map = div("cl-map");
    map.setAttribute("aria-hidden", "true");
    for (let offset = 0; offset < o.size; offset++) {
      const index = o.fields.findIndex(
        (f) => offset >= f.offset && offset < f.offset + f.size,
      );
      const field = o.fields[index];
      const cell = div(index < 0 ? "cl-padding" : shade(index), String(offset));
      cell.title = "Byte " + offset + " · " + (field?.declaration ?? "Padding");
      map.append(cell);
    }
    root.append(
      map,
      div("cl-caption", "Each cell is one byte. Stripes mark padding."),
    );
  }
  if (!known)
    root.append(
      div(
        "cl-caption",
        "Showing Clang offsets only. Exact field extents could not be verified.",
      ),
    );
  if (o.fields.length)
    root.append(
      table(
        ["Offset", "Member", "Size"],
        o.fields.map((f, i) => [
          String(f.offset) + f.bits,
          div(
            "cl-field",
            ...(known ? [el("i", shade(i))] : []),
            el("code", "", f.declaration),
          ),
          known ? f.size + " B" : "—",
        ]),
      ),
    );
  return root;
}
function types(o) {
  return div(
    "cl-card",
    table(
      ["Expression", "Type", "Category", "decltype((expr))"],
      o.rows.map((r) => [
        div(
          "",
          el("code", "", r.expression),
          ...(r.overload ? [div("cl-caption", r.overload)] : []),
        ),
        el("code", "", r.type),
        el("span", "cl-tag", r.category),
        el("code", "", r.decltype),
      ]),
    ),
  );
}
const render = {
  cpp_assembly: assembly,
  cpp_memory_layout: layout,
  cpp_type_inspector: types,
};
function result(output) {
  const root = div("cl-output", render[output.tool](output));
  if (output.warning) root.append(el("pre", "cl-error", output.warning));
  root.append(
    div(
      "cl-caption",
      output.compiler +
        " · " +
        output.standard.toUpperCase() +
        " · " +
        (output.tool === "cpp_assembly" ? "Assembly only" : output.native),
    ),
  );
  return root;
}

function mountLab(ctx, container, signal, drafts) {
  let current = "cpp_assembly",
    generation = 0;
  const root = div("cpp-lab cl-view"),
    tabs = div("cl-tabs"),
    body = div("cl-body");
  const header = div(
    "cl-row cl-heading",
    icon(Cpu, 20),
    el("strong", "", "C++ Lab"),
    el("span", "cl-local", "Local Clang"),
  );
  root.append(header, tabs, body);
  function show(name) {
    current = name;
    generation++;
    const tool = tools[name],
      draft = drafts[name];
    for (const [i, tab] of [...tabs.children].entries())
      tab.setAttribute("aria-pressed", String(Object.keys(tools)[i] === name));
    const editor = el("textarea", "cl-code");
    editor.setAttribute("aria-label", "C++ source");
    editor.spellcheck = false;
    editor.autocapitalize = "off";
    editor.maxLength = maxCode;
    editor.value = draft.code;
    editor.rows = Math.min(
      16,
      Math.max(5, editor.value.split("\n").length + 1),
    );
    const reset = button(
      "Example",
      RotateCcw,
      () => {
        draft.code = tool.sample;
        draft.record = "Sample";
        draft.output = null;
        show(name);
      },
      "cl-reset",
    );
    reset.title = "Replace the editor with the original example";
    const source = div(
      "cl-source",
      div("cl-row", icon(CodeXml), "C++ source", reset),
      editor,
    );
    const bar = div("cl-controls");
    const response = div("cl-results");
    const challenge = div("cl-challenge", icon(Lightbulb), tool.challenge);
    function updateChallenge() {
      challenge.hidden =
        draft.code !== tool.sample ||
        (name === "cpp_assembly" && draft.optimization !== "O2") ||
        (name === "cpp_memory_layout" && draft.record !== "Sample");
    }
    updateChallenge();
    response.setAttribute("aria-live", "polite");
    if (draft.output) response.append(result(draft.output));
    function change(key, value) {
      generation++;
      draft[key] = value;
      updateChallenge();
      draft.output = null;
      response.replaceChildren();
      submit.disabled = false;
    }
    editor.oninput = () => change("code", editor.value);
    function option(key, label, choices) {
      const control = el("select", "");
      control.setAttribute("aria-label", label);
      for (const [v, text] of Object.entries(choices))
        control.add(new Option(text, v));
      control.value = draft[key];
      control.onchange = () => change(key, control.value);
      bar.append(
        el(
          "label",
          "cl-control",
          el("span", "", label),
          div("cl-select", control, icon(ChevronDown, 15)),
        ),
      );
    }
    option(
      "standard",
      "C++ standard",
      Object.fromEntries(standards.map((s) => [s, s.toUpperCase()])),
    );
    if (name === "cpp_assembly") {
      option("target", "Architecture", targets);
      option(
        "optimization",
        "Optimization",
        Object.fromEntries(levels.map((l) => [l, "-" + l])),
      );
    }
    if (name === "cpp_memory_layout") {
      const input = el("input", "");
      input.value = draft.record;
      input.placeholder = "Sample";
      input.oninput = () => change("record", input.value);
      bar.append(
        el(
          "label",
          "cl-control cl-record",
          el("span", "", "Record name"),
          input,
        ),
      );
    }
    const submit = button(
      "Analyze",
      Play,
      async () => {
        const request = ++generation;
        submit.disabled = true;
        response.replaceChildren(div("cl-caption", "Compiling locally…"));
        try {
          const { code, record, standard, target, optimization } = draft;
          const out = await ctx.call("analyze", {
            tool: current,
            code,
            record,
            standard,
            target,
            optimization,
          });
          if (request !== generation || signal.aborted) return;
          draft.output = out;
          response.replaceChildren(result(out));
        } catch (e) {
          if (request === generation && !signal.aborted)
            response.replaceChildren(el("pre", "cl-error", e.message));
        } finally {
          if (request === generation && !signal.aborted)
            submit.disabled = false;
        }
      },
      "cl-primary",
    );
    bar.append(submit);
    body.replaceChildren(
      div("cl-hint", tool.hint),
      source,
      bar,
      challenge,
      response,
    );
  }
  for (const [name, tool] of Object.entries(tools))
    tabs.append(button(tool.label, icons[name], () => show(name)));
  container.append(root);
  show(current);
  return () => {
    generation++;
    root.remove();
  };
}

export function activate(ctx) {
  const drafts = Object.fromEntries(
    Object.entries(tools).map(([name, t]) => [
      name,
      {
        code: t.sample,
        standard: standards[0],
        record: "Sample",
        target: "both",
        optimization: levels[0],
      },
    ]),
  );
  ctx.registerView({
    id: "lab",
    name: "C++ Lab",
    mount: (container, signal) => mountLab(ctx, container, signal, drafts),
  });
  ctx.registerAction({
    id: "open-lab",
    name: "C++ Lab",
    run: () => ctx.app.openView("lab"),
  });
  ctx.placeAction({
    id: "lab-sidebar",
    actionId: "open-lab",
    location: "sidebar",
  });
  for (const [toolName, tool] of Object.entries(tools)) {
    ctx.registerToolRenderer({
      toolName,
      mount(container, call) {
        const root = div(
          "cpp-lab cl-inline",
          div(
            "cl-row",
            icon(icons[toolName]),
            el("strong", "", "C++ Lab · " + tool.label),
          ),
        );
        if (typeof call.input?.code === "string")
          root.append(
            el(
              "details",
              "cl-snippet",
              el("summary", "", "C++ source"),
              el("pre", "", call.input.code),
            ),
          );
        if (call.state === "output-available" && call.output?.tool === toolName)
          root.append(result(call.output));
        else if (call.state === "output-error")
          root.append(
            el("pre", "cl-error", call.errorText || "Compilation failed."),
          );
        else root.append(div("cl-caption", "Waiting for Clang…"));
        container.append(root);
        return () => root.remove();
      },
    });
  }
  ctx.registerSettings((container) => {
    const root = div(
      "cpp-lab cl-settings",
      div("cl-row", icon(Terminal), el("strong", "", "Local compiler")),
      el(
        "p",
        "",
        "Install clang++ on the application PATH. The sidebar compiles trusted snippets locally without linking or running them. Compilation is not sandboxed. In lessons, source and results can be part of the conversation with your model provider.",
      ),
      el(
        "p",
        "",
        "Try asking your tutor to use C++ Lab to compare x86-64 and ARM64 assembly for x * 5, or open C++ Lab in the sidebar.",
      ),
    );
    container.append(root);
    return () => root.remove();
  });
}
