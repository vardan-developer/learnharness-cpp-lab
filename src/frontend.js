import { replay, cacheOptions } from "./models.js";
import {
  createElement,
  Cpu,
  History,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  GitFork,
  MemoryStick,
  Braces,
  Gauge,
  X,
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
  cpp_lifetime: History,
  cpp_desugar: Braces,
  cpp_concurrency: GitFork,
  cpp_cache: MemoryStick,
  cpp_benchmark: Gauge,
  cpp_sanitizer: ShieldCheck,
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
function stepper(count, draw, initial = 0) {
  let position = initial;
  const screen = div("cl-frame");
  const back = button("Back", ChevronLeft, () => move(position - 1));
  const next = button("Next", ChevronRight, () => move(position + 1));
  const cursor = el("input", "cl-range");
  cursor.type = "range";
  cursor.setAttribute("aria-label", "Step");
  cursor.min = "1";
  cursor.max = String(count);
  cursor.oninput = () => move(Number(cursor.value) - 1);
  const label = el("code", "");
  function move(index) {
    position = Math.max(0, Math.min(count - 1, index));
    cursor.value = String(position + 1);
    back.disabled = !position;
    next.disabled = position === count - 1;
    label.textContent = position + 1 + " / " + count;
    screen.replaceChildren(draw(position));
  }
  move(position);
  return div(
    "cl-stepper",
    screen,
    div("cl-row cl-step-controls", back, cursor, label, next),
  );
}

function lifetime(o) {
  const rows = o.events.map((e) => [
    e.op,
    "#" + e.id,
    e.from ? "#" + e.from : "—",
    e.resource ? "R" + e.resource : "Empty",
  ]);
  return div(
    "cl-card",
    div("cl-row", icon(History), el("strong", "", "Lifetime trace")),
    stepper(
      o.events.length,
      (i) => {
        const event = o.events[i];
        const live = div("cl-tiles");
        for (const [id, resource] of event.live) {
          live.append(
            div(
              "cl-token",
              el("strong", "", "Object #" + id),
              el(
                "span",
                "cl-tag",
                resource ? "Resource R" + resource : "Moved from",
              ),
            ),
          );
        }
        if (!event.live.length) live.append(div("cl-muted", "No live objects"));
        return div(
          "cl-stack",
          el(
            "strong",
            "",
            event.op +
              " #" +
              event.id +
              (event.from ? " from #" + event.from : ""),
          ),
          live,
        );
      },
      Math.max(
        0,
        o.events.findIndex((e) => e.op === "move"),
      ),
    ),
    table(["Event", "Object", "Source", "Resource"], rows),
  );
}

function insights(o) {
  const b = copy(o.expanded);
  b.title = "Copy transformation";
  b.setAttribute("aria-label", b.title);
  return div(
    "cl-card",
    div("cl-row", icon(Braces), el("strong", "", o.engine), b),
    el("pre", "cl-asm", o.expanded),
  );
}

function sanitizer(o) {
  const root = div(
    "cl-card",
    div(
      "cl-row",
      icon(ShieldCheck),
      el(
        "strong",
        "",
        o.finding ? "Sanitizer finding" : "No finding on this run",
      ),
    ),
  );
  if (o.finding) {
    const title = o.finding.split(" on address ")[0];
    const hint = [
      [
        /use-after-free/,
        "The object was accessed after its storage was released. Find its owner and move the last access before the release.",
      ],
      [
        /buffer-overflow|out of bounds/,
        "Check the buffer length and the index at the failing access.",
      ],
      [
        /signed integer overflow/,
        "Check the operand ranges before the arithmetic. Widen the operands if the result may exceed the type’s range.",
      ],
      [
        /use-after-scope|use-after-return/,
        "A reference outlived its object. Return an owning value or extend the lifetime of the owner.",
      ],
      [
        /division by zero/,
        "Check the divisor before evaluating the operation.",
      ],
    ].find(([pattern]) => pattern.test(title));
    root.append(
      div(
        "cl-stack",
        el("strong", "", title),
        hint?.[1] || "Check the first invalid operation in the report.",
      ),
    );
  }
  if (o.report)
    root.append(
      el(
        "details",
        "cl-snippet cl-stack",
        el("summary", "", "Diagnostic report"),
        el("pre", o.finding ? "cl-error" : "cl-asm", o.report),
      ),
    );
  if (o.stdout) root.append(el("pre", "cl-asm", o.stdout));
  if (!o.finding)
    root.append(
      div(
        "cl-caption",
        "A clean run covers only the path executed. Leak detection is off.",
      ),
    );
  return root;
}

function benchmark(o) {
  const max = Math.max(...o.series.map((s) => s.max), 0.001);
  const grid = div("cl-stack");
  for (const s of o.series) {
    const chart = div("cl-trials");
    for (const [i, t] of s.trials.entries()) {
      const bar = div("cl-bar");
      bar.style.height = Math.max(2, (100 * t) / max) + "%";
      bar.title = "Trial " + (i + 1) + " · " + t.toFixed(3) + " ns/call";
      chart.append(bar);
    }
    grid.append(
      div(
        "cl-row",
        el("strong", "", "Function " + s.name),
        el("code", "cl-tag", s.median.toFixed(3) + " ns/call"),
        el("span", "cl-muted", s.min.toFixed(2) + " – " + s.max.toFixed(2)),
      ),
      chart,
    );
  }
  return div(
    "cl-card",
    div(
      "cl-row",
      icon(Gauge),
      el("strong", "", "Median · 7 trials at -" + o.optimization),
    ),
    grid,
    div(
      "cl-caption",
      "One warm-up per function. 200,000 chained calls per trial. Times include harness overhead. " +
        (o.sameResults
          ? "Sample checksums matched."
          : "Different results. Check that both functions do the intended work."),
    ),
  );
}

function concurrency(o) {
  const root = div("cl-card");
  let order = [];
  function paint() {
    const s = replay(o.programs, order);
    const board = div("cl-grid");
    for (const [i, program] of o.programs.entries()) {
      const next = s.steps[i];
      const run = button(
        next?.blocked ? "Blocked" : next ? "Advance T" + (i + 1) : "Done",
        ChevronRight,
        () => {
          order.push(i);
          paint();
        },
      );
      run.disabled = !next || next.blocked;
      const line = div(
        "cl-thread",
        div(
          "cl-row",
          el("strong", "", "T" + (i + 1)),
          el("code", "cl-tag", "local " + (s.regs[i] ?? "–")),
        ),
      );
      program.forEach((op, j) =>
        line.append(
          div(
            j === s.pc[i] ? "cl-current" : j < s.pc[i] ? "cl-muted" : "",
            el("code", "", (j === s.pc[i] ? "→ " : "  ") + op),
          ),
        ),
      );
      line.append(run);
      board.append(line);
    }
    const controls = div("cl-row cl-wrap");
    const undo = button("Back", ChevronLeft, () => {
      order.pop();
      paint();
    });
    undo.disabled = order.length === 0;
    controls.append(
      undo,
      button("Reset", RotateCcw, () => {
        order = [];
        paint();
      }),
    );
    for (const [label, scenario] of [
      ["Serial", o.serial],
      ["Round robin", o.roundRobin],
    ])
      controls.append(
        button(label, Play, () => {
          order = [...scenario.order];
          paint();
        }),
      );
    root.replaceChildren(
      div(
        "cl-row",
        icon(GitFork),
        el("strong", "", "Counter " + s.counter),
        el(
          "span",
          "cl-tag",
          s.deadlock
            ? "Deadlock"
            : s.done
              ? "Finished"
              : "Step " + order.length,
        ),
      ),
      div(
        "cl-stack",
        board,
        controls,
        el(
          "code",
          "cl-caption",
          order.map((i) => "T" + (i + 1)).join(" → ") ||
            "Choose a thread to run its next instruction.",
        ),
        div(
          "cl-caption",
          s.locks.length
            ? s.locks
                .map(([key, t]) => "Lock " + key + " held by T" + (t + 1))
                .join(" · ")
            : "No locks held",
        ),
      ),
    );
  }
  paint();
  return root;
}

function cache(o) {
  const { hits, misses, sets, ways, lineSize, accesses } = o;
  const trace = stepper(
    accesses.length,
    (i) => {
      const a = accesses[i];
      const blocks = div("cl-tiles");
      for (const block of a.lines)
        blocks.append(el("code", "cl-tag", "Block " + block));
      return div(
        "cl-stack",
        div(
          "cl-row cl-wrap",
          el("strong", "", a.hit ? "Hit" : "Miss"),
          "Byte " +
            a.address +
            " → set " +
            a.set +
            " · tag " +
            a.tag +
            (a.evicted !== null ? " · evicted block " + a.evicted : ""),
        ),
        div(
          "cl-caption",
          "Set " + a.set + " after this access · most recent first",
        ),
        blocks,
      );
    },
    accesses.length - 1,
  );
  return div(
    "cl-card",
    div(
      "cl-row cl-wrap",
      icon(MemoryStick),
      el("strong", "", hits + " hits · " + misses + " misses"),
      el(
        "span",
        "cl-tag",
        ((100 * hits) / accesses.length).toFixed(1) + "% hit rate",
      ),
      el("span", "cl-caption", sets * ways * lineSize + " B · LRU"),
    ),
    trace,
    table(
      ["Address", "Block", "Set", "Result", "Evicted"],
      accesses.map((a) => [
        a.address,
        a.block,
        a.set,
        el("span", a.hit ? "cl-tag" : "", a.hit ? "Hit" : "Miss"),
        a.evicted ?? "—",
      ]),
    ),
  );
}

function askToRun(ctx, input, signal, lesson = false) {
  return new Promise((resolve) => {
    let handle,
      settled = false;
    const finish = (allowed) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", cancel);
      resolve(allowed);
      handle?.dispose();
    };
    const cancel = () => finish(false);
    if (signal.aborted) return cancel();
    signal.addEventListener("abort", cancel, { once: true });
    const title = "Review C++ · " + tools[input.tool].label;
    handle = ctx.ui.openDialog(
      {
        title,
        onClose: cancel,
        content(container) {
          const root = div(
            "cpp-lab cl-review",
            el("strong", "", title),
            el(
              "p",
              "",
              "Run only code you trust. Clang compiles locally. The program runs with OS restrictions and a four-second limit." +
                (lesson ? " The tutor receives the output." : ""),
            ),
            el("pre", "cl-asm", input.code),
            div(
              "cl-row",
              button("Cancel", X, cancel),
              button("Run once", Play, () => finish(true), "cl-primary"),
            ),
          );
          container.append(root);
          return () => root.remove();
        },
      },
      { signal },
    );
  });
}

