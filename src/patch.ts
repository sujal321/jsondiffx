import type { Json } from "./json.js";
import { deepEqual, isObject, toPointer } from "./json.js";

/**
 * RFC 6902 JSON Patch operations.
 */
export type Op =
  | { op: "add"; path: string; value: Json }
  | { op: "remove"; path: string }
  | { op: "replace"; path: string; value: Json }
  | { op: "move"; from: string; path: string }
  | { op: "copy"; from: string; path: string }
  | { op: "test"; path: string; value: Json };

export type Patch = Op[];

export class PatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PatchError";
  }
}

/**
 * Produce a minimal RFC 6902 patch that transforms `before` into `after`.
 *
 * Strategy:
 *  - For matching object keys, recurse.
 *  - For arrays, use an LCS-based alignment so that edits to existing
 *    items generate `replace` ops rather than `remove`/`add` pairs.
 *  - Missing/extra keys/indices become `remove` and `add`.
 */
export function diff(before: Json, after: Json): Patch {
  const ops: Patch = [];
  walk(before, after, [], ops);
  return ops;
}

function walk(a: Json, b: Json, path: ReadonlyArray<string | number>, ops: Patch): void {
  if (deepEqual(a, b)) return;

  if (Array.isArray(a) && Array.isArray(b)) {
    diffArray(a, b, path, ops);
    return;
  }
  if (isObject(a) && isObject(b)) {
    diffObject(a, b, path, ops);
    return;
  }

  // Type changed or scalars differ.
  if (path.length === 0) {
    ops.push({ op: "replace", path: "", value: b });
    return;
  }
  ops.push({ op: "replace", path: toPointer(path), value: b });
}

function diffObject(
  a: Record<string, Json>,
  b: Record<string, Json>,
  path: ReadonlyArray<string | number>,
  ops: Patch,
): void {
  for (const key of Object.keys(a)) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) {
      ops.push({ op: "remove", path: toPointer([...path, key]) });
    }
  }
  for (const key of Object.keys(b)) {
    const sub: Json = b[key];
    if (!Object.prototype.hasOwnProperty.call(a, key)) {
      ops.push({ op: "add", path: toPointer([...path, key]), value: sub });
    } else {
      walk(a[key], sub, [...path, key], ops);
    }
  }
}

type Step =
  | { kind: "keep"; ai: number; bj: number }
  | { kind: "replace"; ai: number; bj: number }
  | { kind: "remove"; ai: number }
  | { kind: "insert"; bj: number };

