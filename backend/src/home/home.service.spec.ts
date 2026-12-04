/* eslint-disable @typescript-eslint/no-explicit-any */
import { HomeService } from './home.service';

/** Home numa chamada: o mesmo conteúdo das rotas próprias, em paralelo, e sem tocar módulos que a pessoa não ativou. */
function setup(profile: Partial<{ hideCalories: boolean; waterEnabled: boolean; movementEnabled: boolean; birthDate: Date; glp1Mode: boolean; supplementsEnabled: boolean; fastingEnabled: boolean }> = {}) {
  const calls: string[] = [];
  const spy = (name: string, value: unknown = null) => jest.fn(async (..._a: unknown[]) => { calls.push(name); return value; });
  const created = { createdAt: new Date('2020-01-01'), profile: { goalWeightKg: null as number | null } };
  const counts = { meal: 0, water: 0, workout: 0, favoriteMeal: 0, mealPlanEntry: 0 };
  const prisma = {
    user: { findUnique: jest.fn(async () => created) },
    meal: { count: jest.fn(async () => counts.meal) },
    waterEntry: { count: jest.fn(async () => counts.water) },
    workout: { count: jest.fn(async () => counts.workout) },
    favoriteMeal: { count: jest.fn(async () => counts.favoriteMeal) },
    mealPlanEntry: { count: jest.fn(async () => counts.mealPlanEntry) },
    profile: {
      findUnique: jest.fn(async () => ({ hideCalories: false, waterEnabled: true, movementEnabled: true, birthDate: new Date('1990-01-01'), glp1Mode: false, supplementsEnabled: false, fastingEnabled: false, ...profile })),
    },
  };
  const s = {
    meals: { day: spy('day', { totals: {}, meals: [] }), lastLog: spy('lastLog', { daysSinceLastLog: 1 }), range: spy('range', { days: [] }) },
    shared: { listOffers: spy('offers', []) },
    plan: { range: spy('plan', { days: [{ date: '2026-11-20', entries: [] }] }) },
    water: { get: spy('water', { totalMl: 0 }) },
    workouts: { week: spy('week'), last: spy('last') },
    fasting: { current: spy('fasting', { id: 'f' }) },
    supplements: { listPlans: spy('suppPlans', { plans: [] }), day: spy('suppDay', {}) },
    reports: { pending: spy('pending', { weekStart: '2026-11-09' }), weekly: spy('weekly', { days: [] }) },
    favorites: { list: spy('favorites', []) },
    shares: { notices: spy('notices', { opened: [], blocked: [] }) },
    glp1: { summary: spy('glp1', { lowIntake: false }) },
    wellbeing: { get: spy('wellbeing', {}) },
    quota: { quota: spy('quota', {}) },
  };
  const home = new HomeService(prisma as any, s.meals as any, s.shared as any, s.plan as any, s.water as any, s.workouts as any, s.fasting as any, s.supplements as any, s.reports as any, s.shares as any, s.glp1 as any, s.wellbeing as any, s.quota as any, s.favorites as any);
  return { home, s, calls, prisma, created, counts };
}

