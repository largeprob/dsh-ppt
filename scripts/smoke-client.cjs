#!/usr/bin/env node
/**
 * Smoke test for the built browser bundle (`lib/client.js`).
 *
 * The DSH page loads a plugin client bundle through `__ModuleLoader__.load` and
 * expects it to register **the package name**; the module also runs library
 * top-level code in a page with no Node globals. This test loads the bundle in
 * Node with minimal DOM stubs so two failure modes surface before publishing:
 *
 *   - `loaded without registering "<package name>"` (id mismatch)
 *   - `ReferenceError: process is not defined` (Node globals leaking in)
 *
 * Usage: node scripts/smoke-client.cjs [path/to/client.js]
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const bundlePath = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'lib', 'client.js');
const expectedId = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).name;
const code = fs.readFileSync(bundlePath, 'utf8');

let entry = null;
const documentStub = {
  querySelector: () => null,
  createElement: () => ({ dataset: {}, textContent: '' }),
  head: { append() {} },
  body: { appendChild() {}, addEventListener() {}, removeEventListener() {} },
  documentElement: { style: {} },
  addEventListener() {},
  removeEventListener() {},
};
const windowStub = {
  __ModuleLoader__: {
    load(m) {
      entry = m;
    },
  },
  document: documentStub,
  location: { href: 'http://localhost/' },
  navigator: { userAgent: 'node' },
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  addEventListener() {},
  removeEventListener() {},
  requestAnimationFrame: (cb) => setTimeout(cb, 0),
  cancelAnimationFrame: (id) => clearTimeout(id),
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
};
globalThis.window = windowStub;
globalThis.document = documentStub;
globalThis.navigator = { userAgent: 'node' };
globalThis.self = windowStub;
globalThis.requestAnimationFrame = windowStub.requestAnimationFrame;
globalThis.cancelAnimationFrame = windowStub.cancelAnimationFrame;
globalThis.getComputedStyle = windowStub.getComputedStyle;
globalThis.matchMedia = windowStub.matchMedia;

function fail(step, error) {
  console.error(`FAIL ${step}:`);
  console.error(error && error.stack ? error.stack.split('\n').slice(0, 8).join('\n') : error);
  process.exit(1);
}

try {
  vm.runInThisContext(code, { filename: bundlePath });
} catch (error) {
  fail('load', error);
}
if (!entry) fail('load', new Error('bundle did not call __ModuleLoader__.load'));
if (entry.id !== expectedId) {
  fail('register', new Error(`registered id "${entry.id}" but the host expects the package name "${expectedId}"`));
}

let mod;
try {
  mod = entry.factory((id) => require(id));
} catch (error) {
  fail('factory', error);
}
if (typeof mod.apply !== 'function') fail('exports', new Error('module does not export apply()'));
if (!Array.isArray(mod.inject)) fail('exports', new Error('module does not export inject[]'));

const effects = [];
const ctx = {
  effect(fn, label) {
    const cleanup = fn();
    effects.push(label);
    return typeof cleanup === 'function' ? cleanup : () => undefined;
  },
  get(name) {
    return name === 'sidebarRightTabs'
      ? {
          register(spec) {
            if (spec.id !== 'dsh-ppt') throw new Error(`unexpected tab id: ${spec.id}`);
            return () => undefined;
          },
        }
      : { inject: () => () => undefined, register: () => () => undefined };
  },
};
try {
  mod.apply(ctx);
} catch (error) {
  fail('apply', error);
}

console.log(`SMOKE PASS ${path.relative(ROOT, bundlePath)}: id=${entry.id} exports=${Object.keys(mod).join(',')} effects=${effects.length}`);
