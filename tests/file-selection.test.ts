import { test } from "node:test";
import assert from "node:assert/strict";
import { selectFile } from "../components/file-selection";
import { safeImage, safeMedia } from "../lib/preview-policy";
const order = ["a", "b", "c", "d", "e"];
test("click, Ctrl/Cmd toggle and Shift ranges follow the displayed file order", () => {
  assert.deepEqual(selectFile(order, ["a"], "c", null), ["c"]);
  assert.deepEqual(selectFile(order, ["a"], "c", "a", { toggle: true }), [
    "a",
    "c",
  ]);
  assert.deepEqual(selectFile(order, ["a", "c"], "a", "c", { toggle: true }), [
    "c",
  ]);
  assert.deepEqual(selectFile(order, ["a"], "d", "b", { range: true }), [
    "b",
    "c",
    "d",
  ]);
  assert.deepEqual(
    selectFile(order, ["a"], "b", "d", { range: true, toggle: true }),
    ["a", "b", "c", "d"],
  );
  assert.deepEqual(selectFile(order, ["a"], "c", "missing", { range: true }), [
    "c",
  ]);
});
test("inline previews permit inert image and media formats, not active documents", () => {
  assert.equal(safeImage("image/jpeg"), true);
  assert.equal(safeImage("image/avif"), true);
  assert.equal(safeImage("image/svg+xml"), false);
  assert.equal(safeMedia("video/mp4"), true);
  assert.equal(safeMedia("audio/mpeg"), true);
  for (const type of [
    "text/html",
    "application/javascript",
    "application/pdf",
    "image/svg+xml",
  ]) {
    assert.equal(safeMedia(type), false);
  }
});