describe('HomeService', () => {
  it('junta o dia, ontem, o plano do dia, a água, o movimento e os avisos, só do usuário', async () => {
    const { home, s } = setup();
    const r = await home.home('u1', { date: '2026-11-20', today: '2026-11-20', hour: 19 });
    expect(s.meals.day).toHaveBeenCalledWith('u1', '2026-11-20');
    expect(s.meals.day).toHaveBeenCalledWith('u1', '2026-11-19');
    expect(s.plan.range).toHaveBeenCalledWith('u1', '2026-11-20', '2026-11-20');
    expect(s.reports.pending).toHaveBeenCalledWith('u1', '2026-11-20', 19);
    expect(s.water.get).toHaveBeenCalledWith('u1', '2026-11-20');
    expect(r.plan).toEqual({ date: '2026-11-20', entries: [] });
    expect(s.reports.weekly).toHaveBeenCalledWith('u1', '2026-11-09');
    expect(r.favorites).toEqual([]);
    expect(r.flags).toMatchObject({ waterEnabled: true, fastingEnabled: false, glp1Mode: false, supplementsEnabled: false });
    // Cada serviço recebe o id do usuário autenticado e nada mais
    for (const fn of [s.shared.listOffers, s.shares.notices, s.quota.quota, s.workouts.last]) expect(fn).toHaveBeenCalledWith('u1');
  });

  it('não consulta suplementos, jejum nem GLP-1 quando estão desligados, nem a água sem o contador', async () => {
    const { home, s, calls } = setup({ waterEnabled: false });
    const r = await home.home('u1', { date: '2026-11-20' });
    for (const name of ['fasting', 'suppPlans', 'suppDay', 'glp1', 'wellbeing', 'water']) expect(calls).not.toContain(name);
    expect(r.fasting).toBeNull();
    expect(r.supplements).toBeNull();
    expect(r.glp1).toBeNull();
    expect(r.water).toBeNull();
    expect(s.reports.pending).toHaveBeenCalledWith('u1', '2026-11-20', 12);
  });

  it('consulta os módulos ativados e nunca para menores de 18 anos', async () => {
    const on = setup({ glp1Mode: true, supplementsEnabled: true, fastingEnabled: true });
    const r = await on.home.home('u1', { date: '2026-11-20', today: '2026-11-20' });
    expect(on.calls).toEqual(expect.arrayContaining(['fasting', 'suppPlans', 'suppDay', 'glp1', 'wellbeing']));
    expect(r.flags).toMatchObject({ fastingEnabled: true, supplementsEnabled: true, glp1Mode: true });

    const young = setup({ glp1Mode: true, supplementsEnabled: true, fastingEnabled: true, birthDate: new Date(Date.now() - 16 * 365 * 86_400_000) });
    const y = await young.home.home('u1', { date: '2026-11-20' });
    expect(young.calls).not.toContain('suppPlans');
    expect(young.calls).not.toContain('fasting');
    expect(y.flags).toMatchObject({ fastingEnabled: false, supplementsEnabled: false, glp1Mode: false });
  });

  it('devolve as faixas de dias pedidas, cada uma até hoje', async () => {
    const { home, s } = setup();
    const r = await home.home('u1', { date: '2026-11-20', today: '2026-11-20', ranges: '2026-11-18,2026-09-22' });
    expect(Object.keys(r.ranges)).toEqual(['2026-11-18', '2026-09-22']);
    expect(s.meals.range).toHaveBeenCalledWith('u1', '2026-09-22', '2026-11-20');
  });

  it('dispara todas as consultas juntas (Promise.all): nenhuma espera a outra', async () => {
    const { home, s } = setup({ glp1Mode: true, supplementsEnabled: true, fastingEnabled: true });
    const order: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((res) => (release = res));
    s.water.get.mockImplementation(async () => { order.push('water:start'); await gate; order.push('water:end'); return {}; });
    s.quota.quota.mockImplementation(async () => { order.push('quota:start'); return {}; });
    const p = home.home('u1', { date: '2026-11-20' });
    await new Promise((r) => setTimeout(r, 20));
    // A cota começou mesmo com a água ainda pendente
    expect(order).toEqual(expect.arrayContaining(['water:start', 'quota:start']));
    expect(order).not.toContain('water:end');
    release();
    await p;
  });

  describe('Primeiros passos', () => {
    it('não existem para contas com 14 dias ou mais (nenhuma consulta de contagem)', async () => {
      const { home, prisma } = setup();
      expect(await home.firstSteps('u1')).toBeNull();
      expect(prisma.waterEntry.count).not.toHaveBeenCalled();
    });

    it('conta nova: marca cada item pelo uso do recurso, só do próprio usuário', async () => {
      const { home, prisma, created, counts } = setup();
      created.createdAt = new Date(Date.now() - 3 * 86_400_000);
      created.profile.goalWeightKg = 80;
      counts.water = 2;
      counts.mealPlanEntry = 1;
      const r = await home.firstSteps('u1');
      expect(r).toEqual({ done: { aiMeal: false, water: true, workout: false, goalWeight: true, favorite: false, plan: true } });
      expect(prisma.meal.count).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'u1', source: { in: ['PHOTO', 'TEXT'] } } }));
      expect(prisma.waterEntry.count).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'u1' } }));
    });

    it('a Home devolve os primeiros passos', async () => {
      const { home, created } = setup();
      created.createdAt = new Date();
      const r = await home.home('u1', { date: '2026-11-20' });
      expect(r.firstSteps).not.toBeNull();
    });
  });
});
