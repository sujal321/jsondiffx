import { test } from "node:test";
import assert from "node:assert/strict";
import { deepEqual, toPointer, escapeToken } from "../src/json.js";

test("deepEqual primitives", () => {
  assert.equal(deepEqual(1, 1), true);
  assert.equal(deepEqual("a", "a"), true);
  assert.equal(deepEqual(null, null), true);
  assert.equal(deepEqual(1, "1" as unknown as number), false);
});

test("deepEqual arrays and objects", () => {
  assert.equal(deepEqual([1, 2, 3], [1, 2, 3]), true);
  assert.equal(deepEqual([1, 2], [1, 2, 3]), false);
  assert.equal(deepEqual({ a: 1, b: { c: 2 } }, { a: 1, b: { c: 2 } }), true);
  assert.equal(deepEqual({ a: 1 }, { a: 2 }), false);
});

test("toPointer escapes per RFC 6901", () => {
  assert.equal(toPointer([]), "");
  assert.equal(toPointer(["a", "b"]), "/a/b");
  assert.equal(toPointer(["a/b", "~c"]), "/a~1b/~0c");
  assert.equal(escapeToken("a/b"), "a~1b");
  assert.equal(escapeToken("a~b"), "a~0b");
});
