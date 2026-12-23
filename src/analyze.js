import { targetArgs, validate, withCompiler } from "./clang.js";
import { targets } from "./shared.js";
import { runNative, desugar } from "./runtime.js";
import { tools } from "./shared.js";
import { threads, cache } from "./models.js";

function stripMetadata(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\t+/g, "  "))
    .filter(
      (line) =>
        line &&
        !/^\.(?:cfi_|seh_|loc\b|file\b|ident\b|build_version|subsections_via_symbols|globl|section\b|text\b|p2align|addrsig|intel_syntax|type\b|size\b)/.test(
          line,
        ),
    );
  if (!lines.length)
    throw new Error(
      "No assembly emitted. Provide an externally visible function definition.",
    );
  const clean = lines.join("\n");
  return clean.length <= 6400
    ? clean
    : clean.slice(0, 6400) + "\n… [assembly clipped]";
}

async function assembly(
  { compile, native },
  { code, optimization, target },
  signal,
) {
  const outputs = [];
  for (const arch of target === "both" ? ["x86_64", "arm64"] : [target]) {
    const targetName = arch === "native" ? native : targets[arch];
    const intel =
      arch === "x86_64" ||
      (arch === "native" && /^(x86_64|i.86|x64)/.test(native));
    const args = [
      ...targetArgs(arch),
      "-S",
      "-" + optimization,
      "-fno-verbose-asm",
      "-fomit-frame-pointer",
      ...(intel ? ["-masm=intel"] : []),
      "-o",
      "-",
    ];
    try {
      const { text, warning } = await compile(code, args);
      outputs.push({
        target: targetName,
        assembly: stripMetadata(text),
        warning,
      });
    } catch (e) {
      signal?.throwIfAborted();
      outputs.push({ target: targetName, error: e.message });
    }
  }
  return { optimization, outputs };
}

