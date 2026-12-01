import { localDateStamp, quoteExpirationDate } from "../quoteLifecycle";

// X1-08 — "My work" buckets for Sales Home. Pure: takes projected queue rows
// (fetchEstimateQueueBundle / ESTIMATE_QUEUE_FIELDS) and returns the work
// groupings the home cards render. `follow_up_date` may be absent on rows
// served before the field reached the projection — treated as unset.

export const MY_WORK_CAP = 8;

const TERMINAL = new Set(["approved", "cancelled", "archived"]);

const norm = (v) => String(v || "").trim().toLowerCase();

export function isMine(row, me = {}) {
  const email = norm(me.email);
  const name = norm(me.name);
  return (
    (email && (norm(row?.salesperson_email) === email || norm(row?.created_by) === email)) ||
    (name && norm(row?.salesperson) === name)
  );
}

const byUpdatedDesc = (a, b) =>
  String(b?.updated_date || b?.created_date || "").localeCompare(String(a?.updated_date || a?.created_date || ""));

const daysFrom = (today, days) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(today || ""));
  if (!match) return "";
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  d.setDate(d.getDate() + days);
  return localDateStamp(d);
};

export function expirationOf(row) {
  const validDays = row?.quote_valid_days ?? row?.valid_days;
  return quoteExpirationDate(row?.quote_issue_date, validDays);
}

const bucket = (list, sort = byUpdatedDesc) => ({
  count: list.length,
  rows: [...list].sort(sort).slice(0, MY_WORK_CAP),
});

export function myWorkBuckets(rows, { me = {}, today = localDateStamp(), mineOnly = true } = {}) {
  const alive = (Array.isArray(rows) ? rows : []).filter((r) => r && r.deleted !== true);
  const scoped = mineOnly ? alive.filter((r) => isMine(r, me)) : alive;
  const soon = daysFrom(today, 7);
  const status = (r) => String(r?.status || "draft").toLowerCase();

  const expiring = scoped
    .filter((r) => status(r) === "sent")
    .map((r) => ({ row: r, exp: expirationOf(r) }))
    .filter(({ exp }) => exp && soon && exp <= soon)
    .sort((a, b) => a.exp.localeCompare(b.exp))
    .map(({ row }) => row);

  const followups = scoped
    .filter((r) => r.follow_up_date && String(r.follow_up_date) <= String(today) && !TERMINAL.has(status(r)))
    .sort((a, b) => String(a.follow_up_date).localeCompare(String(b.follow_up_date)));

  return {
    drafts: bucket(scoped.filter((r) => !r.status || status(r) === "draft")),
    awaiting: bucket(scoped.filter((r) => status(r) === "sent")),
    expiring: {
      count: expiring.length,
      rows: expiring.slice(0, MY_WORK_CAP),
    },
    followups: {
      count: followups.length,
      rows: followups.slice(0, MY_WORK_CAP),
    },
    ready_to_convert: bucket(scoped.filter((r) => status(r) === "approved" && !r.work_order_id)),
    sync_issues: bucket(scoped.filter((r) => r.pipeline_sync_pending === true)),
  };
}
