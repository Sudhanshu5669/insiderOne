import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server.js";

async function tempSavedFile(t) {
  const dir = await mkdtemp(join(tmpdir(), "job-board-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, "saved.json");
}

async function startApp(t, savedFile) {
  const server = createApp({ savedFile });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  return async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: typeof body === "string" || body === undefined ? body : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
}

const ids = (jobs) => jobs.map((job) => job.id);

test("GET /api/saved is an empty list at first", async (t) => {
  const api = await startApp(t, await tempSavedFile(t));
  assert.deepEqual(await api("GET", "/api/saved"), { status: 200, body: [] });
});

test("POST /api/saved saves a job, and GET /api/saved lists it with its details", async (t) => {
  const api = await startApp(t, await tempSavedFile(t));

  const saved = await api("POST", "/api/saved", { jobId: "j2" });
  assert.equal(saved.status, 201);
  assert.equal(saved.body.company, "Kite Learning");

  const list = await api("GET", "/api/saved");
  assert.equal(list.status, 200);
  assert.deepEqual(ids(list.body), ["j2"]);
  assert.equal(list.body[0].title, "Frontend Developer Intern");
});

test("saving the same job twice keeps one copy", async (t) => {
  const api = await startApp(t, await tempSavedFile(t));
  assert.equal((await api("POST", "/api/saved", { jobId: "j1" })).status, 201);
  assert.equal((await api("POST", "/api/saved", { jobId: "j1" })).status, 200);
  assert.deepEqual(ids((await api("GET", "/api/saved")).body), ["j1"]);
});

test("saving an unknown job id is a 404 with a clear error, and saves nothing", async (t) => {
  const api = await startApp(t, await tempSavedFile(t));
  const res = await api("POST", "/api/saved", { jobId: "nope" });
  assert.equal(res.status, 404);
  assert.equal(res.body.error, 'There is no job with the id "nope".');
  assert.deepEqual((await api("GET", "/api/saved")).body, []);
});

test("a POST without a usable job id is a 400, not a crash", async (t) => {
  const api = await startApp(t, await tempSavedFile(t));
  for (const body of ["not json", "", "null", "{}", '{"jobId": 7}', '{"jobId": ""}']) {
    const res = await api("POST", "/api/saved", body);
    assert.equal(res.status, 400, `body: ${body}`);
    assert.match(res.body.error, /jobId/);
  }
});

test("DELETE /api/saved/:jobId removes the job from the list", async (t) => {
  const api = await startApp(t, await tempSavedFile(t));
  await api("POST", "/api/saved", { jobId: "j1" });
  await api("POST", "/api/saved", { jobId: "j3" });

  assert.deepEqual(await api("DELETE", "/api/saved/j1"), { status: 204, body: null });
  assert.deepEqual(ids((await api("GET", "/api/saved")).body), ["j3"]);
});

test("removing a job that is not saved is a 404, and a malformed id is a 400", async (t) => {
  const api = await startApp(t, await tempSavedFile(t));
  const res = await api("DELETE", "/api/saved/j1");
  assert.equal(res.status, 404);
  assert.equal(res.body.error, 'The job "j1" is not in your saved jobs.');

  assert.equal((await api("DELETE", "/api/saved/%E0")).status, 400);
});

test("saved jobs are still there after the server restarts", async (t) => {
  const file = await tempSavedFile(t);
  const first = await startApp(t, file);
  await first("POST", "/api/saved", { jobId: "j4" });
  await first("POST", "/api/saved", { jobId: "j5" });

  const second = await startApp(t, file);
  assert.deepEqual(ids((await second("GET", "/api/saved")).body), ["j4", "j5"]);
});

test("a saved job that has left jobs.json is not listed, and can still be removed", async (t) => {
  const file = await tempSavedFile(t);
  await writeFile(file, JSON.stringify(["j1", "gone"]));
  const api = await startApp(t, file);

  assert.deepEqual(ids((await api("GET", "/api/saved")).body), ["j1"]);
  assert.equal((await api("DELETE", "/api/saved/gone")).status, 204);
});
