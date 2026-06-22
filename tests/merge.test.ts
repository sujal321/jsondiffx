import { test } from "node:test";
import assert from "node:assert/strict";
import { merge } from "../src/merge.js";

test("merges objects recursively", () => {
  const base = { a: 1, b: { x: 1, y: 2 } };
  const overlay = { b: { y: 20, z: 3 }, c: "hi" };
  assert.deepEqual(merge(base, overlay), {
    a: 1,
    b: { x: 1, y: 20, z: 3 },
    c: "hi",
  });
});

test("overlay arrays replace base arrays wholesale", () => {
  const base = { list: [1, 2, 3] };
  const overlay = { list: [9] };
  assert.deepEqual(merge(base, overlay), { list: [9] });
});

test("null in overlay clears a base value", () => {
  const base = { a: 1, b: 2 };
  const overlay = { a: null };
  assert.deepEqual(merge(base, overlay), { a: null, b: 2 });
});

test("scalars replace", () => {
  assert.deepEqual(merge({ a: 1 }, { a: 2 }), { a: 2 });
  assert.deepEqual(merge({ a: 1 }, { a: { nested: true } }), { a: { nested: true } });
});