function listenForReviews(ctx) {
  const dialogs = new Map();
  ctx.onNotification(async ({ topic, data }) => {
    if (topic === "review-ended") {
      dialogs.get(data.id)?.abort();
      return;
    }
    if (
      topic !== "review" ||
      dialogs.has(data.id) ||
      !tools[data.input?.tool]?.runtime
    )
      return;
    const c = new AbortController();
    dialogs.set(data.id, c);
    const signal = AbortSignal.any([ctx.signal, c.signal]);
    try {
      const allowed = await askToRun(ctx, data.input, signal, true);
      if (!signal.aborted) await ctx.call("decision", { id: data.id, allowed });
    } catch {
      /* The backend rejects abandoned requests after 90 seconds. */
    } finally {
      dialogs.delete(data.id);
      c.abort();
    }
  });
}

const render = {
  cpp_lifetime: lifetime,
  cpp_desugar: insights,
  cpp_concurrency: concurrency,
  cpp_cache: cache,
  cpp_benchmark: benchmark,
  cpp_sanitizer: sanitizer,
  cpp_assembly: assembly,
  cpp_memory_layout: layout,
  cpp_type_inspector: types,
};
function result(output) {
  const root = div("cl-output", render[output.tool](output));
  if (tools[output.tool].model) {
    root.append(
      div(
        "cl-caption",
        output.tool === "cpp_cache"
          ? "Cold cache · one-byte reads · least recently used replacement"
          : "Sequentially consistent counter model · choose the next thread or replay a schedule",
      ),
    );
    return root;
  }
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
    const sourceLabel = tool.model
      ? name === "cpp_cache"
        ? "Byte addresses"
        : "Thread instructions"
      : "C++ source";
    editor.setAttribute("aria-label", sourceLabel);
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
        Object.assign(draft, {
          sets: 4,
          ways: 1,
          lineSize: 64,
          target: "both",
          optimization: levels[0],
          standard: standards[0],
        });
        draft.output = null;
        show(name);
      },
      "cl-reset",
    );
    reset.title = "Replace the editor with the original example";
    const source = div(
      "cl-source",
      div("cl-row", icon(CodeXml), sourceLabel, reset),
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
      control.onchange = () =>
        change(
          key,
          typeof draft[key] === "number"
            ? Number(control.value)
            : control.value,
        );
      bar.append(
        el(
          "label",
          "cl-control",
          el("span", "", label),
          div("cl-select", control, icon(ChevronDown, 15)),
        ),
      );
    }
    if (!tool.model)
      option(
        "standard",
        "C++ standard",
        Object.fromEntries(standards.map((s) => [s, s.toUpperCase()])),
      );
    if (name === "cpp_assembly") {
      option("target", "Architecture", targets);
    }
    if (name === "cpp_cache") {
      for (const [key, label] of [
        ["lineSize", "Line bytes"],
        ["sets", "Sets"],
        ["ways", "Ways"],
      ])
        option(
          key,
          label,
          Object.fromEntries(cacheOptions[key].map((n) => [n, String(n)])),
        );
    }
    if (name === "cpp_assembly" || name === "cpp_benchmark") {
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
      tool.model ? "Simulate" : tool.runtime ? "Review & run" : "Analyze",
      Play,
      async () => {
        const request = ++generation;
        submit.disabled = true;

        try {
          const { output, ...values } = draft;
          const input = { tool: current, ...values };
          if (tool.runtime) {
            const approved = await askToRun(ctx, input, signal);
            if (!approved || request !== generation || signal.aborted) return;
            input.confirmed = true;
          }
          response.replaceChildren(
            div(
              "cl-caption",
              tool.model
                ? "Simulating…"
                : tool.runtime
                  ? "Running locally…"
                  : "Compiling locally…",
            ),
          );
          const out = await ctx.call(tool.runtime ? "run" : "analyze", input);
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
  listenForReviews(ctx);
  const drafts = Object.fromEntries(
    Object.entries(tools).map(([name, t]) => [
      name,
      {
        code: t.sample,
        sets: 4,
        lineSize: 64,
        ways: 1,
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
              el("summary", "", tool.model ? "Model input" : "C++ source"),
              el("pre", "", call.input.code),
            ),
          );
        if (call.state === "output-available" && call.output?.tool === toolName)
          root.append(result(call.output));
        else if (call.state === "output-error")
          root.append(
            el("pre", "cl-error", call.errorText || "Compilation failed."),
          );
        else
          root.append(
            div(
              "cl-caption",
              tool.runtime ? "Waiting for review or execution…" : "Analyzing…",
            ),
          );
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
        "Install clang++ on the application PATH. Install C++ Insights for full source transformations. Native programs require your approval and sandbox-exec on macOS or Bubblewrap on Linux. Compilation itself is not sandboxed. In lessons, source and results can be part of the conversation with your model provider.",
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
