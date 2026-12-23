// Checklist rules: what a template may hold, which of its questions are in play
// for the answers given so far, and what is still missing. No I/O.
// The screens' copy is src/lib/checklistModel.js. The two must say the same:
// scripts/test-checklist-model.mjs fails when they don't.

export const LIMITS = { sections: 40, items: 200, rules: 80, options: 30, examples: 4, steps: 30 };
export const KINDS = [
  'check', 'yes_no', 'choice', 'choices', 'text', 'long', 'whole', 'decimal', 'measure', 'date', 'time', 'rating',
  'photo', 'video', 'media', 'task', 'note',
];
export const JOB_STAGES = ['estimating', 'sales', 'permitting', 'design', 'production', 'fabrication', 'installation'];
export const JOB_ROLES: Record<string, string> = {
  project_manager: 'project manager', surveyor: 'surveyor', designer: 'designer', estimator: 'estimator', sales_rep: 'sales rep', assigned_to: 'assigned person',
};
// Facts about a job that can decide whether a checklist is added by itself.
export const JOB_FACTS = [
  { field: 'fulfillment_method', label: 'How it gets to the customer', options: ['installation', 'delivery', 'pickup', 'shipping'] },
  { field: 'permitting', label: 'Needs a permit', options: ['yes', 'no', 'maybe', 'na'] },
  { field: 'production_type', label: 'Made', options: ['inhouse', 'outsource'] },
  { field: 'removal_yes', label: 'Includes a removal', options: [true, false] },
  { field: 'asap', label: 'Marked ASAP', options: [true, false] },
  { field: 'is_rider', label: 'Is a rider', options: [true, false] },
];

const ID = /^[\w-]{4,40}$/;
export const COVER = 'cover';

const line = (value: any, most: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
const paragraph = (value: any, most: number) => String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, most);
const all = (value: any): any[] => (Array.isArray(value) ? value : []);
const amount = (value: any) => (value === '' || value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value));
const count = (value: any, least: number, most: number) => Math.min(most, Math.max(least, Math.floor(Number(value) || 0)));
const refused = (message: string, status = 400) => Object.assign(new Error(message), { status });

function lines(values: any, most: number, length: number): string[] {
  const kept = new Map<string, string>();
  for (const raw of all(values)) {
    const text = line(raw, length);
    if (text && !kept.has(text.toLowerCase())) kept.set(text.toLowerCase(), text);
  }
  return [...kept.values()].slice(0, most);
}

export const holdsMedia = (item: any) => ['photo', 'video', 'media'].includes(item?.kind);
export const isQuestion = (item: any) => Boolean(item) && !['task', 'note'].includes(item.kind);
export const allItems = (definition: any): any[] => all(definition?.sections).flatMap((section) => all(section?.items));
// Someone has to fill it in, as opposed to a plain list of tasks.
export const needsFilling = (definition: any) => allItems(definition).some(isQuestion);
export const checklistTitle = (checklist: any) => [checklist?.name, checklist?.label].filter(Boolean).join(': ');

// ---------- what a template may hold ----------

export function cleanNeeds(raw: any) {
  const label = line(raw?.number?.label, 60);
  return {
    photos: count(raw?.photos, 0, 20),
    videos: count(raw?.videos, 0, 5),
    before: raw?.before === true,
    tags: lines(raw?.tags, 5, 40),
    marked_up: raw?.marked_up === true,
    measured: raw?.measured === true,
    fresh: raw?.fresh === true,
    note: raw?.note === true,
    number: label ? { label, unit: line(raw?.number?.unit, 20) } : null,
  };
}

const ASSIGN = ['nobody', 'adder', 'lead', 'person', 'role', 'stage'];
export function cleanAssign(raw: any) {
  const to = ASSIGN.includes(raw?.to) ? raw.to : 'nobody';
  const who = to === 'person' ? line(raw?.who, 200) : to === 'role' && JOB_ROLES[raw?.who] ? raw.who : to === 'stage' && JOB_STAGES.includes(raw?.who) ? raw.who : '';
  return { to, who };
}

const cleanDays = (value: any) => (amount(value) === null ? null : count(value, 0, 365));

