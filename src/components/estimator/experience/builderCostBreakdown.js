export function builderCostBreakdown(total, rows) {
  if (!Number.isFinite(total) || !Array.isArray(rows) || !rows.length
    || rows.some(({ amount }) => !Number.isFinite(amount))) return null;
  const sum = rows.reduce((acc, row) => acc + row.amount, 0);
  return Number.isFinite(sum) && Math.abs(sum - total) < 0.000001 ? rows : null;
}
