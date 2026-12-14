const list = document.getElementById("jobs");
const savedList = document.getElementById("saved");
const search = document.getElementById("search");
const message = document.getElementById("message");

let savedIds = new Set();
let newestShowRequest = 0;

async function api(path, options) {
  const res = await fetch(path, options);
  const body = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body;
}

function describe(job) {
  return `${job.title} at ${job.company}, ${job.location}. Rs ${job.stipend.toLocaleString("en-IN")} a month.`;
}

function jobItem(job, label, action) {
  const li = document.createElement("li");
  const text = document.createElement("span");
  text.textContent = describe(job);
  const button = document.createElement("button");
  button.textContent = label;
  button.setAttribute("aria-label", `${label}: ${job.title} at ${job.company}`);
  if (action) {
    button.addEventListener("click", async () => {
      button.disabled = true;
      await run(() => action(job.id));
      button.disabled = false;
    });
  } else {
    button.disabled = true;
  }
  li.append(text, button);
  return li;
}

async function show(query = "") {
  const request = ++newestShowRequest;
  const jobs = await api(`/api/jobs?q=${encodeURIComponent(query)}`);
  const newerRequestStarted = request !== newestShowRequest;
  if (newerRequestStarted) return;
  list.replaceChildren(
    ...jobs.map((job) => (savedIds.has(job.id) ? jobItem(job, "Saved") : jobItem(job, "Save", saveJob))),
  );
}

async function showSaved() {
  const jobs = await api("/api/saved");
  savedIds = new Set(jobs.map((job) => job.id));
  if (jobs.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "No saved jobs yet. Press Save on a job to keep it here.";
    return savedList.replaceChildren(empty);
  }
  savedList.replaceChildren(...jobs.map((job) => jobItem(job, "Remove", removeJob)));
}

async function saveJob(jobId) {
  await api("/api/saved", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId }),
  });
  await refresh();
}

async function removeJob(jobId) {
  await api(`/api/saved/${encodeURIComponent(jobId)}`, { method: "DELETE" });
  await refresh();
}

async function refresh() {
  await showSaved();
  await show(search.value);
}

async function run(action) {
  message.textContent = "";
  try {
    await action();
  } catch (err) {
    message.textContent = err.message;
  }
}

search.addEventListener("input", () => run(() => show(search.value)));
run(refresh);
