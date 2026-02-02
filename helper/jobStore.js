
const jobs = new Map();

export function createJob() {
  const id = Date.now().toString() + Math.random().toString(16).slice(2);
  const job = {
    id,
    status: "pending", // pending | processing | finished | error
    rowsProcessed: 0,
    // totalRows: null,   // optional
    errors: 0,
    weeklyAggregates: [],
    startedAt: null,
    finishedAt: null,
    message: "",
  };
  jobs.set(id, job);
  return job;
}


export function updateJob(id, patch) {
  const job = jobs.get(id);
  if (!job) return;
  Object.assign(job, patch);
}

export function getJob(id) {
  return jobs.get(id);
}
