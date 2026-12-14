# Job board starter

A small job board for an insiderOne work sample. It is made up: the jobs and
companies are not real.

## Run it

You need Node 20 or newer. There are no packages to install.

```
npm start      # then open http://localhost:3000
npm test       # runs the tests in test/
```

Set `PORT` to use another port, for example `PORT=3456 npm start`.

## What is here

- `server.js`: the web server. It serves the page, the jobs API and the saved jobs API.
- `lib/jobs.js`: reading and searching the jobs. Pure functions.
- `lib/saved.js`: the saved jobs store, kept in `saved.json`.
- `jobs.json`: the jobs.
- `public/`: the page and its script.
- `test/`: tests, using Node's built-in test runner.

## Saved jobs

### What I built

Students can save the jobs they like and come back to them later.

- Every job in the list has a **Save** button. Once a job is saved, its button
  reads **Saved** and is greyed out.
- Under the list, a **Saved jobs** section shows every saved job in the order
  it was saved, each with a **Remove** button.
- Saved jobs are kept in `saved.json` next to `server.js`, so they are still
  there after a page reload or a server restart. The file is made on the first
  save and is ignored by git.
- If anything goes wrong, the page shows the server's error message above the
  search box.

The API:

| Request | Success | Errors |
| --- | --- | --- |
| `GET /api/saved` | `200` with the saved jobs and their details | |
| `POST /api/saved` with `{ "jobId": "j1" }` | `201` with the job. `200` if it was already saved, still one copy. | `404` if no job has that id. `400` if the body is not JSON with a `jobId` string. `413` if the body is over 10 KB. |
| `DELETE /api/saved/:jobId` | `204` | `404` if that job is not saved |

Every error has a body like `{ "error": "There is no job with the id \"j99\"." }`.

### Running it and the tests

`npm start`, then open http://localhost:3000. `npm test` runs 19 tests:

- `test/saved.test.js` tests the store by itself: order, one copy per job,
  remove, a new store reading an old file, saves at the same moment, and a
  broken file.
- `test/server.test.js` starts the real server on a free port and calls the
  API over HTTP: every success and error in the table above, a restart, and a
  saved job that has since left `jobs.json`.

Each test uses its own temporary `saved.json`, so the tests never touch your
saved jobs.

### One decision: requests take turns with the file

Saving means reading `saved.json`, adding an id and writing the file back. If
two saves arrive together, both can read the old list before either writes, and
the second write then wipes out the first save. So the store runs its reads and
writes one at a time, in the order they arrived (`runInOrder` in
`lib/saved.js`).

I chose this over keeping the list in memory and writing it out now and then,
because the file stays the one place the truth lives, and a request only gets
its answer once its change is on disk. A test sends 8 saves at the same moment
and checks that all 8 are kept. With the turn-taking taken out, that test fails
(when I tried it, only 1 of the 8 saves was left), so it really does catch the
problem.

Each write also goes to `saved.json.tmp` first and is then renamed over
`saved.json`. A rename is all or nothing, so a crash part way through a write
cannot leave half a file. If the file is ever broken anyway, the API says so
and leaves it alone rather than starting again with an empty list, so no saved
jobs are thrown away silently.

The store keeps only job ids, not copies of the jobs. `jobs.json` stays the one
source of job details, so a changed stipend shows up in the saved list too. A
saved job that has left `jobs.json` is simply not listed, and it can still be
removed.

### What I would do next

- **One list per student.** Right now everyone who uses the server shares one
  saved list. Students need to sign in, or at least each browser needs its own
  id, so that each student has their own list.
- **A database once there are many students.** One JSON file read and written
  in turn is right for this size but will not scale. SQLite (`node:sqlite`,
  built into newer versions of Node) would keep the no-packages setup.
- **A browser test for the page.** I checked the page by hand in Chrome: save,
  a double click, reload, remove and search. An automated browser test would
  need a package such as Playwright, which this starter avoids.
