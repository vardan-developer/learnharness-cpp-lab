import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../src/analyze.js";
import { tools } from "../src/shared.js";
import { activate } from "../src/backend.js";
import { cache, threads, replay } from "../src/models.js";
const sample = (tool) => ({ tool, code: tools[tool].sample });
const run = (tool, code = tools[tool].sample) =>
  analyze({ tool, code }, undefined, () => true);
const mac = { skip: process.platform !== "darwin" };
test("desugaring identifies the actual installed engine", async () => {
  const out = await analyze(sample("cpp_desugar"));
  if (out.engine === "C++ Insights") assert.match(out.expanded, /operator\(\)/);
  else {
    assert.equal(out.engine, "Clang AST print");
    assert.match(out.warning, /Install/);
  }
});
test("every native exercise requires approval", async () => {
  for (const tool of ["cpp_lifetime", "cpp_sanitizer", "cpp_benchmark"]) {
    await assert.rejects(
      analyze({ ...sample(tool), confirmed: true }),
      /cancelled/,
    );
    await assert.rejects(
      analyze(sample(tool), undefined, () => false),
      /cancelled/,
    );
  }
});
test("review requests bind to the actual tool call and expire on cancellation", async () => {
  const ctrl = new AbortController(),
    handles = {},
    events = [];
  let registered;
  activate({
    signal: ctrl.signal,
    handle: (name, f) => (handles[name] = f),
    registerTools: (r) => (registered = r.create()),
    registerInstructions() {},
    events: { emit: (topic, event) => events.push({ topic, ...event }) },
  });
  const tool = registered.find((t) => t.name === "cpp_lifetime");
  const pending = tool.execute(
    "call",
    { code: tools.cpp_lifetime.sample, confirmed: true },
    ctrl.signal,
  );
  const req = events[0];
  assert.equal(req.topic, "review");
  assert.equal(req.input.code, tools.cpp_lifetime.sample);
  assert.equal(handles.decision({ id: "other", allowed: true }), false);
  assert.equal(handles.decision({ id: req.id, allowed: false }), true);
  await assert.rejects(pending, /cancelled/);
  assert.equal(handles.decision({ id: req.id, allowed: true }), false);
  const next = tool.execute("call", sample(tool.name), ctrl.signal);
  ctrl.abort();
  await assert.rejects(next, /cancelled|abort/i);
});
test(
  "Trace transfers resources, copies independently and destroys in reverse order",
  mac,
  async () => {
    const { events } = await run("cpp_lifetime");
    assert.deepEqual(
      events.map((e) => e.op),
      ["construct", "copy", "move", "destroy", "destroy", "destroy"],
    );
    assert.deepEqual(events[2].live, [
      [1, 0],
      [2, 2],
      [3, 1],
    ]);
    assert.deepEqual(
      events.slice(-3).map((e) => e.id),
      [3, 2, 1],
    );
    assert.deepEqual(events.at(-1).live, []);
  },
);
test(
  "sanitizers expose memory errors and undefined arithmetic",
  mac,
  async () => {
    assert.match((await run("cpp_sanitizer")).finding, /heap-use-after-free/);
    assert.match(
      (
        await run(
          "cpp_sanitizer",
          "int main(){ volatile int x=2147483647; return x+1; }",
        )
      ).finding,
      /signed integer overflow/,
    );
    assert.equal(
      (await run("cpp_sanitizer", "int main(){return 0;}")).finding,
      "",
    );
  },
);
test(
  "benchmark excludes warm-up and flags mismatched results",
  mac,
  async () => {
    const { series, sameResults } = await run("cpp_benchmark");
    assert(sameResults);
    for (const s of series) {
      assert.equal(s.trials.length, 7);
      assert(s.min <= s.median && s.median <= s.max);
    }
    const bad = await run(
      "cpp_benchmark",
      "unsigned a(unsigned){return 0;} unsigned b(unsigned){return 1;}",
    );
    assert.equal(bad.sameResults, false);
  },
);
test("a closed schedule and an interleaved schedule differ", () => {
  const t = threads(sample("cpp_concurrency"));
  assert.equal(t.serial.counter, 2);
  assert.equal(t.roundRobin.counter, 1);
  assert.equal(
    threads({ code: "fetch_add 1\nfetch_add 1" }).roundRobin.counter,
    2,
  );
});
test("mutex ownership blocks a thread and detects circular wait", () => {
  const t = threads({
    code: "lock A,lock B,unlock B,unlock A\nlock B,lock A,unlock A,unlock B",
  });
  assert.equal(t.roundRobin.deadlock, true);
  assert.equal(t.serial.deadlock, false);
  assert.throws(() => replay(t.programs, [0, 1, 0]), /cannot run/);
  assert.throws(
    () => threads({ code: "load, store\nlock X" }),
    /matching unlock/,
  );
});
test("cache models true LRU within each set and accepts hex", () => {
  const o = cache({ code: "0 0x40 0 128 0 64", sets: 1, ways: 2 });
  assert.equal(o.hits, 2);
  assert.deepEqual(o.accesses[3].lines, [2, 0]);
  assert.equal(o.accesses[3].evicted, 1);
  assert.equal(cache({ code: "0 63 64" }).hits, 1);
  assert.throws(() => cache({ code: "0 1", ways: 0 }));
  assert.throws(() => cache({ code: "1.5" }));
});
