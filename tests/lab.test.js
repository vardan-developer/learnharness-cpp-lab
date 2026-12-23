import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { validate } from "../src/clang.js";
import { analyze } from "../src/analyze.js";
import { tools } from "../src/shared.js";

const input = (tool) => ({ tool, code: tools[tool].sample, record: "Sample" });
const asm = input("cpp_assembly");
const layout = input("cpp_memory_layout");
const types = input("cpp_type_inspector");

test("compiles both targets at two optimization levels", async () => {
  for (const optimization of ["O0", "O2"]) {
    const { outputs } = await analyze({ ...asm, optimization });
    assert.deepEqual(
      outputs.map((o) => o.target),
      ["x86-64", "ARM64"],
    );
    for (const o of outputs) assert.match(o.assembly || "", /times5:/, o.error);
    assert.notEqual(outputs[0].assembly, outputs[1].assembly);
  }
});
test("reports target-specific errors instead of inventing assembly", async () => {
  const { outputs } = await analyze({
    ...asm,
    code: "int f() { return missing; }",
  });
  assert.equal(outputs.length, 2);
  for (const o of outputs) assert.match(o.error, /missing/);
});
test("measures offsets, widths and both internal and trailing padding", async () => {
  const record = await analyze(layout);
  assert.deepEqual(
    record.fields.map((f) => [f.member, f.offset, f.size]),
    [
      ["tag", 0, 1],
      ["value", 8, 8],
      ["id", 16, 4],
    ],
  );
  assert.deepEqual(
    [record.size, record.alignment, record.padding],
    [24, 8, 11],
  );
  const changed = await analyze({
    ...layout,
    code: "struct Sample { double value; int id; char tag; };",
  });
  assert.equal(changed.size, 16);
  assert.equal(changed.padding, 3);
});
test("reports the requested qualified class and private array extent", async () => {
  const out = await analyze({
    ...layout,
    record: "ns::Sample",
    code: "namespace ns { class Sample { int data[3]; }; }",
  });
  assert.equal(out.size, 12);
  assert.equal(out.fields[0].size, 12);
});
test("keeps exact offsets for bit fields and unions without inferring padding", async () => {
  for (const code of [
    "struct Sample { unsigned flag:1; int y; };",
    "union Sample { char c; int i; };",
  ]) {
    const out = await analyze({ ...layout, code });
    assert.equal(out.fields.length, 2);
    assert.equal(out.padding, undefined);
  }
});
test("distinguishes value categories and reference types", async () => {
  const result = await analyze(types);
  assert.deepEqual(
    result.rows.map((r) => [r.type, r.category, r.decltype]),
    [
      ["int", "lvalue", "int &"],
      ["int", "xvalue", "int &&"],
      ["int", "prvalue", "int"],
    ],
  );
});
test("shows direct overload selections for two calls", async () => {
  const result = await analyze({
    ...types,
    code: "void take(int&); void take(double); void f(){int x=3; CPP_LAB(take(x)); CPP_LAB(take(1.0));}",
  });
  assert.match(result.rows[0].overload, /int &/);
  assert.match(result.rows[1].overload, /double/);
});
test("accepts standard headers and handles std::move on const", async () => {
  const result = await analyze({
    ...types,
    code: "#include <utility>\nvoid f() {const int x=3; CPP_LAB(std::move(x));}",
  });
  assert.equal(result.rows[0].type, "const int");
  assert.equal(result.rows[0].category, "xvalue");
});
test("rejects malformed input before compiler invocation", () => {
  for (const override of [
    { code: "" },
    { code: "a".repeat(12001) },
    { code: '#include "local.hpp"' },
    { code: "#include <../local.hpp>" },
    { code: "#define FILE 1" },
    { code: "#pragma once" },
    { code: "__has_include(<thing>)" },
    { target: "unknown" },
    { tool: "constructor" },
    { tool: ["cpp_assembly"] },
    { optimization: "O-1" },
    { standard: "c++25" },
    { record: "Sample;" },
  ]) {
    assert.throws(() => validate({ ...layout, ...override }));
  }
});
test("honors cancellation and produces actionable marker errors", async () => {
  await assert.rejects(analyze(asm, AbortSignal.abort()), /abort/i);
  await assert.rejects(analyze({ ...types, code: "int x;" }), /CPP_LAB/);
  await assert.rejects(
    analyze({ ...types, code: "void f(){ CPP_LAB(no_such_variable); }" }),
    /no_such_variable/,
  );
});
test("bundled backend registers all tools and returns model and card data", async () => {
  const { activate } = createRequire(import.meta.url)("../dist/backend.cjs");
  const ctrl = new AbortController();
  let contribution, handle;
  activate({
    signal: ctrl.signal,
    handle: (name, fn) => {
      if (name === "analyze") handle = fn;
    },
    registerInstructions(reg) {
      assert.match(reg.text, /C\+\+ Lab/);
    },
    registerTools(reg) {
      contribution = reg;
    },
  });
  assert.deepEqual(contribution.agents, ["teacher", "practice"]);
  const registered = contribution.create({ agent: "teacher", chatId: "test" });
  assert.deepEqual(
    registered.map((t) => t.name),
    Object.keys(tools),
  );
  for (const tool of registered) {
    if (tools[tool.name].runtime) continue;
    const { code, record } = input(tool.name);
    const result = await tool.execute(
      "call",
      tool.name === layout.tool ? { code, record } : { code },
      new AbortController().signal,
    );
    assert.equal(JSON.parse(result.content[0].text).tool, tool.name);
    assert.equal(result.details.tool, tool.name);
  }
  assert.equal((await handle(layout)).size, 24);
  ctrl.abort();
  await assert.rejects(handle(types), /abort/i);
});
test("packaged frontend supplies matching tool cards and a sidebar action", async () => {
  const { activate } = await import("../dist/main.js");
  const cards = [];
  let view, action;
  activate({
    onNotification() {},
    registerView(v) {
      view = v;
    },
    registerAction(a) {
      action = a;
    },
    placeAction(p) {
      assert.equal(p.actionId, action.id);
      assert.equal(p.location, "sidebar");
    },
    registerToolRenderer(card) {
      cards.push(card.toolName);
    },
    registerSettings() {},
    app: {
      openView(id) {
        assert.equal(id, view.id);
      },
    },
  });
  action.run();
  assert.deepEqual(cards, Object.keys(tools));
  const manifest = JSON.parse(await readFile("dist/manifest.json"));
  assert.equal(manifest.icon, "cpu");
  assert.equal(manifest.id, "learnharness-cpp-lab");
});
