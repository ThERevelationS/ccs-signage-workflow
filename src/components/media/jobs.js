// How a job is named, searched and remembered when choosing where photos go.
const PLACEHOLDER = /^(smartsheet row \d+|\d{4}-\d{2}-\d{2})$/i;
const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

export function describeJob(job) {
  const title = clean(job.title);
  const client = clean(job.client_name);
  const address = clean(job.install_location);
  return {
    id: job.id,
    customer_id: clean(job.customer_id),
    client_name: client || title || "Unnamed job",
    job_title: PLACEHOLDER.test(title) || title.toLowerCase() === client.toLowerCase() ? "" : title,
    job_ref: clean(job.est_inv_at || job.corbridge_invoice_number),
    address: PLACEHOLDER.test(address) ? "" : address,
    stage: clean(job.current_stage),
  };
}

export const jobDetail = (job) => [job.job_ref, job.job_title].filter(Boolean).join(" · ");
export const jobPhotosPath = (id) => `/JobWorkspace?wo=${encodeURIComponent(id)}&tab=photos`;

const RECENT = "ccsPhotoJobs";
export function recentJobs() {
  try {
    const saved = JSON.parse(localStorage.getItem(RECENT) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}
export const rememberJob = (id) => localStorage.setItem(RECENT, JSON.stringify([id, ...recentJobs().filter((known) => known !== id)].slice(0, 6)));

// Every word has to appear somewhere in the job. Without a search, the jobs
// this person used last come first, then open jobs with the newest changes.
export function findJobs(jobs, search, limit = 40) {
  const words = clean(search).toLowerCase().split(" ").filter(Boolean);
  const recent = recentJobs();
  const rank = (job) => {
    const place = recent.indexOf(job.id);
    if (place >= 0) return place;
    return job.completed || job.current_stage === "completed" ? 200 : 100;
  };
  return jobs
    .filter((job) => {
      if (job.deleted) return false;
      const text = [job.client_name, job.title, job.est_inv_at, job.corbridge_invoice_number, job.install_location].join(" ").toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => rank(a) - rank(b) || String(b.updated_date || "").localeCompare(String(a.updated_date || "")))
    .slice(0, limit)
    .map((job) => ({ ...describeJob(job), recent: recent.includes(job.id) }));
}