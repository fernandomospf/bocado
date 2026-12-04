// Primeiros passos: quando o card existe e os itens. Roda com: npm test
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FIRST_STEP_ITEMS, allStepsDone, firstStepsVisible } from './first-steps.ts';

const done = (over = {}) => ({ aiMeal: false, water: false, workout: false, goalWeight: false, favorite: false, plan: false, ...over });
const all = () => Object.fromEntries(FIRST_STEP_ITEMS.map((i) => [i.id, true]));

describe('firstStepsVisible', () => {
  it('conta nova com itens por fazer: aparece', () => assert.equal(firstStepsVisible({ done: done({ water: true }) }, false), true));
  it('conta de 14 dias ou mais (o servidor manda nulo): nunca aparece', () => {
    assert.equal(firstStepsVisible(null, false), false);
    assert.equal(firstStepsVisible(undefined, false), false);
  });
  it('some sozinho quando todos estão feitos', () => {
    assert.equal(allStepsDone(all()), true);
    assert.equal(firstStepsVisible({ done: all() }, false), false);
  });
  it('some ao ocultar', () => assert.equal(firstStepsVisible({ done: done() }, true), false));
});

describe('itens', () => {
  it('no máximo 6, sem percentuais nem cobrança no texto', () => {
    assert.ok(FIRST_STEP_ITEMS.length <= 6);
    const text = FIRST_STEP_ITEMS.map((i) => `${i.label} ${i.action}`).join(' ');
    assert.ok(!/%|ainda não|falta|atrasad/i.test(text));
  });
});
