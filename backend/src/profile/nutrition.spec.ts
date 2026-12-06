import { ActivityLevel, GoalType, Sex } from '@prisma/client';
import { suggestTargets, type BodyData } from './nutrition';

const body = (over: Partial<BodyData> = {}): BodyData => ({
  sex: Sex.MALE,
  birthDate: new Date('1990-01-01T00:00:00Z'),
  heightCm: 180,
  weightKg: 80,
  activityLevel: ActivityLevel.MODERATE,
  goal: GoalType.MAINTAIN,
  ...over,
});

describe('suggestTargets: proteína por kg', () => {
  it('base de 1,6 g/kg para qualquer objetivo', () => {
    for (const goal of [GoalType.LOSE, GoalType.MAINTAIN, GoalType.GAIN]) {
      expect(suggestTargets(body({ goal })).protein).toBe(128);
    }
  });

  it('usa o valor escolhido pela pessoa', () => {
    expect(suggestTargets(body({ proteinPerKg: 2 })).protein).toBe(160);
    expect(suggestTargets(body({ proteinPerKg: 1.2 })).protein).toBe(96);
  });

  it('com IMC acima de 30 usa o peso de referência (IMC 25)', () => {
    const s = suggestTargets(body({ weightKg: 130, proteinPerKg: 1.6 }));
    expect(s.protein).toBe(Math.round(25 * 1.8 * 1.8 * 1.6));
  });

  it('mais proteína tira carboidratos, as calorias ficam', () => {
    const a = suggestTargets(body());
    const b = suggestTargets(body({ proteinPerKg: 2.2 }));
    expect(b.kcal).toBe(a.kcal);
    expect(b.carbs).toBeLessThan(a.carbs);
  });
});