function diffArray(
  a: Json[],
  b: Json[],
  path: ReadonlyArray<string | number>,
  ops: Patch,
): void {
  const n = a.length;
  const m = b.length;

  // LCS table of deepEqual items.
  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0),
  );
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = deepEqual(a[i], b[j])
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  // Walk LCS forward to produce an alignment as a sequence of steps.
  const steps: Step[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (deepEqual(a[i], b[j])) {
      steps.push({ kind: "keep", ai: i, bj: j });
      i++;
      j++;
    } else if (dp[i + 1][j] > dp[i][j + 1]) {
      steps.push({ kind: "remove", ai: i });
      i++;
    } else {
      steps.push({ kind: "insert", bj: j });
      j++;
    }
  }
  while (i < n) {
    steps.push({ kind: "remove", ai: i });
    i++;
  }
  while (j < m) {
    steps.push({ kind: "insert", bj: j });
    j++;
  }

  // Collapse adjacent `remove`+`insert` or `insert`+`remove` at the
  // same logical position into a single `replace`.
  for (let k = 0; k + 1 < steps.length; k++) {
    const s = steps[k];
    const t = steps[k + 1];
    let replaced: Step | null = null;
    if (s.kind === "remove" && t.kind === "insert" && s.ai + 1 === t.bj) {
      replaced = { kind: "replace", ai: s.ai, bj: t.bj };
    } else if (
      s.kind === "insert" &&
      t.kind === "remove" &&
      s.bj === t.ai + 1
    ) {
      replaced = { kind: "replace", ai: t.ai, bj: s.bj };
    }
    if (replaced) {
      steps[k] = replaced;
      steps.splice(k + 1, 1);
    }
  }

  // Translate the alignment into ops. A `keep` step is a no-op; a
  // standalone `remove` or `insert` becomes a single op; an adjacent
  // `remove`+`insert` (or vice versa) at the same current index is
  // collapsed into a single `replace`.
  //
  // Current-index math, walked left-to-right:
  //   - Each remove shifts later indices down by one (in `a`).
  //   - Each insert does not shift later target indices (it just
  //     inserts a slot for a new `b` item).
  //   - So the current index of any non-keep step is
  //     `origIndex - removesSeenSoFar`.
  const replacements: { ai: number; bj: number }[] = [];
  const removes: number[] = [];
  const inserts: { bj: number; value: Json }[] = [];
  let removesSeen = 0;
  // First pass: classify steps.
  for (const step of steps) {
    if (step.kind === "keep") continue;
    if (step.kind === "replace") {
      replacements.push({ ai: step.ai, bj: step.bj });
    } else if (step.kind === "remove") {
      removes.push(step.ai);
    } else {
      inserts.push({ bj: step.bj, value: b[step.bj] });
    }
  }
  // Pair removes with inserts at the same current position into
  // replaces, then emit any leftover removes / inserts.
  // Sort removes by original index ascending and inserts by original
  // bj ascending. We process in step order, but track which removes
  // and inserts are still pending.
  const removeQueue = removes.slice().sort((x, y) => x - y);
  const insertQueue = inserts.slice().sort((x, y) => x.bj - y.bj);
  const usedRemoves = new Set<number>();
  const usedInserts = new Set<number>();
  // Try to pair each remove with an insert whose current index
  // (bj - removesBefore(bj)) equals the remove's current index
  // (ai - removesBefore(ai)). For LCS-aligned inputs this is
  // usually trivial.
  for (let ri = 0; ri < removeQueue.length; ri++) {
    const ai = removeQueue[ri];
    const removesBeforeAi = removeQueue.slice(0, ri).filter((x) => x < ai).length;
    const currentIdx = ai - removesBeforeAi;
    // Find an unused insert whose current index equals currentIdx.
    for (let ii = 0; ii < insertQueue.length; ii++) {
      if (usedInserts.has(ii)) continue;
      const ins = insertQueue[ii];
      const removesBeforeBj = removeQueue
        .slice(0, ri)
        .concat(removeQueue.slice(ri + 1))
        .filter((x) => x < ins.bj).length;
      if (ins.bj - removesBeforeBj === currentIdx) {
        // Pair: emit replace.
        replacements.push({ ai, bj: ins.bj });
        usedRemoves.add(ri);
        usedInserts.add(ii);
        break;
      }
    }
  }
  // Emit remaining removes at their original indices, highest first
  // so earlier indices remain valid as we mutate.
  for (const ai of removeQueue.filter((_, i) => !usedRemoves.has(i)).sort((x, y) => y - x)) {
    ops.push({ op: "remove", path: toPointer([...path, ai]) });
  }
  // Emit remaining replacements.
  for (const { ai, bj } of replacements) {
    ops.push({ op: "replace", path: toPointer([...path, ai]), value: b[bj] });
  }
  // Emit remaining inserts at their current index in the partially-
  // mutated array. We need to track how many removals (in original
  // `a` indices) have happened before this insert.
  const finalRemoves = removeQueue.filter((_, i) => !usedRemoves.has(i));
  for (let ii = 0; ii < insertQueue.length; ii++) {
    if (usedInserts.has(ii)) continue;
    const ins = insertQueue[ii];
    const removedBefore = finalRemoves.filter((x) => x < ins.bj).length;
    const cur = ins.bj - removedBefore;
    ops.push({
      op: "add",
      path: toPointer([...path, Math.max(0, cur)]),
      value: ins.value,
    });
  }
}

/**
 * Apply an RFC 6902 patch to a document. Mutates and returns `doc`.
 * Throws PatchError if the patch cannot be applied.
 */
export function apply<T extends Json>(doc: T, patch: Patch): T {
  for (const op of patch) {
    applyOp(doc, op);
  }
  return doc;
}

