import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const nodeRequire = createRequire(import.meta.url);
const testDirectory = path.dirname(fileURLToPath(import.meta.url));

// Test-only module loader: uses the installed compiler, no downloads or application configuration changes.
export function createLoader(mocks = {}) {
  const cache = new Map();
  function load(filename) {
    const absolute = path.resolve(testDirectory, "..", filename);
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const loadedModule = { exports: {} };
    cache.set(absolute, loadedModule);
    const source = ts.transpileModule(fs.readFileSync(absolute, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      fileName: absolute,
    }).outputText;
    const localRequire = (specifier) => {
      if (Object.hasOwn(mocks, specifier)) return mocks[specifier];
      if (specifier === "server-only") return {};
      if (specifier.startsWith(".") || specifier.startsWith("@/")) {
        const target = specifier.startsWith("@/") ? path.resolve(testDirectory, "../src", specifier.slice(2)) : path.resolve(path.dirname(absolute), specifier);
        const resolved = [target, `${target}.ts`, `${target}.tsx`].find(f => fs.existsSync(f) && fs.statSync(f).isFile());
        if (!resolved) throw new Error(`Missing test import: ${specifier}`);
        return load(resolved);
      }
      return nodeRequire(specifier);
    };
    vm.runInThisContext(`(function(require,module,exports){${source}\n})`, { filename: absolute })(localRequire, loadedModule, loadedModule.exports);
    return loadedModule.exports;
  }
  return load;
}

