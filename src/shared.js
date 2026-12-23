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
  cpp_lifetime: {
    label: "Lifetimes",
    runtime: true,
    hint: "Use the built-in Trace class in main(). Each Trace owns a numbered resource. Copying duplicates it and moving transfers it.",
    sample: `int main() {
    Trace a;
    {
        Trace b = a;
        Trace c = std::move(a);
    }
}`,
    challenge: "Which object releases the original resource?",
  },
  cpp_desugar: {
    label: "Insights",
    hint: "Expand self-contained C++ with the local C++ Insights CLI. Try a lambda, a range loop or an instantiated template.",
    sample: `int scale(int x) {
    auto twice = [](int n) { return n * 2; };
    return twice(x);
}`,
    challenge: "Where does the lambda body go in the generated class?",
  },
  cpp_sanitizer: {
    label: "Sanitizers",
    runtime: true,
    hint: "Use a complete program with main(). Run with AddressSanitizer and UndefinedBehaviorSanitizer. Try fixing the first reported issue.",
    sample: `int main() {
    auto* value = new int(42);
    delete value;
    return *value;
}`,
    challenge: "At which statement does the pointer become invalid?",
  },
  cpp_benchmark: {
    label: "Benchmark",
    runtime: true,
    hint: "Define unsigned a(unsigned) and unsigned b(unsigned). Each trial chains 200,000 calls and measures elapsed time on this machine.",
    sample: `unsigned a(unsigned x) {
    return x * 5u;
}
unsigned b(unsigned x) {
    return (x << 2u) + x;
}`,
    challenge:
      "Will the compiler emit the same instructions for both versions?",
  },
  cpp_concurrency: {
    label: "Threads",
    model: true,
    hint: "One line per thread. Use load, add N, store, fetch_add N, lock X or unlock X. Memory operations use one sequentially consistent atomic counter.",
    sample: "load, add 1, store\nload, add 1, store",
    challenge:
      "Can two increments leave the counter at one? Try replacing each line with fetch_add 1.",
  },
  cpp_cache: {
    label: "Cache",
    model: true,
    hint: "Enter byte addresses in decimal or hex. Each access reads one byte. Change the line size, number of sets or associativity to explore locality.",
    sample: "0 4 8 64 128 0 256 0 4 64 128 0",
    challenge: "What changes if each set holds two lines instead of one?",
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
