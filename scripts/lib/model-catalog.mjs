import { findModelInFamilies, validateModelSelection } from './devin-models.mjs';

export function modelEffort(id, familyId) {
  const suffix = String(id || '').slice(String(familyId || '').length).replace(/^-/, '');
  const effort = suffix.match(/(?:^|-)(minimal|low|medium|high|xhigh|max)$/i)?.[1]?.toLowerCase();
  return effort || 'default';
}

export function curateModels(rawFamilies, catalog) {
  const rules = catalog.variant_rules || {};
  const known = catalog.families || {};
  const curated = [];
  const removed = new Map();
  const keptIds = new Set();
  const allowedIds = new Set();

  for (const family of rawFamilies || []) {
    const policy = known[family.id];
    if (policy && !policy.keep) {
      for (const model of family.models || []) removed.set(model.id, policy.reason || 'removed_by_catalog');
      continue;
    }
    const unknown = !policy;
    const models = family.models || [];
    const hasNormal = models.some((model) => !/lightning|ultrafast/i.test(`${model.id} ${model.name}`));
    const variants = models.filter((model) => {
      let reason = null;
      if (rules.drop_priority_variants && /(?:^|-)priority(?:-|$)/i.test(model.id)) reason = 'priority variant';
      else if (model.pricing?.output != null && model.pricing.output > (rules.max_output_usd_per_m ?? 25)) reason = 'output price exceeds catalog limit';
      else if (rules.drop_paid_lightning_when_non_lightning_exists && hasNormal && !model.free && /lightning|ultrafast/i.test(`${model.id} ${model.name}`)) reason = 'paid lightning variant superseded by a normal variant';
      if (reason) removed.set(model.id, reason);
      return !reason;
    }).map((model) => ({ ...model, effort: modelEffort(model.id, family.id) }));
    if (!variants.length) continue;
    const meta = policy || {};
    curated.push({
      ...family,
      tier: unknown ? 'new_not_reviewed' : meta.tier,
      maker: meta.maker || 'Not reviewed',
      summary: meta.summary || 'New live model family. Review before making it a standard option.',
      new_not_reviewed: unknown,
      models: variants,
    });
    for (const model of variants) allowedIds.add(model.id);
    if (!unknown) for (const model of variants) keptIds.add(model.id);
  }
  return { families: curated, keptIds, allowedIds, removed };
}

export function validateCuratedModelSelection(id, confirmPaid, rawFamilies, catalog) {
  const curated = curateModels(rawFamilies, catalog);
  const live = findModelInFamilies(id, rawFamilies);
  if (curated.removed.has(id) || (live && !curated.allowedIds.has(id))) {
    return {
      status: 403,
      body: {
        error: 'removed_by_catalog',
        reason: curated.removed.get(id) || catalog.families[live.family_id]?.reason || 'Family is not in the curated catalog.',
      },
    };
  }
  return validateModelSelection(id, confirmPaid, curated.families);
}