function cleanItem(raw: any, id: string) {
  const kind = KINDS.includes(raw?.kind) ? raw.kind : 'check';
  const item: any = { id, kind, title: line(raw?.title, 200), help: paragraph(raw?.help, 2000) };
  if (kind === 'note') return item;
  item.required = raw?.required === true;
  item.examples = lines(raw?.examples, LIMITS.examples, 64);
  if (kind === 'task') {
    return { ...item, steps: lines(raw?.steps, LIMITS.steps, 300), assign: cleanAssign(raw?.assign), due_days: cleanDays(raw?.due_days), needs: cleanNeeds(raw?.needs) };
  }
  item.na = raw?.na === true;
  if (holdsMedia(item)) return { ...item, count: count(raw?.count, 1, 20), tags: lines(raw?.tags, 5, 40), fresh: kind !== 'media' && raw?.fresh === true };
  if (['choice', 'choices'].includes(kind)) item.options = lines(raw?.options, LIMITS.options, 80);
  if (['whole', 'decimal'].includes(kind)) Object.assign(item, { min: amount(raw?.min), max: amount(raw?.max), unit: line(raw?.unit, 20) });
  const preset = tryAnswer(item, raw?.preset);
  return preset === null ? item : { ...item, preset };
}

// Rules only keep what they can still point at, so removing a question never
// leaves a rule waiting for an answer nobody can give.
function cleanRules(raw: any, sections: any[], idOf: (value: any) => string) {
  const items = new Map(sections.flatMap((section) => section.items).map((item: any) => [item.id, item]));
  const places = new Set([...sections.map((section) => section.id), ...items.keys()]);
  return all(raw).slice(0, LIMITS.rules).map((rule) => ({
    id: idOf(rule?.id),
    match: rule?.match === 'any' ? 'any' : 'all',
    when: all(rule?.when).filter((test) => testsFor(items.get(test?.item)).includes(test?.is)).slice(0, 10).map((test) => ({ item: test.item, is: test.is, ...cleanTestValue(items.get(test.item), test) })),
    then: ['show', 'hide', 'require'].includes(rule?.then) ? rule.then : 'show',
    targets: lines(rule?.targets, 60, 40).filter((id) => places.has(id)),
  }));
}

export function cleanDefinition(raw: any) {
  const used = new Set<string>([COVER]);
  const idOf = (value: any) => {
    const id = String(value || '');
    if (!ID.test(id) || used.has(id)) throw refused('Part of this template is damaged. Reload it and try again.');
    used.add(id);
    return id;
  };
  const sections = all(raw?.sections).slice(0, LIMITS.sections).map((section) => ({
    id: idOf(section?.id),
    title: line(section?.title, 120),
    items: all(section?.items).map((item) => cleanItem(item, idOf(item?.id))),
  }));
  if (sections.flatMap((section) => section.items).length > LIMITS.items) throw refused(`A template can hold up to ${LIMITS.items} items.`);
  return { sections, rules: cleanRules(raw?.rules, sections, idOf) };
}

export function cleanTemplate(raw: any) {
  const facts = all(raw?.auto_facts).filter((fact) => JOB_FACTS.some(({ field, options }) => field === fact?.field && (options as any[]).includes(fact?.value)));
  return {
    name: line(raw?.name, 120),
    description: paragraph(raw?.description, 1000),
    category: line(raw?.category, 40),
    job_types: lines(raw?.job_types, 20, 60),
    stages: JOB_STAGES.filter((stage) => all(raw?.stages).includes(stage)),
    auto_when: ['stage', 'new'].includes(raw?.auto_when) ? raw.auto_when : 'never',
    auto_facts: facts.slice(0, 6).map(({ field, value }) => ({ field, value })),
    assign: cleanAssign(raw?.assign),
    due_days: cleanDays(raw?.due_days),
    definition: cleanDefinition(raw?.definition),
  };
}

export function countParts(definition: any) {
  const items = allItems(definition);
  return {
    sections: all(definition?.sections).length,
    questions: items.filter((item) => isQuestion(item) && !holdsMedia(item)).length,
    photos: items.filter(holdsMedia).length,
    tasks: items.filter((item) => item.kind === 'task').length,
  };
}

