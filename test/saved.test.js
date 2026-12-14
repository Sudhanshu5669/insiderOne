import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createSavedStore } from "../lib/saved.js";

async function tempSavedFile(t) {
  const dir = await mkdtemp(join(tmpdir(), "job-board-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, "saved.json");
}

const readIds = async (file) => JSON.parse(await readFile(file, "utf8"));

test("a store with no file yet has nothing saved", async (t) => {
  const store = createSavedStore(await tempSavedFile(t));
  assert.deepEqual(await store.list(), []);
});

test("add keeps ids in the order they were saved, in the file", async (t) => {
  const file = await tempSavedFile(t);
  const store = createSavedStore(file);
  assert.equal(await store.add("j3"), true);
  assert.equal(await store.add("j1"), true);
  assert.deepEqual(await store.list(), ["j3", "j1"]);
  assert.deepEqual(await readIds(file), ["j3", "j1"]);
  assert.deepEqual(await readdir(dirname(file)), ["saved.json"], "no temp file is left behind");
});

test("adding an id twice keeps one copy and returns false the second time", async (t) => {
  const store = createSavedStore(await tempSavedFile(t));
  assert.equal(await store.add("j1"), true);
  assert.equal(await store.add("j1"), false);
  assert.deepEqual(await store.list(), ["j1"]);
});

test("remove takes the id out, and returns false if it was not saved", async (t) => {
  const store = createSavedStore(await tempSavedFile(t));
  await store.add("j1");
  await store.add("j2");
  assert.equal(await store.remove("j1"), true);
  assert.equal(await store.remove("j1"), false);
  assert.deepEqual(await store.list(), ["j2"]);
});

test("a new store on the same file sees what was saved before", async (t) => {
  const file = await tempSavedFile(t);
  await createSavedStore(file).add("j5");
  assert.deepEqual(await createSavedStore(file).list(), ["j5"]);
});

test("saves made at the same moment are all kept, in order", async (t) => {
  const store = createSavedStore(await tempSavedFile(t));
  const ids = ["j1", "j2", "j3", "j4", "j5", "j6", "j7", "j8"];
  await Promise.all(ids.map((id) => store.add(id)));
  assert.deepEqual(await store.list(), ids);
});

test("a broken file is reported, not wiped, and the store recovers once it is fixed", async (t) => {
  const file = await tempSavedFile(t);
  await writeFile(file, "{not json");
  const store = createSavedStore(file);
  await assert.rejects(store.list(), SyntaxError);
  await assert.rejects(store.add("j1"), SyntaxError);
  assert.equal(await readFile(file, "utf8"), "{not json");

  await writeFile(file, '["j2"]');
  assert.deepEqual(await store.list(), ["j2"]);
});
