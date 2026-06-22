#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { diff, apply, merge } from "./index.js";
import type { Json, Patch } from "./index.js";

type Args = {
  command: string;
  positionals: string[];
  flags: Record<string, string | boolean>;
};

function parseArgs(argv: string[]): Args {
  const [, , cmd, ...rest] = argv;
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = rest[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(a);
    }
  }
  return { command: cmd ?? "help", positionals, flags };
}

function loadJson(p: string): Json {
  const text = readFileSync(resolve(p), "utf8");
  return JSON.parse(text) as Json;
}

function writeOut(p: string | undefined, text: string): void {
  if (p && p !== "-") {
    writeFileSync(resolve(p), text);
  } else {
    process.stdout.write(text);
  }
}

const HELP = `jsondiffx — diff, patch, and merge JSON files (RFC 6902)

Usage:
  jsondiffx diff <before.json> <after.json>          Print a JSON Patch (RFC 6902)
  jsondiffx diff <before.json> <after.json> --pretty Pretty-print the patch
  jsondiffx patch <doc.json> <patch.json> [-o out]   Apply a patch to a document
  jsondiffx merge <base.json> <overlay.json> [-o out] Deep-merge two documents

Options:
  -o, --out <file>      Write result to a file instead of stdout
  --pretty              Pretty-print output JSON
  --help                Show this help
`;

function main(): void {
  const { command, positionals, flags } = parseArgs(process.argv);

  if (flags.help || command === "help" || command === "--help" || command === "-h") {
    process.stdout.write(HELP);
    return;
  }

  const pretty = Boolean(flags.pretty);
  const out = typeof flags.out === "string" ? flags.out : undefined;
  const indent = pretty ? 2 : undefined;
  const stringify = (v: unknown): string => JSON.stringify(v, null, indent);

  try {
    if (command === "diff") {
      const [a, b] = positionals;
      if (!a || !b) throw new Error("usage: jsondiffx diff <before.json> <after.json>");
      const before = loadJson(a);
      const after = loadJson(b);
      const patch = diff(before, after);
      writeOut(out, stringify(patch) + "\n");
      return;
    }

    if (command === "patch") {
      const [docPath, patchPath] = positionals;
      if (!docPath || !patchPath) {
        throw new Error("usage: jsondiffx patch <doc.json> <patch.json> [-o out]");
      }
      const doc = loadJson(docPath);
      const patch = loadJson(patchPath) as unknown as Patch;
      if (!Array.isArray(patch)) throw new Error("patch file must be a JSON array of operations");
      const result = apply(doc, patch);
      writeOut(out, stringify(result) + "\n");
      return;
    }

    if (command === "merge") {
      const [basePath, overlayPath] = positionals;
      if (!basePath || !overlayPath) {
        throw new Error("usage: jsondiffx merge <base.json> <overlay.json> [-o out]");
      }
      const base = loadJson(basePath);
      const overlay = loadJson(overlayPath);
      const result = merge(base, overlay);
      writeOut(out, stringify(result) + "\n");
      return;
    }

    process.stderr.write(`unknown command: ${command}\n\n${HELP}`);
    process.exitCode = 2;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`error: ${msg}\n`);
    process.exitCode = 1;
  }
}

main();