function applyOp(root: Json, op: Op): void {
  switch (op.op) {
    case "test": {
      const actual = getPointer(root, op.path);
      if (!deepEqual(actual, op.value)) {
        throw new PatchError(`test failed at ${op.path || "/"}`);
      }
      return;
    }
    case "add":
    case "replace": {
      setPointer(root, op.path, op.value, op.op === "add");
      return;
    }
    case "remove": {
      removePointer(root, op.path);
      return;
    }
    case "move": {
      if (op.from === op.path) return;
      const value = getPointer(root, op.from);
      removePointer(root, op.from);
      setPointer(root, op.path, value, true);
      return;
    }
    case "copy": {
      const value = getPointer(root, op.from);
      setPointer(root, op.path, value, true);
      return;
    }
  }
}

function parsePointer(path: string): string[] {
  if (path === "") return [];
  if (!path.startsWith("/")) {
    throw new PatchError(`invalid JSON Pointer: ${path}`);
  }
  return path.slice(1).split("/").map((t) => t.replace(/~1/g, "/").replace(/~0/g, "~"));
}

function getPointer(root: Json, path: string): Json {
  const tokens = parsePointer(path);
  let cur: Json = root;
  for (const tok of tokens) {
    if (Array.isArray(cur)) {
      const idx = Number(tok);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) {
        throw new PatchError(`pointer ${path}: array index out of range: ${tok}`);
      }
      cur = cur[idx] as Json;
    } else if (isObject(cur)) {
      if (!Object.prototype.hasOwnProperty.call(cur, tok)) {
        throw new PatchError(`pointer ${path}: missing key: ${tok}`);
      }
      cur = cur[tok];
    } else {
      throw new PatchError(`pointer ${path}: cannot descend into non-container`);
    }
  }
  return cur;
}

function setPointer(root: Json, path: string, value: Json, isAdd: boolean): void {
  const tokens = parsePointer(path);
  if (tokens.length === 0) {
    throw new PatchError("cannot replace root via setPointer; replace whole document");
  }
  const parentPath = tokens.length === 1 ? "" : "/" + tokens.slice(0, -1).join("/");
  const parent = getPointer(root, parentPath);
  const last = tokens[tokens.length - 1];
  if (Array.isArray(parent)) {
    const idx = Number(last);
    if (last === "-") {
      parent.push(value);
      return;
    }
    if (!Number.isInteger(idx) || idx < 0) {
      throw new PatchError(`pointer ${path}: invalid array index: ${last}`);
    }
    if (isAdd) {
      if (idx > parent.length) {
        throw new PatchError(`pointer ${path}: index ${idx} out of bounds (len ${parent.length})`);
      }
      parent.splice(idx, 0, value);
    } else {
      if (idx >= parent.length) {
        throw new PatchError(`pointer ${path}: index ${idx} out of bounds (len ${parent.length})`);
      }
      parent[idx] = value;
    }
    return;
  }
  if (isObject(parent)) {
    if (!isAdd && !Object.prototype.hasOwnProperty.call(parent, last)) {
      throw new PatchError(`pointer ${path}: cannot replace missing key: ${last}`);
    }
    parent[last] = value;
    return;
  }
  throw new PatchError(`pointer ${path}: parent is not a container`);
}

function removePointer(root: Json, path: string): void {
  const tokens = parsePointer(path);
  if (tokens.length === 0) {
    throw new PatchError("cannot remove root");
  }
  const parentPath = tokens.length === 1 ? "" : "/" + tokens.slice(0, -1).join("/");
  const parent = getPointer(root, parentPath);
  const last = tokens[tokens.length - 1];
  if (Array.isArray(parent)) {
    const idx = Number(last);
    if (!Number.isInteger(idx) || idx < 0 || idx >= parent.length) {
      throw new PatchError(`pointer ${path}: array index out of range: ${last}`);
    }
    parent.splice(idx, 1);
    return;
  }
  if (isObject(parent)) {
    if (!Object.prototype.hasOwnProperty.call(parent, last)) {
      throw new PatchError(`pointer ${path}: missing key: ${last}`);
    }
    delete parent[last];
    return;
  }
  throw new PatchError(`pointer ${path}: parent is not a container`);
}
