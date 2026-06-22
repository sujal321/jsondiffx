# jsondiffx

> A fast, dependency-free TypeScript CLI + library for **diffing**, **patching**, and **merging** JSON files. Patches follow [RFC 6902](https://datatracker.ietf.org/doc/html/rfc6902); pointers follow [RFC 6901](https://datatracker.ietf.org/doc/html/rfc6901).

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

`jsondiffx` is the tool you reach for when JSON-shaped config, API responses, or fixtures need to be compared, transformed, or combined — without pulling in a heavyweight dependency. It runs on Node 18+ with zero runtime deps.

## Features

- **Diff** two JSON documents into a minimal **RFC 6902 JSON Patch**.
  - Object changes use `add` / `remove` / `replace` only where needed.
  - Array changes are aligned with a longest-common-subsequence pass so edits to existing items become `replace` ops rather than churn-heavy remove/add pairs.
- **Apply** any RFC 6902 patch — including `add`, `remove`, `replace`, `move`, `copy`, and `test`.
- **Deep-merge** two documents: objects recurse, arrays in the overlay replace wholesale, `null` clears a value.
- **Strict TypeScript** library with no runtime dependencies.
- **CLI** subcommands for shell pipelines and CI scripts.
- **Node test runner** suite (no Jest/Mocha required).

## Installation

### As a CLI

```bash
# Run without installing (recommended for one-off use)
npx jsondiffx --help

# Or install globally
npm install -g jsondiffx
jsondiffx --help
```

### As a library

```bash
npm install jsondiffx
```

```ts
import { diff, apply, merge } from "jsondiffx";

const before = { user: { name: "alice", age: 30 }, tags: ["a", "b"] };
const after  = { user: { name: "alice", age: 31 }, tags: ["a", "b", "c"] };

const patch = diff(before, after);
// [{ op: "replace", path: "/user/age", value: 31 },
//  { op: "add",     path: "/tags/2",    value: "c"  }]

apply(before, patch); // mutate `before` in place to match `after`

merge({ a: { x: 1 } }, { a: { y: 2 }, b: 3 });
// → { a: { x: 1, y: 2 }, b: 3 }
```

## CLI Usage

### `diff` — produce a JSON Patch between two files

```bash
jsondiffx diff before.json after.json --pretty
# → writes an RFC 6902 patch array to stdout
```

### `patch` — apply a JSON Patch to a document

```bash
jsondiffx patch config.json changes.json --pretty
# or write to a file
jsondiffx patch config.json changes.json -o config.new.json
```

### `merge` — deep-merge an overlay onto a base

```bash
jsondiffx merge base.json overlay.json --pretty
```

### Options

| Flag            | Description                                  |
| --------------- | -------------------------------------------- |
| `-o, --out`     | Write output to a file instead of stdout.    |
| `--pretty`      | Pretty-print JSON output (2-space indent).   |
| `--help`        | Show the help message.                       |

## Development

```bash
git clone https://github.com/sujal321/jsondiffx.git
cd jsondiffx
npm install
npm run build
npm test
./examples/demo.sh   # end-to-end CLI demo
```

Project layout:

```
src/
  json.ts     # deepEqual + RFC 6901 pointer helpers
  patch.ts    # RFC 6902 diff + apply
  merge.ts    # deep merge
  cli.ts      # CLI entry point
  index.ts    # public exports
tests/        # node:test suites
examples/     # demo.sh end-to-end run
```

## License

MIT © 2026 sujal321 — see [LICENSE](LICENSE).
