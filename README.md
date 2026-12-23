<p align="center"><img src="docs/cpp-lab.png" width="84" height="84" alt="C++ Lab chip"></p>

<h1 align="center">C++ Lab for LearnHarness</h1>

<p align="center">
  Compare assembly, explore object layouts and inspect C++ expressions with your local Clang compiler.
</p>

<p align="center">
  <a href="https://github.com/vardan-developer/learnharness-cpp-lab/releases/latest">Download the plugin</a> ·
  <a href="#install">Install</a> ·
  <a href="#try-it-in-a-lesson">Try it in a lesson</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

What happens to `x * 5u` when you turn on optimization? Open **C++ Lab** in the [LearnHarness](https://github.com/amosblomqvist/learnharness) sidebar, make a prediction, then press **Analyze**. Change the optimization level and compare x86-64 and ARM64 side by side. The teaching and practice agents can also run the same experiments inside a lesson.

![C++ Lab comparing optimized x86-64 and ARM64 instructions for multiplication by five](docs/assembly.png)

## Install

You need **LearnHarness 0.9.3 or later** and **Clang**. The release ZIP includes the built plugin. No Node.js install or additional API key is needed for the sidebar.

1. Check `clang++ --version` in a terminal. On macOS, install the Command Line Tools with `xcode-select --install` if necessary. On Ubuntu, install the `clang` package. The app needs to find `clang++` on its own PATH.
2. Download **[learnharness-cpp-lab-0.1.0.zip](https://github.com/vardan-developer/learnharness-cpp-lab/releases/download/v0.1.0/learnharness-cpp-lab-0.1.0.zip)** from the release assets. GitHub's automatically generated source archives require a build.
3. In LearnHarness, open **Settings → Community plugins**. Review the trust notice and exit Restricted mode if you want to use community plugins. Click the folder button by **Installed plugins**.
4. Extract the ZIP into that folder. The archive already contains the plugin directory. Check the final path below.
5. Click **Refresh plugins**, enable **C++ Lab**, then open it from the sidebar.

```text
plugins/
└── learnharness-cpp-lab/
    └── dist/
        ├── manifest.json
        ├── main.js
        ├── backend.cjs
        ├── styles.css
        └── assets/
            └── licenses.txt
```

**Community catalog.** Once listed, you can also use **Settings → Community plugins → Browse**, search for **C++ Lab**, install it, then enable it. First listings require [LearnHarness maintainer approval](https://github.com/amosblomqvist/learnharness/blob/main/docs/plugin-authoring.md#get-your-plugin-discovered). The ZIP works independently of that review.

**Manual updates.** Close LearnHarness, replace only the plugin's `dist/` folder with the new release's `dist/`, then reopen the app. Keep any sibling `data/` folder. Manually installed copies do not receive catalog updates.

## Try it in a lesson

Ask a teaching or practice agent to use one of the following tools. Your configured model must support tool calls. You can also run every example in the sidebar without a model.

### Assembly · `cpp_assembly`

> Use C++ Lab to compare unsigned multiplication by five at -O0 and -O2 on x86-64 and ARM64. Let me predict which instructions will disappear.

Try **Native**, **x86-64**, **ARM64**, or both. Select C++17, C++20 or C++23 and choose `-O0`, `-O1`, `-O2`, `-O3` or `-Os`. The view uses Intel syntax on x86-64, omits frame pointers and hides compiler metadata. Output is clipped after 6,400 characters per target. Assembly can explain a code generation decision. To establish performance, measure the workload separately.

### Object layout · `cpp_memory_layout`

> Use C++ Lab to show the padding in a struct with a char, a double and an int. Ask me to reorder its fields before showing the smaller layout.

![C++ Lab showing byte offsets, field sizes and padding in a 24-byte struct](docs/layout.png)

Enter a class or struct name such as `Sample` or `demo::Sample`. Clang supplies the native layout. For ordinary records up to 256 bytes, each cell represents a byte and stripes show padding. For bit-fields, unions, base classes and other layouts where the tool cannot verify all extents, use the offsets table. Named template specializations and type aliases are outside this version's name input.

### Types · `cpp_type_inspector`

> Use C++ Lab to compare the value categories of a named rvalue reference, a cast to int&& and a sum. Ask me to explain the difference.

```cpp
void inspect() {
    int n = 42;
    auto&& r = static_cast<int&&>(n);
    CPP_LAB(r);
    CPP_LAB(static_cast<int&&>(r));
    CPP_LAB(r + 1);
}
```

![The type inspector separates the expression type, value category and parenthesized decltype](docs/types.png)

Use up to 12 `CPP_LAB(expression);` statements inside a concrete function. These markers use an unevaluated context. The table shows the expression type, value category and `decltype((expression))`. Direct free-function calls can also show the selected overload. Clang may display internal standard-library aliases.

## Compatibility and troubleshooting

- **Verified setup** — LearnHarness 0.9.3 with Apple Clang 17 on Apple Silicon. Other Clang versions, target libraries and operating systems can differ. The compiler must support the chosen standard and targets.
- **Missing headers on one target** — Cross-compilation can require that target's standard library and SDK. Try a header-free function or select **Native**. Object layout and type inspection always use the native compiler target.
- **No assembly** — Define a free function with external linkage. An unused internal function may disappear entirely.
- **Plugin missing** — Check for an extra directory around `learnharness-cpp-lab/dist/`, refresh the plugin list and restart after changing an already loaded build.
- **Compiler missing** — A desktop app may inherit a different PATH from your shell. Check that the app can find `clang++`, then quit and reopen it.

## Trust and privacy

Community plugins run with local user permissions. Use a trusted Clang installation and trusted snippets. C++ Lab passes source through standard input to a local compiler, without a shell. It never links or runs the resulting program. **The compiler is not sandboxed.** Resource limits and the input filter cannot guarantee isolation.

Use self-contained snippets of at most 12,000 characters. Only literal includes of supported C++ standard headers are allowed. Other preprocessor directives, other `#` characters, local files, compiler arguments and line continuations are excluded. Compiler subprocesses have a 12-second timeout and a 4 MiB output limit.

The plugin makes no network requests and keeps sidebar drafts in memory. During lessons, LearnHarness can save code and compiler results in the session and send them to your configured model provider. Leave private code and secrets out of lessons.

## Development

```sh
npm ci
npm test
npm run package
```

Use Node.js 22+ and Clang. See [CONTRIBUTING.md](CONTRIBUTING.md) for the build, test and release workflow.

Independent community plugin for LearnHarness. Distributed under the [MIT license](LICENSE). Interface icons come from [Lucide](https://lucide.dev/). The release includes third-party notices in `assets/licenses.txt`.
