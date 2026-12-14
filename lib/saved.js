import { readFile, rename, writeFile } from "node:fs/promises";

export function createSavedStore(file) {
  let queue = Promise.resolve();

  function runInOrder(task) {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }

  async function readIds() {
    try {
      return JSON.parse(await readFile(file, "utf8"));
    } catch (err) {
      if (err.code === "ENOENT") return [];
      throw err;
    }
  }

  async function writeIdsAtomically(ids) {
    const temp = `${file}.tmp`;
    await writeFile(temp, JSON.stringify(ids, null, 2) + "\n");
    await rename(temp, file);
  }

  return {
    list: () => runInOrder(readIds),

    add: (jobId) =>
      runInOrder(async () => {
        const ids = await readIds();
        if (ids.includes(jobId)) return false;
        await writeIdsAtomically([...ids, jobId]);
        return true;
      }),

    remove: (jobId) =>
      runInOrder(async () => {
        const ids = await readIds();
        if (!ids.includes(jobId)) return false;
        await writeIdsAtomically(ids.filter((id) => id !== jobId));
        return true;
      }),
  };
}