// ---------- answers ----------

const isDay = (value: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(value)) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

function numberIn(item: any, value: any) {
  const number = amount(value);
  if (number === null || (item.kind !== 'decimal' && !Number.isInteger(number))) throw refused(item.kind === 'decimal' ? 'Enter a number.' : 'Enter a whole number.');
  const [min, max] = item.kind === 'rating' ? [1, 5] : [item.min ?? null, item.max ?? null];
  if ((min !== null && number < min) || (max !== null && number > max)) {
    throw refused(min !== null && max !== null ? `Enter a number from ${min} to ${max}.` : min !== null ? `Enter ${min} or more.` : `Enter ${max} or less.`);
  }
  return number;
}

// The value to keep, or null when it was cleared. Says in plain words what is
// wrong with an answer that can't be kept.
export function cleanAnswer(item: any, value: any): any {
  if (value === undefined || value === null || value === '' || value === false) return null;
  switch (item.kind) {
    case 'check': return value === true ? true : null;
    case 'yes_no':
      if (!['yes', 'no'].includes(value)) throw refused('Choose yes or no.');
      return value;
    case 'choice':
      if (!all(item.options).includes(value)) throw refused('Choose one of the answers.');
      return value;
    case 'choices': {
      const chosen = all(item.options).filter((option) => all(value).includes(option));
      return chosen.length ? chosen : null;
    }
    case 'text': return line(value, 300) || null;
    case 'long': return paragraph(value, 4000) || null;
    case 'whole': case 'decimal': case 'rating': return numberIn(item, value);
    case 'measure': {
      const inches = amount(value?.inches);
      const text = line(value?.text, 40);
      if (!text) return null;
      if (inches === null || inches < 0 || inches > 1_000_000) throw refused('Enter a measurement, like 4\'-6" or 1200 mm.');
      return { text, inches };
    }
    case 'date':
      if (!isDay(value)) throw refused('Choose a date.');
      return value;
    case 'time':
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value))) throw refused('Enter a time.');
      return value;
    default: return null;
  }
}

function tryAnswer(item: any, value: any) {
  try {
    return cleanAnswer(item, value);
  } catch {
    return null;
  }
}

