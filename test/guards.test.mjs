import { test } from "node:test";
import assert from "node:assert/strict";
import { numericId, checkCount } from "../scripts/pull-getro.mjs";

test("a network id must be digits only, so it can never change the request path", () => {
  assert.equal(numericId(123, "id"), "123");
  assert.equal(numericId(" 45 ", "id"), "45");
  for (const bad of ["1/contacts?x=", "../contacts", "", null, "12a", "1 2"]) assert.throws(() => numericId(bad, "id"), /must be a number/);
});

test("an empty or sharply smaller pull is refused", () => {
  assert.throws(() => checkCount(0, 0), /no jobs/);
  assert.throws(() => checkCount(0, 84), /no jobs/);
  assert.throws(() => checkCount(41, 84), /under half/);
  checkCount(42, 84); // exactly half is allowed
  checkCount(84, 0); // first pull, nothing to protect
  checkCount(120, 84);
});