function parseLayout(text, name) {
  for (const block of text.split("*** Dumping AST Record Layout")) {
    const header = block.match(/^\s*0 \| (?:struct|class|union) (.+)$/m);
    if (!header || header[1].replace(/ \(empty\)$/, "").trim() !== name)
      continue;
    const info = block.match(/\[sizeof=(\d+),.*?\balign=(\d+),?/s);
    if (!info) break;
    const fields = [];
    for (const match of block.matchAll(/^\s*(\d+)(:[\d-]+)? \|   (\S.*)$/gm)) {
      const [, offset, bits, decl] = match;
      const member = decl.match(/(?:^|[ *&])([a-zA-Z_]\w*)$/)?.[1];
      fields.push({
        offset: Number(offset),
        declaration: decl.trim(),
        member: member || "",
        bits: bits || "",
      });
    }
    if (fields.length > 80)
      throw new Error("Choose a record with at most 80 direct members.");
    return {
      record: name,
      size: Number(info[1]),
      alignment: Number(info[2]),
      fields,
    };
  }
  throw new Error(
    "Clang did not report this name. Use the full name of a defined class or struct, without aliases.",
  );
}

const dump = (filter, mode = "") => [
  "-fsyntax-only",
  "-Xclang",
  "-ast-dump" + mode,
  "-Xclang",
  "-ast-dump-filter=" + filter,
];

async function layout({ compile }, { code, record }, signal) {
  const source = code + "\nstatic_assert(sizeof(" + record + ") > 0);\n";
  const { text, warning } = await compile(source, [
    "-fsyntax-only",
    "-Xclang",
    "-fdump-record-layouts",
  ]);
  const result = { ...parseLayout(text, record), warning };
  // Infer padding only when Clang confirms every field's extent. Base classes,
  // overlapping fields, references and bit fields retain the raw offsets.
  const fields = result.fields;
  if (
    !fields.length ||
    fields.some((f) => !f.member || f.bits || f.declaration.includes("&")) ||
    /\bunion\b|no_unique_address/.test(code)
  )
    return result;
  const sizes = fields
    .map((f) => "sizeof(" + record + "::" + f.member + ")")
    .join(",");
  const probe =
    source +
    "template<unsigned long long...> struct cpplab_sizes;\nusing cpplab_measure = cpplab_sizes<" +
    sizes +
    ">;";
  let type;
  try {
    const ast = await compile(probe, [
      "-fno-access-control",
      ...dump("cpplab_measure", "=json"),
    ]);
    type = JSON.parse(ast.text).type.desugaredQualType;
  } catch {
    signal?.throwIfAborted();
    return result;
  }
  const widths = type
    ?.match(/^cpplab_sizes<([\d, ]+)>$/)?.[1]
    .split(",")
    .map(Number);
  if (
    !widths ||
    widths.length !== fields.length ||
    widths.some(
      (w, i) =>
        !w || fields[i].offset + w > (fields[i + 1]?.offset ?? result.size),
    )
  )
    return result;
  fields.forEach((f, i) => {
    f.size = widths[i];
  });
  result.padding = result.size - widths.reduce((a, b) => a + b, 0);
  return result;
}

const preamble = [
  "#define CPPLAB_JOIN_I(a,b) a##b",
  "#define CPPLAB_JOIN(a,b) CPPLAB_JOIN_I(a,b)",
  "#define CPP_LAB(...) using CPPLAB_JOIN(cpplab_probe_,__COUNTER__) = decltype((__VA_ARGS__))",
  '#line 1 "snippet.cpp"',
  "",
].join("\n");

async function inspect({ compile }, { code }) {
  if (!/\bCPP_LAB\s*\(/.test(code))
    throw new Error(
      "Mark an expression inside a function with CPP_LAB(expression);",
    );
  const { text, warning } = await compile(
    preamble + code,
    dump("cpplab_probe_", "=json"),
  );
  // Clang prints a sequence of top-level JSON objects for a filtered AST.
  const rows = [];
  for (const fragment of text.trim().split(/\r?\n(?=\{)/)) {
    if (!fragment) continue;
    const alias = JSON.parse(fragment);
    if (
      alias.kind !== "TypeAliasDecl" ||
      !/^cpplab_probe_\d+$/.test(alias.name)
    )
      continue;
    const expr = alias.inner?.[0]?.inner?.[0];
    if (!expr?.valueCategory || expr.type.qualType === "<dependent type>")
      throw new Error("Choose a concrete, non-dependent expression.");
    const value = expr.inner?.[0];
    const callee = value?.inner?.[0]?.inner?.[0]?.referencedDecl;
    const overload =
      callee?.kind === "FunctionDecl"
        ? callee.name + " · " + callee.type.qualType
        : "";
    const expression = alias.type.qualType
      .replace(/^decltype\(\(/, "")
      .replace(/\)\)$/, "");
    rows.push({
      expression,
      type: expr.type.desugaredQualType ?? expr.type.qualType,
      category: expr.valueCategory,
      decltype: alias.type.desugaredQualType ?? alias.type.qualType,
      overload,
    });
    if (rows.length > 12)
      throw new Error("Use at most 12 CPP_LAB markers per snippet.");
  }
  if (!rows.length)
    throw new Error("Clang found no active CPP_LAB(expression); statements.");
  return { rows, warning };
}

const analyzers = {
  cpp_assembly: assembly,
  cpp_memory_layout: layout,
  cpp_type_inspector: inspect,
  cpp_lifetime: runNative,
  cpp_sanitizer: runNative,
  cpp_benchmark: runNative,
  cpp_desugar: desugar,
};
export async function analyze(raw, signal, approve) {
  const input = validate(raw);
  if (input.tool === "cpp_concurrency")
    return { tool: input.tool, ...threads(input) };
  if (input.tool === "cpp_cache")
    return { tool: input.tool, ...cache({ ...raw, code: input.code }) };
  if (tools[input.tool].runtime && (!approve || !(await approve(input))))
    throw new Error("Run cancelled. No program was executed.");
  return withCompiler(input.standard, signal, async (compiler) => {
    const output = await analyzers[input.tool](compiler, input, signal);
    signal?.throwIfAborted();
    return {
      tool: input.tool,
      compiler: compiler.version,
      native: compiler.native,
      standard: input.standard,
      ...output,
    };
  });
}
