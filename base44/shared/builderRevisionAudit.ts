// The 'before' half of an immutable Builder price revision is audit evidence:
// it must never be taken from whoever calls the endpoint. This reads it from
// the records that still hold the pre-change state at write time.
//
// Two write orders exist in the estimator:
//  1. The revision is recorded BEFORE the Product price patch (most flows), so
//     the Product still holds the before-values.
//  2. The Product patch lands first (Part Group moves), so the Estimate line —
//     patched only once the revision exists — still holds the before-values.
// Whichever side is still on the before-state is the server-verified truth.

const num = (value: unknown, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

const hasNumber = (value: unknown) =>
  value !== null && value !== undefined && String(value).trim() !== '' && Number.isFinite(Number(value));

const positiveOrNull = (value: unknown) => (hasNumber(value) && Number(value) > 0 ? Number(value) : null);

const sameMoney = (a: unknown, b: unknown) => Math.abs(num(a) - num(b)) <= 0.005;

export type RevisionBeforeState = {
  previous_total_cost: number;
  previous_customer_price: number;
  builder_snapshot_before: Record<string, any>;
  price_snapshot_before: { total: number; customer_price: number };
};

function beforeState(total: number, customer: number, builder: any): RevisionBeforeState {
  const snapshot = builder?.builder_snapshot;
  return {
    previous_total_cost: total,
    previous_customer_price: customer,
    builder_snapshot_before: snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) ? snapshot : {},
    price_snapshot_before: { total, customer_price: customer },
  };
}

export function deriveRevisionBeforeState(revision: any, builder: any, estimateLine: any): RevisionBeforeState {
  const productStillOnBeforeState =
    !sameMoney(builder?.frozen_cost, revision?.new_total_cost) ||
    !sameMoney(builder?.frozen_customer_price, revision?.new_customer_price);

  if (productStillOnBeforeState) {
    // Mirrors how the estimator itself reads a Product's frozen price, so a
    // legacy Product without frozen_cost still resolves to the same numbers.
    const total = num(builder?.frozen_cost, num(estimateLine?.total_snapshot));
    const customer = hasNumber(builder?.frozen_customer_price)
      ? num(builder.frozen_customer_price)
      : num(estimateLine?.customer_price_snapshot, total);
    return beforeState(total, customer, builder);
  }

  // The Product change has already landed, so its values are the 'after' side.
  // The Estimate line is only patched once the revision exists, so it still
  // holds the accepted before-values — unless it already agrees with the
  // Product, which means there was nothing to move and it is no evidence.
  const lineTotal = positiveOrNull(estimateLine?.total_snapshot);
  const lineCustomer = positiveOrNull(estimateLine?.customer_price_snapshot);
  const totalFromLine = lineTotal !== null && !sameMoney(lineTotal, num(builder?.frozen_cost)) ? lineTotal : null;
  const customerFromLine = lineCustomer !== null && !sameMoney(lineCustomer, num(builder?.frozen_customer_price)) ? lineCustomer : null;
  if (totalFromLine !== null || customerFromLine !== null) {
    const total = totalFromLine ?? num(revision?.previous_total_cost, num(builder?.frozen_cost));
    const customer = customerFromLine ?? num(revision?.previous_customer_price, total);
    return beforeState(total, customer, builder);
  }

  // Both records already carry the new price (a retry after the whole change
  // landed): there is nothing left on the server to read, so the caller's
  // numbers are kept rather than inventing a value.
  const total = num(revision?.previous_total_cost);
  const customer = num(revision?.previous_customer_price, total);
  return beforeState(total, customer, builder);
}

/** Revision fields the caller may supply. The before-state is added separately. */
export const CALLER_REVISION_FIELDS = [
  'builder_snapshot_after',
  'changed_parts',
  'new_customer_price',
  'new_total_cost',
  'notes',
  'price_snapshot_after',
  'actor',
  'accepted_by',
  'created_by_user',
];

export function buildRevisionPayload(revision: any, builder: any, estimateLine: any) {
  const cleanRevision: Record<string, unknown> = {};
  for (const key of CALLER_REVISION_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(revision, key)) cleanRevision[key] = revision[key];
  }
  return {
    ...cleanRevision,
    ...deriveRevisionBeforeState(revision, builder, estimateLine),
    reason: revision?.reason,
  };
}