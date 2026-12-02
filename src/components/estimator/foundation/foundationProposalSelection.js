export const hasFoundationGeometry = (row) => Boolean(Number(row.length_inches) || Number(row.diameter) || Number(row.depth_inches));

export function selectFoundationProposal(proposal, excluded) {
  const items = [];
  const positions = new Map();
  for (const [index, row] of proposal.items.entries()) {
    if (excluded.has(`item-${index}`) || !hasFoundationGeometry(row)) continue;
    positions.set(index + 1, items.length + 1);
    items.push({ ...row, quantity: Number(row.quantity) || 1 });
  }
  const poles = [];
  for (const [index, row] of proposal.poles.entries()) {
    if (excluded.has(`pole-${index}`) || !Number(row.height_inches)) continue;
    if (row.mounts_to == null || row.mounts_to === "") {
      poles.push(row);
      continue;
    }
    const position = positions.get(Number(row.mounts_to));
    if (position === undefined) {
      return { error: `Pole ${index + 1} needs foundation ${row.mounts_to}. Include that foundation, change the mount, or deselect the pole.` };
    }
    poles.push({ ...row, mounts_to: position });
  }
  return { items, poles };
}
