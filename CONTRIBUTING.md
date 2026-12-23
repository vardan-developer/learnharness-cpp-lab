# Contributing to C++ Lab

Small, reproducible C++ cases are welcome. For a bug report, include the LearnHarness version, operating system, `clang++ --version`, selected target and optimization level. Use a small public example and remove identifying paths from diagnostics.

## Build and test

Clone the repository and use Node.js 22 or newer, npm and Clang with both x86-64 and AArch64 backends.

```sh
npm ci
npm run format
npm run check
npm test
npm run package
```

- `src/clang.js` owns input validation, target triples, child processes and limits. Keep options enumerated and source on stdin.
- `src/analyze.js` interprets assembly, record layouts and filtered Clang AST output. Add a regression test for each new parsing case.
- `src/backend.js` registers the teaching and practice tools and the sidebar operation. `src/frontend.js` renders their results with safe DOM text. Keep CSS scoped to `.cpp-lab`.
- `src/runtime.js` contains the native runner and C++ Insights integration. Preserve the per-run review, cancellation and OS restrictions. Native regression tests run on macOS.
- `src/models.js` contains the deterministic thread and cache models.
- `src/shared.js` contains the sample programs and option lists. Build outputs go in `dist/`. Runtime dependencies are bundled.

## Test in LearnHarness

Use a disposable profile with the [plugin authoring guide](https://github.com/amosblomqvist/learnharness/blob/main/docs/plugin-authoring.md). Extract the ZIP in `release/` into that profile's plugins directory. Confirm disabled discovery, enable the plugin and try all nine examples. Change a setting, trigger an intentional compiler error and recover with the example button. Check compact windows, disable and re-enable the plugin, and verify a restart. Use synthetic snippets only.

## Publish a release

Keep the ID stable. Update the version in both manifests and the README download link. Run the checks above from a clean checkout, then inspect the exact archive with `unzip -l` and `unzip -t`. Test that archive before publishing. Create a GitHub Release tagged `vX.Y.Z` matching the version and upload exactly one ZIP. Keep the `learnharness-plugin` repository topic for catalog discovery. Never replace a published archive with different bytes.
