// What actually put a sync run in "needs review" — one plain-language line per
// review reason, so the notification never just says "needs review" with
// "No changes" beside it and no explanation.
const REVIEW_COUNTERS = [
  ["local_pending_preserved", "record kept its Base44 edits because Smartsheet also changed"],
  ["snapshot_review_required", "record needs its sync baseline reviewed"],
  ["assignee_translation_review_required", "assignee name could not be matched to a team member"],
  ["duplicate_groups_flagged_for_review", "duplicate record group"],
  ["orphans_flagged_for_review", "Smartsheet row is missing in Base44"],
  ["missing_remote_rows_preserved", "row is missing in Smartsheet but kept in Base44"],
  ["create_attempts_need_review", "new record create needs review"],
  ["existing_link_claims_need_review", "Smartsheet row link needs review"],
  ["new_workorder_imports_held_for_create_review", "new Smartsheet row held for review"],
  ["new_workorder_imports_held_for_link_review", "new Smartsheet row link held for review"],
  ["conflicts", "conflicting record"],
];

// Only these reasons have a "choose which value to keep" decision on the Sync
// Conflict Review page. Every other reason is a mapping or row-link problem
// that page cannot resolve, so it must not sit under that link.
const FIELD_CONFLICT_KEYS = new Set(["local_pending_preserved", "conflicts"]);

const countOf = (result, key) => Math.max(0, Number(result?.[key]) || 0);

export function syncReviewCount(result) {
  return REVIEW_COUNTERS.reduce((sum, [key]) => sum + countOf(result, key), 0);
}

export function syncReviewItems(results = []) {
  return REVIEW_COUNTERS
    .map(([key, label]) => ({
      key,
      label,
      count: results.reduce((sum, result) => sum + countOf(result, key), 0),
    }))
    .filter((item) => item.count > 0);
}

// Splits the reasons into the ones a value decision can settle and the ones
// that need a different fix, so the card never promises a choice it can't show.
export function syncReviewGroups(results = []) {
  const items = syncReviewItems(results);
  return {
    conflicts: items.filter((item) => FIELD_CONFLICT_KEYS.has(item.key)),
    other: items.filter((item) => !FIELD_CONFLICT_KEYS.has(item.key)),
  };
}