import { test } from "node:test";
import assert from "node:assert/strict";
import { diff, apply, PatchError } from "../src/patch.js";

test("diff produces empty patch for identical values", () => {
  assert.deepEqual(diff({ a: 1 }, { a: 1 }), []);
});

test("diff detects object add/remove/replace", () => {
  const before = { a: 1, b: 2 };
  const after = { a: 1, b: 3, c: 4 };
  const patch = diff(before, after);
  assert.deepEqual(patch, [
    { op: "replace", path: "/b", value: 3 },
    { op: "add", path: "/c", value: 4 },
  ]);
});

test("diff handles nested changes", () => {
  const before = { user: { name: "alice", age: 30 } };
  const after = { user: { name: "alice", age: 31 } };
  const patch = diff(before, after);
  assert.deepEqual(patch, [
    { op: "replace", path: "/user/age", value: 31 },
  ]);
});

test("diff aligns arrays with LCS", () => {
  const before = { items: ["a", "b", "c"] };
  const after = { items: ["a", "B", "c"] };
  const patch = diff(before, after);
  assert.deepEqual(patch, [
    { op: "replace", path: "/items/1", value: "B" },
  ]);
});

test("apply round-trips diff", () => {
  const before = { a: 1, b: { c: [1, 2, 3] } };
  const after = { a: 2, b: { c: [1, 2, 4] }, d: true };
  const patch = diff(before, after);
  const result = apply(JSON.parse(JSON.stringify(before)), patch);
  assert.deepEqual(result, after);
});

test("apply add and remove work", () => {
  const doc = { a: 1 };
  const out = apply(doc, [{ op: "add", path: "/b", value: 2 }]);
  assert.deepEqual(out, { a: 1, b: 2 });
  apply(out, [{ op: "remove", path: "/a" }]);
  assert.deepEqual(out, { b: 2 });
});

test("apply move and copy work", () => {
  const doc: Record<string, unknown> = { a: 1, b: {} };
  apply(doc, [{ op: "copy", from: "/a", path: "/b/x" }]);
  assert.deepEqual(doc, { a: 1, b: { x: 1 } });
  apply(doc, [{ op: "move", from: "/a", path: "/b/y" }]);
  assert.deepEqual(doc, { b: { x: 1, y: 1 } });
});

test("apply test op throws on mismatch", () => {
  assert.throws(() => apply({ a: 1 }, [{ op: "test", path: "/a", value: 2 }]), PatchError);
});

test("apply rejects invalid pointer", () => {
  assert.throws(() => apply({}, [{ op: "add", path: "/missing/x", value: 1 }]), PatchError);
});
