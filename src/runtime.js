import { realpath, writeFile, access } from "node:fs/promises";
import { join } from "node:path";
import { invoke } from "./clang.js";

const profile = [
  "(version 1)",
  "(deny default)",
  '(import "dyld-support.sb")',
  '(allow process-exec (literal (param "BIN")))',
  '(allow file-read* (literal (param "BIN")) (subpath "/System/Library") (subpath "/usr/lib") (subpath "/Library/Developer/CommandLineTools/usr/lib/clang") (subpath "/Applications/Xcode.app/Contents/Developer/Toolchains/XcodeDefault.xctoolchain/usr/lib/clang") (subpath "/opt/homebrew/Cellar/llvm") (literal "/dev/null") (literal "/dev/urandom"))',
  "(allow sysctl-read)",
  "(allow signal (target self))",
].join("\n");

async function restricted(binary) {
  if (process.platform === "darwin")
    return {
      program: "/usr/bin/sandbox-exec",
      args: ["-D", "BIN=" + binary, "-p", profile, binary],
    };
  if (process.platform === "linux") {
    const args = [
      "--die-with-parent",
      "--unshare-all",
      "--new-session",
      "--cap-drop",
      "ALL",
      "--proc",
      "/proc",
      "--dev",
      "/dev",
      "--tmpfs",
      "/tmp",
      "--chdir",
      "/tmp",
    ];
    for (const path of ["/usr", "/lib", "/lib64", "/etc/ld.so.cache"]) {
      if (
        await access(path).then(
          () => true,
          () => false,
        )
      )
        args.push("--ro-bind", path, path);
    }
    args.push("--ro-bind", binary, "/lab", "/lab");
    return { program: "/usr/bin/bwrap", args };
  }
  throw new Error(
    "Native exercises require sandbox-exec on macOS or Bubblewrap on Linux.",
  );
}

const traced = String.raw`
#include <cstdio>
#include <utility>
struct Trace {
  inline static int ids = 0, resources = 0;
  int id = ++ids, resource = ++resources;
  void log(const char* op, int from = 0) const {
    std::printf("trace %s %d %d %d\n", op, id, resource, from);
  }
  Trace(){ log("construct"); }
  Trace(const Trace& t) : resource(t.resource ? ++resources : 0) { log("copy",t.id); }
  Trace(Trace&& t) noexcept : resource(std::exchange(t.resource,0)) { log("move",t.id); }
  Trace& operator=(const Trace& t){
    if(this!=&t) resource=t.resource ? ++resources : 0;
    log("copy-assign",t.id);return *this;
  }
  Trace& operator=(Trace&& t) noexcept {
    if(this!=&t)resource=std::exchange(t.resource,0);
    log("move-assign",t.id);return *this;
  }
  ~Trace(){ log("destroy"); }
};
#line 1 "snippet.cpp"
`;

const harness = String.raw`
#include <chrono>
#include <cstdio>
#include <cstdint>
using Fn = unsigned (*)(unsigned);
static void measure(char label, Fn fn, unsigned seed) {
  constexpr int count=200000;
  unsigned x=seed;
  auto start=std::chrono::steady_clock::now();
  for(int i=0;i<count;++i) {
    asm volatile("" : "+r"(x) :: "memory");
    x=fn(x);
  }
  asm volatile("" : "+r"(x) :: "memory");
  double elapsed=std::chrono::duration<double,std::nano>(std::chrono::steady_clock::now()-start).count();
  std::printf("bench %c %.5f %u\n",label,elapsed/count,x);
}
int main(){
  for(unsigned i=0;i<8;i++){
    if(i%2==0){measure('A',a,17+i);measure('B',b,17+i);}
    else {measure('B',b,17+i);measure('A',a,17+i);}
  }
}
`;

