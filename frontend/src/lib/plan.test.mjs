// Planejamento: resumo do dia, dica de proteína e projeção. Roda com: npm test
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canPlanOn, followingPlanLine, hasPending, planSummary, projectedTotals, proteinHint, scaleItem } from './plan.ts';

const m = (kcal, protein) => ({ kcal, protein, carbs: 0, fat: 0 });
const targets = { kcal: 2400, protein: 194, carbs: 250, fat: 70 };

describe('planSummary', () => {
  it('mostra kcal e proteína contra a meta', () => {
    assert.equal(planSummary(m(1950, 140), targets, false), 'Plano: 1.950 de 2.400 kcal · P 140 de 194 g');
  });
  it('sem calorias, só as macros (nenhuma kcal no texto)', () => {
    const s = planSummary(m(1950, 140), targets, true);
    assert.equal(s, 'Plano: P 140 de 194 g');
    assert.ok(!/kcal/.test(s));
  });
});

describe('proteinHint', () => {
  it('avisa abaixo de 85% da meta, em tom neutro', () => {
    assert.equal(proteinHint(m(1500, 144), targets, 'quinta'), 'Faltam 50 g de proteína no plano de quinta.');
  });
  it('não avisa com 85% ou mais, nem com o dia vazio', () => {
    assert.equal(proteinHint(m(2000, 165), targets, 'quinta'), null);
    assert.equal(proteinHint(m(0, 0), targets, 'quinta'), null);
    assert.equal(proteinHint(m(1500, 100), null, 'quinta'), null);
  });
});

describe('projeção', () => {
  it('soma o registrado ao que falta registrar', () => {
    assert.deepEqual(projectedTotals(m(500, 30), m(1550, 110)), { kcal: 2050, protein: 140, carbs: 0, fat: 0 });
    assert.equal(followingPlanLine(m(2050, 140), targets, false), 'Seguindo o plano: 2.050 de 2.400 kcal');
    assert.equal(followingPlanLine(m(2050, 140), targets, true), 'Seguindo o plano: 140 de 194 g de proteína');
  });
  it('hasPending', () => {
    assert.equal(hasPending(m(0, 0)), false);
    assert.equal(hasPending(m(100, 0)), true);
  });
});

describe('ajuste de porção e datas', () => {
  it('escala os macros na proporção', () => {
    const r = scaleItem({ name: 'Arroz', grams: 100, kcal: 130, protein: 2.5, carbs: 28, fat: 0.2 }, 150);
    assert.deepEqual([r.grams, r.kcal, r.protein], [150, 195, 3.8]);
  });
  it('só planeja de hoje em diante', () => {
    assert.equal(canPlanOn('2026-11-19', '2026-11-20'), false);
    assert.equal(canPlanOn('2026-11-20', '2026-11-20'), true);
  });
});