// How an answer reads on a timeline or in a report.
export function answerText(item: any, answer: any): string {
  if (answer?.na) return 'Doesn\'t apply';
  const value = answer?.value;
  switch (item.kind) {
    case 'check': return 'Checked';
    case 'yes_no': return value === 'yes' ? 'Yes' : 'No';
    case 'measure': return String(value?.text || '');
    case 'rating': return `${value} out of 5`;
    case 'date': return new Date(`${value}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    case 'time': return new Date(`2000-01-01T${value}:00Z`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
    default: return [Array.isArray(value) ? value.join(', ') : String(value ?? ''), item.unit].filter(Boolean).join(' ');
  }
}

// Answers a new checklist starts with.
export const presetAnswers = (definition: any) =>
  Object.fromEntries(allItems(definition).filter((item) => item.preset !== undefined).map((item) => [item.id, { value: item.preset }]));

// ---------- conditions ----------

// Ways one item's answer can be tested. 'answered' also means checked, done, or
// enough photos.
export function testsFor(item: any): string[] {
  if (!item || item.kind === 'note') return [];
  if (['yes_no', 'choice', 'choices'].includes(item.kind)) return ['is', 'not', 'answered', 'blank'];
  if (['whole', 'decimal', 'rating'].includes(item.kind)) return ['is', 'over', 'under', 'answered', 'blank'];
  if (item.kind === 'measure') return ['over', 'under', 'answered', 'blank'];
  return ['answered', 'blank'];
}
export const testTakesValue = (is: string) => !['answered', 'blank'].includes(is);

function cleanTestValue(item: any, test: any) {
  if (!testTakesValue(test.is)) return {};
  if (test.value === 'na' && item.na) return { value: 'na' };
  const value = item.kind === 'choices' ? tryAnswer({ ...item, kind: 'choice' }, test.value) : tryAnswer({ ...item, min: null, max: null }, test.value);
  return value === null ? {} : { value };
}

const isComplete = (rule: any) => rule.when.length > 0 && rule.targets.length > 0 && rule.when.every((test: any) => !testTakesValue(test.is) || test.value !== undefined);

function passes(test: any, item: any, answer: any, done: boolean) {
  if (test.is === 'answered') return done;
  if (test.is === 'blank') return !done;
  const given = answer?.na ? 'na' : answer?.value;
  if (given === undefined || given === null) return false;
  if (test.is === 'over' || test.is === 'under') {
    const [left, right] = item.kind === 'measure' ? [given?.inches, test.value?.inches] : [given, test.value];
    return typeof left === 'number' && typeof right === 'number' && (test.is === 'over' ? left > right : left < right);
  }
  const same = Array.isArray(given) ? given.includes(test.value) : given === test.value;
  return test.is === 'is' ? same : !same;
}

// ---------- where a checklist stands ----------

// `facts` holds what isn't an answer: photos by item (how many), and tasks by
// item ({ completed } or { removed } once taken off the job).
export function evaluate(definition: any, answers: any = {}, facts: any = {}) {
  const sections = all(definition?.sections);
  const items = new Map<string, any>(allItems(definition).map((item) => [item.id, item]));
  const home = new Map<string, string>(sections.flatMap((section) => all(section.items).map((item: any) => [item.id, section.id])));
  const rules = all(definition?.rules).filter(isComplete);
  const known = new Map<string, boolean>();

  const measureUp = (item: any) => {
    const answer = answers?.[item.id];
    const want = holdsMedia(item) ? item.count || 1 : 1;
    const have = holdsMedia(item) ? Math.min(want, facts.photos?.[item.id] || 0)
      : item.kind === 'task' ? Number(facts.tasks?.[item.id]?.completed === true)
        : Number(answer?.value !== undefined && answer?.value !== null);
    const na = Boolean(item.na) && answer?.na === true;
    return { answer, have, want, na, done: na || have >= want };
  };
  const matches = (rule: any) => rule.when[rule.match === 'any' ? 'some' : 'every']((test: any) => {
    const item = items.get(test.item);
    // An answer that is out of play counts as not given.
    if (!item || !inPlay(test.item)) return test.is === 'blank';
    const { answer, done } = measureUp(item);
    return passes(test, item, answer, done);
  });
  const inPlay = (id: string): boolean => {
    if (known.has(id)) return known.get(id)!;
    known.set(id, false);
    const mine = rules.filter((rule) => rule.targets.includes(id));
    const shows = mine.filter((rule) => rule.then === 'show');
    const result = (!home.has(id) || inPlay(home.get(id)!)) && (!shows.length || shows.some(matches)) && !mine.some((rule) => rule.then === 'hide' && matches(rule));
    known.set(id, result);
    return result;
  };

  const view: any = { items: {}, sections: {}, done: 0, total: 0, percent: null, missing: [], extra: { done: 0, total: 0 } };
  for (const section of sections) {
    const tally = { active: inPlay(section.id), done: 0, total: 0 };
    for (const item of all(section.items)) {
      if (!inPlay(item.id)) {
        view.items[item.id] = { active: false };
        continue;
      }
      const { have, want, na, done } = measureUp(item);
      const removed = item.kind === 'task' && facts.tasks?.[item.id]?.removed === true;
      const required = item.required === true || rules.some((rule) => rule.then === 'require' && rule.targets.includes(item.id) && matches(rule));
      view.items[item.id] = { active: true, required, na, have, want, done, removed };
      if (item.kind === 'note' || removed || na) continue;
      if (!required) {
        view.extra.total += 1;
        view.extra.done += Number(done);
        continue;
      }
      tally.total += 1;
      tally.done += Number(done);
      if (!done) view.missing.push(item.id);
    }
    view.sections[section.id] = tally;
    view.done += tally.done;
    view.total += tally.total;
  }
  // With nothing required there is no honest percentage, so there is none.
  if (view.total) view.percent = Math.floor((view.done / view.total) * 100);
  return view;
}

// ---------- problems to fix before a template can be used ----------

// The ids in the first circle of conditions, or none. An item also depends on
// its own section, because a hidden section hides everything in it.
export function findLoop(definition: any): string[] {
  const needs = new Map<string, Set<string>>();
  const link = (from: string, to: string) => needs.set(from, (needs.get(from) || new Set()).add(to));
  for (const section of all(definition?.sections)) for (const item of all(section.items)) link(item.id, section.id);
  for (const rule of all(definition?.rules).filter(isComplete)) {
    // Being required doesn't change whether something can be answered.
    if (rule.then !== 'require') for (const target of rule.targets) for (const test of rule.when) link(target, test.item);
  }
  const settled = new Set<string>();
  const walk = (id: string, path: string[]): string[] => {
    if (path.includes(id)) return path.slice(path.indexOf(id));
    if (settled.has(id)) return [];
    for (const next of needs.get(id) || []) {
      const loop = walk(next, [...path, id]);
      if (loop.length) return loop;
    }
    settled.add(id);
    return [];
  };
  for (const id of needs.keys()) {
    const loop = walk(id, []);
    if (loop.length) return loop;
  }
  return [];
}

// Each problem names the section, item or rule it belongs to.
export function templateProblems(template: any): { id: string; text: string }[] {
  const definition = template?.definition;
  const problems: { id: string; text: string }[] = [];
  const add = (id: string, text: string) => problems.push({ id, text });
  if (!line(template?.name, 120)) add('name', 'Give the template a name.');
  if (template?.assign?.to === 'person' && !template.assign.who) add('assign', 'Choose who fills it in.');
  if (template?.auto_when === 'stage' && !all(template?.stages).length) add('auto', 'Choose at least one stage for it to be added at.');
  const items = allItems(definition);
  if (!items.some((item) => item.kind !== 'note')) add('', 'Add at least one thing to fill in or do.');
  for (const item of items) {
    if (item.kind === 'note' ? !item.help && !item.title : !item.title) add(item.id, item.kind === 'note' ? 'Write the instructions.' : 'Give this a name.');
    else if (['choice', 'choices'].includes(item.kind) && all(item.options).length < 2) add(item.id, 'Add at least two answers to pick from.');
    else if (typeof item.min === 'number' && typeof item.max === 'number' && item.min > item.max) add(item.id, 'The lowest number is above the highest.');
    else if (item.kind === 'task' && item.assign?.to === 'person' && !item.assign.who) add(item.id, 'Choose who does this.');
  }
  for (const rule of all(definition?.rules)) if (!isComplete(rule)) add(rule.id, 'Finish this rule or remove it.');
  const loop = findLoop(definition);
  if (loop.length) {
    const names = new Map([...all(definition?.sections), ...items].map((part) => [part.id, part.title || 'Untitled']));
    const [first, second] = [...new Set(loop.map((id) => names.get(id)))];
    const rule = all(definition?.rules).find((one) => one.then !== 'require' && one.targets.some((id: string) => loop.includes(id)) && one.when.some((test: any) => loop.includes(test.item)));
    add(rule?.id || '', second ? `"${first}" and "${second}" wait for each other, so neither could ever appear.` : `"${first}" waits for itself.`);
  }
  return problems;
}

// ---------- which jobs a template is for ----------

const words = (job: any) => [job?.project_type, ...all(job?.products).flatMap((product) => [product?.product_type, product?.category, product?.description]), ...[1, 2, 3, 4, 5, 6].map((place) => job?.[`product_${place}`])]
  .map((value) => String(value || '').toLowerCase()).filter(Boolean);

export const fitsType = (template: any, job: any) => !all(template?.job_types).length || template.job_types.some((type: string) => words(job).some((word) => word.includes(type.toLowerCase())));
export const fitsStage = (template: any, job: any) => !all(template?.stages).length || template.stages.includes(job?.current_stage);

// Whether this template adds itself now: when a job is new, or reaches a stage.
export const startsOn = (template: any, job: any, event: string) => template?.status === 'active' && template.auto_when === event
  && (event !== 'stage' || all(template.stages).includes(job?.current_stage))
  && fitsType(template, job)
  && all(template.auto_facts).every(({ field, value }) => (typeof value === 'boolean' ? (job?.[field] === true) === value : job?.[field] === value));