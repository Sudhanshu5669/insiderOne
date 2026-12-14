import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { findJob, loadJobs, searchJobs } from "./lib/jobs.js";
import { createSavedStore } from "./lib/saved.js";

const PORT = Number(process.env.PORT ?? 3000);
const SAVED_FILE = fileURLToPath(new URL("./saved.json", import.meta.url));
const MAX_BODY_BYTES = 10_000;

class ClientError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readJobIdFromBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new ClientError(413, "The request body is too large.");
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    body = null;
  }
  if (typeof body?.jobId !== "string" || body.jobId === "") {
    throw new ClientError(400, 'Send the job to save as JSON, like {"jobId": "j1"}.');
  }
  return body.jobId;
}

function decodeJobIdFromPath(encoded) {
  try {
    return decodeURIComponent(encoded);
  } catch {
    throw new ClientError(400, "That job id is not valid.");
  }
}

export function createApp({ savedFile = SAVED_FILE } = {}) {
  const saved = createSavedStore(savedFile);

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const savedJobPath = url.pathname.match(/^\/api\/saved\/([^/]+)$/);

      if (req.method === "GET" && url.pathname === "/api/jobs") {
        const jobs = await loadJobs();
        return sendJson(res, 200, searchJobs(jobs, url.searchParams.get("q")));
      }
      if (req.method === "GET" && url.pathname === "/api/saved") {
        const [jobs, ids] = await Promise.all([loadJobs(), saved.list()]);
        const jobsStillListed = ids.map((id) => findJob(jobs, id)).filter((job) => job !== null);
        return sendJson(res, 200, jobsStillListed);
      }
      if (req.method === "POST" && url.pathname === "/api/saved") {
        const jobId = await readJobIdFromBody(req);
        const job = findJob(await loadJobs(), jobId);
        if (!job) throw new ClientError(404, `There is no job with the id "${jobId}".`);
        const added = await saved.add(jobId);
        return sendJson(res, added ? 201 : 200, job);
      }
      if (req.method === "DELETE" && savedJobPath) {
        const jobId = decodeJobIdFromPath(savedJobPath[1]);
        if (!(await saved.remove(jobId))) {
          throw new ClientError(404, `The job "${jobId}" is not in your saved jobs.`);
        }
        res.writeHead(204);
        return res.end();
      }
      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/app.js")) {
        const file = url.pathname === "/" ? "index.html" : "app.js";
        const type = file.endsWith(".html") ? "text/html" : "text/javascript";
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
        return res.end(body);
      }
      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      if (err instanceof ClientError) return sendJson(res, err.status, { error: err.message });
      console.error(err);
      sendJson(res, 500, { error: "Something went wrong" });
    }
  });
}

const startedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (startedDirectly) {
  createApp().listen(PORT, () => console.log(`Job board on http://localhost:${PORT}`));
}
