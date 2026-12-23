export const tools = {
  cpp_assembly: {
    label: "Assembly",
    hint: "Use a free function with external linkage. Change the optimization level to see which instructions survive.",
    sample: `extern "C" unsigned times5(unsigned x) {
    return x * 5u;
}`,
    challenge: "How many multiply instructions will each target use at -O2?",
  },
  cpp_memory_layout: {
    label: "Object layout",
    hint: "Define a struct or class, then enter its qualified name. Try changing the order of its members.",
    sample: `struct Sample {
    char tag;
    double value;
    int id;
};`,
    challenge:
      "Can you fit these fields in 16 bytes without changing their types?",
  },
  cpp_type_inspector: {
    label: "Types",
    hint: "Put CPP_LAB(expression); inside a function for each expression you want to inspect. Expressions are never evaluated.",
    sample: `void inspect() {
    int n = 42;
    auto&& r = static_cast<int&&>(n);
    CPP_LAB(r);
    CPP_LAB(static_cast<int&&>(r));
    CPP_LAB(r + 1);
}`,
    challenge: "Does the name of an rvalue reference act like an rvalue?",
  },
};
export const standards = ["c++20", "c++17", "c++23"];
export const levels = ["O2", "O0", "O1", "O3", "Os"];
export const targets = {
  both: "x86-64 + ARM64",
  native: "Native",
  x86_64: "x86-64",
  arm64: "ARM64",
};
export const maxCode = 12000;
