import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { levels, targets, standards, tools, maxCode } from "./shared.js";

const headers = new Set(
  "algorithm any array atomic barrier bit bitset cassert cctype cerrno cfenv cfloat charconv chrono cinttypes climits clocale cmath compare complex concepts condition_variable coroutine csetjmp csignal cstdarg cstddef cstdint cstdio cstdlib cstring ctime cwchar cwctype deque exception execution expected filesystem flat_map flat_set format forward_list fstream functional future generator initializer_list iomanip ios iosfwd iostream istream iterator latch limits list locale map mdspan memory memory_resource mutex new numbers numeric optional ostream print queue random ranges ratio regex scoped_allocator semaphore set shared_mutex source_location span spanstream sstream stack stacktrace stdexcept stop_token string string_view syncstream system_error thread tuple type_traits typeindex typeinfo unordered_map unordered_set utility valarray variant vector version".split(
    " ",
  ),
);

// This is a conservative input policy for study snippets, not a compiler sandbox.
export function validate(input) {
  const {
    tool,
    code,
    standard = "c++20",
    optimization = "O2",
    target = "both",
    record,
  } = input ?? {};
  if (
    typeof tool !== "string" ||
    !Object.hasOwn(tools, tool) ||
    typeof code !== "string" ||
    !code.trim() ||
    code.length > maxCode
  )
    throw new Error("Choose a lab and supply 1–12000 characters of C++.");
  if (
    !standards.includes(standard) ||
    !levels.includes(optimization) ||
    typeof target !== "string" ||
    !Object.hasOwn(targets, target)
  )
    throw new Error("Unsupported standard, optimization level or target.");
  if (
    tool === "cpp_memory_layout" &&
    (typeof record !== "string" ||
      record.length > 160 ||
      !/^[a-zA-Z_]\w*(?:::[a-zA-Z_]\w*)*$/.test(record))
  )
    throw new Error(
      "Enter a simple or qualified record name such as Sample or demo::Sample.",
    );
  if (
    /[\0\u2028-\u202e\u2066-\u2069]|\\[ \t]*[\r\n]|%:|\?\?[=/]|__has_include|__has_embed|__has_include_next|_Pragma|__pragma/.test(
      code,
    )
  )
    throw new Error(
      "Use self-contained C++ without pragmas, file probes or continued lines.",
    );
  for (const line of code.split(/[\r\n]/)) {
    if (!line.includes("#")) continue;
    const name = line.match(
      /^\s*#\s*include\s*<([a-z0-9_]+)>\s*(?:\/\/.*)?$/,
    )?.[1];
    if (!headers.has(name))
      throw new Error(
        "Only literal #include <standard_header> directives are supported. Remove other # characters, local includes and macros.",
      );
  }
  return { tool, code, standard, optimization, target, record };
}

export function targetArgs(target) {
  if (target === "native") return [];
  const arch =
    target === "arm64" && process.platform !== "darwin" ? "aarch64" : target;
  const os = {
    darwin: "apple-macos13",
    linux: "unknown-linux-gnu",
    win32: "pc-windows-msvc",
  }[process.platform];
  if (!os) throw new Error("Use Native for this operating system.");
  return ["--target=" + arch + "-" + os];
}

export function invoke(directory, args, code, signal, options = {}) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const env = {
      LANG: "C",
      LC_ALL: "C",
      TMPDIR: directory,
      TMP: directory,
      TEMP: directory,
    };
    for (const key of [
      "PATH",
      "SystemRoot",
      "SYSTEMROOT",
      "ProgramFiles",
      "ProgramFiles(x86)",
      "SDKROOT",
      "DEVELOPER_DIR",
      "INCLUDE",
      "VCToolsInstallDir",
      "WindowsSdkDir",
    ])
      if (process.env[key]) env[key] = process.env[key];
    const child = spawn(options.program || "clang++", args, {
      env: options.env || env,
      cwd: directory,
      windowsHide: true,
      shell: false,
    });
    let failure,
      bytes = 0;
    const out = [],
      err = [];
    function stop(message) {
      failure ??= new Error(message);
      child.kill("SIGKILL");
    }
    const cancel = () => stop("Compilation cancelled.");
    signal?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(
      () =>
        stop(
          options.runtime
            ? "Program exceeded 4 seconds and was stopped."
            : "Compilation exceeded 12 seconds. Try a smaller snippet.",
        ),
      options.runtime ? 4000 : 12000,
    );
    for (const [stream, chunks] of [
      [child.stdout, out],
      [child.stderr, err],
    ])
      stream.on("data", (chunk) => {
        bytes += chunk.length;
        if (bytes > (options.runtime ? 65536 : 4 * 1024 * 1024))
          stop("Output limit exceeded. Simplify the example.");
        else chunks.push(chunk);
      });
    child.on("error", (e) => {
      failure = new Error(
        options.program
          ? "Could not start " + options.program + " (" + e.code + ")"
          : e.code === "ENOENT"
            ? "clang++ was not found. Install Clang, make it available on the app’s PATH and restart LearnHarness."
            : "Could not launch clang++: " + e.code,
      );
    });
    child.stdin.on("error", (e) => {
      if (e.code !== "EPIPE") stop("Could not send source to Clang.");
    });
    child.stdin.end(code);
    child.on("close", (status, killedBy) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      if (failure) return reject(failure);
      const stderr = Buffer.concat(err)
        .toString()
        .trim()
        .replaceAll(directory, "<temp>")
        .replace(
          /(?:\/Users\/|\/home\/|[A-Za-z]:\\Users\\)[^/\\\n]+/g,
          "<home>",
        )
        .slice(0, 3200);
      if (
        status !== 0 &&
        (!options.runtime ||
          !options.acceptDiagnostic ||
          !/AddressSanitizer|UndefinedBehaviorSanitizer|runtime error:/.test(
            stderr,
          ))
      )
        return reject(
          new Error(
            stderr ||
              (options.runtime
                ? "Program stopped (" +
                  (killedBy || status) +
                  "). Check runtime restrictions and your example."
                : "Clang failed. Check the compiler installation and target."),
          ),
        );
      resolve({ text: Buffer.concat(out).toString(), warning: stderr });
    });
  });
}

let active = 0;
export async function withCompiler(standard, signal, work) {
  if (active >= 3)
    throw new Error(
      "C++ Lab is busy. Retry after another compilation finishes.",
    );
  active++;
  let dir;
  try {
    dir = await mkdtemp(join(tmpdir(), "cpp-lab-"));
    const { text } = await invoke(dir, ["--version"], "", signal);
    const version = text.split(/\r?\n/)[0].slice(0, 120);
    const native = text.match(/Target:\s*(\S+)/)?.[1] || process.arch;
    const compile = (source, args) =>
      invoke(
        dir,
        [
          "-x",
          "c++",
          "-std=" + standard,
          "-fno-color-diagnostics",
          "-ferror-limit=4",
          "-fno-crash-diagnostics",
          "-Wno-unused-local-typedef",
          ...args,
          "-",
        ],
        source,
        signal,
      );
    return await work({ compile, version, native, dir });
  } finally {
    active--;
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}