function lifetime(text) {
  const events = [];
  const live = new Map();
  for (const line of text.split("\n")) {
    const match =
      /^trace (construct|copy|move|copy-assign|move-assign|destroy) (\d+) (\d+) (\d+)$/.exec(
        line,
      );
    if (!match) continue;
    const [, op, obj, res, src] = match;
    const id = Number(obj),
      resource = Number(res),
      from = Number(src);
    if (op.startsWith("move") && from !== id) live.set(from, 0);
    if (op === "destroy") live.delete(id);
    else live.set(id, resource);
    events.push({ op, id, resource, from, live: [...live] });
    if (events.length > 80 || live.size > 20)
      throw new Error("Limit the exercise to 80 events and 20 live objects.");
  }
  if (!events.length)
    throw new Error("Create a Trace object in main() to see lifetime events.");
  return { events };
}
function benchmark(text) {
  const rows = { A: [], B: [] };
  for (const [, name, ns, result] of text.matchAll(
    /^bench ([AB]) ([\d.]+) (\d+)$/gm,
  ))
    rows[name].push({ ns: Number(ns), result });
  if (rows.A.length !== 8 || rows.B.length !== 8)
    throw new Error("The benchmark did not finish all trials.");
  const series = Object.entries(rows).map(([name, values]) => {
    const trials = values.slice(1).map((v) => v.ns);
    const sorted = [...trials].sort((a, b) => a - b);
    return { name, median: sorted[3], min: sorted[0], max: sorted[6], trials };
  });
  return {
    series,
    iterations: 200000,
    sameResults: rows.A.every((v, i) => v.result === rows.B[i].result),
  };
}

export async function runNative(
  { compile, dir },
  { tool, code, optimization },
  signal,
) {
  const binary = join(await realpath(dir), "program");
  const { program, args } = await restricted(binary);
  const isBench = tool === "cpp_benchmark";
  const san = tool === "cpp_sanitizer";
  const source = san
    ? '#line 1 "snippet.cpp"\n' + code
    : isBench
      ? code + "\n" + harness
      : traced + code;
  const flags = san
    ? [
        "-O0",
        "-gline-tables-only",
        "-fno-omit-frame-pointer",
        "-fsanitize=address,undefined",
        "-fno-sanitize-recover=all",
      ]
    : [isBench ? "-" + optimization : "-O0"];
  const { warning } = await compile(source, [...flags, "-o", binary]);
  const run = await invoke(dir, args, "", signal, {
    program,
    runtime: true,
    acceptDiagnostic: san,
    env: {
      LANG: "C",
      LC_ALL: "C",
      ASAN_OPTIONS:
        "detect_leaks=0:symbolize=0:abort_on_error=0:halt_on_error=1",
      UBSAN_OPTIONS: "halt_on_error=1:symbolize=0:print_stacktrace=0",
    },
  });
  const data = san
    ? {
        report: run.warning,
        stdout: run.text.slice(0, 1000),
        finding:
          run.warning.match(
            /(?:ERROR: AddressSanitizer: |runtime error: )([^\n]+)/,
          )?.[1] || "",
      }
    : isBench
      ? { ...benchmark(run.text), optimization }
      : lifetime(run.text);
  return { ...data, warning };
}

export async function desugar({ dir, compile }, { code, standard }, signal) {
  const file = join(dir, "example.cpp");
  await writeFile(file, code, { flag: "wx" });
  const paths =
    process.platform === "darwin"
      ? ["/opt/homebrew/bin/insights", "/usr/local/bin/insights"]
      : [];
  let program = "insights";
  for (const path of paths)
    if (
      await access(path).then(
        () => true,
        () => false,
      )
    ) {
      program = path;
      break;
    }
  let out;
  try {
    out = await invoke(dir, [file, "--", "-std=" + standard], "", signal, {
      program,
    });
  } catch (e) {
    signal?.throwIfAborted();
    if (!e.message.includes("(ENOENT)")) throw e;
    const fallback = await compile(code, [
      "-fsyntax-only",
      "-Xclang",
      "-ast-print",
    ]);
    return {
      engine: "Clang AST print",
      expanded: fallback.text.slice(-6000),
      warning:
        "Install the insights CLI for full transformations. Showing only the tail of Clang’s pretty-printed syntax tree.",
    };
  }
  return {
    engine: "C++ Insights",
    expanded: out.text.replaceAll(file, "example.cpp").slice(0, 10000),
    warning:
      out.text.length > 10000
        ? "Output clipped to 10,000 characters."
        : out.warning,
  };
}
