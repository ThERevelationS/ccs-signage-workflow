// The checklist rules exist twice, because screens can't load server files. This
// fails when the two copies stop saying the same, then checks the rules.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { transformSync } from 'esbuild';
import {
  cleanAnswer, cleanTemplate, evaluate, findLoop, startsOn, templateProblems,
} from '../src/lib/checklistModel.js';

test('the screens and the server run on the same rules', () => {
  const plain = (file, loader) => transformSync(readFileSync(file, 'utf8'), { loader, target: 'es2022' }).code;
  assert.equal(plain('src/lib/checklistModel.js', 'js'), plain('base44/shared/checklistModel.ts', 'ts'));
});

const item = (id, kind, more = {}) => ({ id, kind, title: id, required: true, ...more });
const make = (items, rules = []) => ({ sections: [{ id: 'main', title: 'Main', items }], rules });

test('answers are cleaned, and refused in plain words', () => {
  const measure = { text: `4'-6"`, inches: 54 };
  assert.deepEqual(cleanAnswer({ kind: 'measure' }, measure), measure);
  assert.throws(() => cleanAnswer({ kind: 'measure' }, { text: 'wide' }), /measurement/);
  assert.equal(cleanAnswer({ kind: 'text' }, '   '), null);
  assert.equal(cleanAnswer({ kind: 'whole', min: 1, max: 5 }, '3'), 3);
  assert.throws(() => cleanAnswer({ kind: 'whole', min: 1, max: 5 }, 9), /from 1 to 5/);
  assert.throws(() => cleanAnswer({ kind: 'whole' }, 1.5), /whole number/);
  assert.deepEqual(cleanAnswer({ kind: 'choices', options: ['A', 'B', 'C'] }, ['C', 'A', 'Z']), ['A', 'C']);
  assert.throws(() => cleanAnswer({ kind: 'date' }, '2026-02-31x'), /date/);
  assert.equal(cleanAnswer({ kind: 'time' }, '23:59'), '23:59');
});

test('progress only counts what applies, and never divides by nothing', () => {
  const definition = make([item('one1', 'check'), item('two2', 'photo', { count: 2 }), item('opt3', 'text', { required: false }), item('skip', 'text', { na: true })]);
  const view = evaluate(definition, { one1: { value: true }, skip: { na: true } }, { photos: { two2: 1 } });
  assert.deepEqual([view.done, view.total, view.percent, view.missing], [1, 2, 50, ['two2']]);
  assert.deepEqual([view.items.two2.have, view.items.two2.want], [1, 2]);
  assert.deepEqual(view.extra, { done: 0, total: 1 });
  const free = evaluate(make([item('opt3', 'text', { required: false })]));
  assert.deepEqual([free.percent, free.total, free.missing], [null, 0, []]);
});

test('conditions show, hide, skip sections, require, and follow each other', () => {
  const definition = {
    sections: [
      { id: 'main', title: 'Main', items: [item('lit1', 'yes_no'), item('amps', 'decimal', { required: false }), item('why1', 'text', { required: false })] },
      { id: 'power', title: 'Power', items: [item('box1', 'photo', { count: 1 }), item('call', 'task')] },
    ],
    rules: [
      { id: 'r001', match: 'all', when: [{ item: 'lit1', is: 'is', value: 'yes' }], then: 'show', targets: ['power', 'amps'] },
      { id: 'r002', match: 'all', when: [{ item: 'amps', is: 'over', value: 10 }], then: 'require', targets: ['why1'] },
      { id: 'r003', match: 'any', when: [{ item: 'box1', is: 'answered' }, { item: 'amps', is: 'blank' }], then: 'hide', targets: ['call'] },
    ],
  };
  const dark = evaluate(definition, { lit1: { value: 'no' }, amps: { value: 20 } });
  assert.deepEqual([dark.sections.power.active, dark.items.box1.active, dark.items.why1.required, dark.total], [false, false, false, 1]);
  const lit = evaluate(definition, { lit1: { value: 'yes' }, amps: { value: 20 } });
  assert.deepEqual([lit.sections.power.active, lit.items.why1.required, lit.items.call.active, lit.total], [true, true, true, 4]);
  assert.equal(evaluate(definition, { lit1: { value: 'yes' }, amps: { value: 20 } }, { photos: { box1: 1 } }).items.call.active, false);
});

test('circles are found, unless they only make something required', () => {
  const when = (target, is = 'yes') => [{ item: target, is: 'is', value: is }];
  const pair = [item('aaaa', 'yes_no'), item('bbbb', 'yes_no')];
  const both = (then) => make(pair, [{ id: 'r001', match: 'all', when: when('bbbb'), then, targets: ['aaaa'] }, { id: 'r002', match: 'all', when: when('aaaa'), then, targets: ['bbbb'] }]);
  assert.ok(findLoop(both('show')).length);
  assert.ok(findLoop(both('hide')).length);
  assert.deepEqual(findLoop(both('require')), []);
  assert.ok(findLoop(make(pair, [{ id: 'r001', match: 'all', when: when('aaaa'), then: 'hide', targets: ['main'] }])).length, 'a question cannot hide its own section');
  assert.match(templateProblems({ name: 'X', definition: both('show') })[0].text, /wait for each other/);
});

test('removing a question also takes it out of the rules', () => {
  const template = cleanTemplate({ name: ' Two  words ', definition: make([item('aaaa', 'yes_no')], [{ id: 'r001', when: [{ item: 'gone', is: 'is', value: 'yes' }], then: 'show', targets: ['aaaa', 'gone'] }]) });
  assert.equal(template.name, 'Two words');
  assert.deepEqual([template.definition.rules[0].when, template.definition.rules[0].targets], [[], ['aaaa']]);
  assert.match(templateProblems(template)[0].text, /Finish this rule/);
  assert.throws(() => cleanTemplate({ name: 'X', definition: make([item('aaaa', 'check'), item('aaaa', 'check')]) }), /damaged/);
});

test('a template adds itself only in use, at its moment, for its kind of job', () => {
  const template = { status: 'active', auto_when: 'stage', stages: ['installation'], job_types: ['channel'], auto_facts: [{ field: 'removal_yes', value: true }] };
  const job = { current_stage: 'installation', products: [{ product_type: 'Channel Letters' }], removal_yes: true };
  assert.equal(startsOn(template, job, 'stage'), true);
  assert.equal(startsOn(template, job, 'new'), false);
  assert.equal(startsOn({ ...template, status: 'draft' }, job, 'stage'), false);
  assert.equal(startsOn(template, { ...job, removal_yes: undefined }, 'stage'), false);
  assert.equal(startsOn(template, { ...job, products: [], product_2: 'channel letters, lit' }, 'stage'), true);
});