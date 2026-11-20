/* eslint-disable @typescript-eslint/no-explicit-any */
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { MealsService } from '../meals/meals.service';
import { RecipesService } from '../recipes/recipes.service';
import { cleanDb, createTestPrisma, describeDb, makeUser } from '../testing/db';
import { addDays, planWindow } from './plan';
import { PlanService } from './plan.service';

describeDb('Planejamento de refeições (banco real)', () => {
  let prisma: PrismaService;
  let meals: MealsService;
  let plan: PlanService;
  let today: string;
  const D = (n: number) => addDays(today, n);

  beforeAll(() => {
    prisma = createTestPrisma();
    meals = new MealsService(prisma, { targetsFor: async () => null } as never);
    plan = new PlanService(prisma, meals, new RecipesService(prisma));
  });
  afterAll(async () => {
    await cleanDb(prisma);
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    await cleanDb(prisma);
    today = planWindow().min;
  });

  const arroz = { name: 'Arroz', grams: 100, kcal: 130, protein: 2.5, carbs: 28, fat: 0.2 };
  const frango = { name: 'Frango', grams: 150, kcal: 250, protein: 45, carbs: 0, fat: 6 };
  const add = (userId: string, date: string, type: any = 'LUNCH', items: any[] = [arroz, frango]) => plan.create(userId, { date, type, items });
  const profile = (userId: string, weekStartsOn: 'MONDAY' | 'SUNDAY') =>
    prisma.profile.create({
      data: { userId, sex: 'MALE', birthDate: new Date('1990-01-01'), heightCm: 175, weightKg: 80, activityLevel: 'LIGHT', goal: 'MAINTAIN', kcalTarget: 2400, proteinTarget: 194, carbsTarget: 250, fatTarget: 70, weekStartsOn },
    });

  it('só enxerga e mexe no que é seu', async () => {
    const a = await makeUser(prisma, 'Ana');
    const b = await makeUser(prisma, 'Bia');
    const e = await add(a.id, today);
    expect((await plan.range(b.id, today, today)).days[0].entries).toHaveLength(0);
    for (const fn of [() => plan.update(b.id, e.id, { note: 'x' }), () => plan.remove(b.id, e.id), () => plan.log(b.id, e.id, {}), () => plan.skip(b.id, e.id)]) {
      await expect(fn()).rejects.toBeInstanceOf(NotFoundException);
    }
    expect(await prisma.mealPlanEntry.count({ where: { userId: a.id } })).toBe(1);
  });

  it('respeita a janela de datas e o tamanho do período', async () => {
    const a = await makeUser(prisma);
    await expect(add(a.id, D(-3))).rejects.toBeInstanceOf(BadRequestException);
    await expect(add(a.id, D(32))).rejects.toBeInstanceOf(BadRequestException);
    await expect(add(a.id, D(0))).resolves.toBeDefined();
    await expect(add(a.id, D(30))).resolves.toBeDefined();
    await expect(plan.range(a.id, today, D(31))).rejects.toBeInstanceOf(BadRequestException);
    const r = await plan.range(a.id, today, D(30));
    expect(r.days).toHaveLength(31);
  });

  it('totais planejados por dia, sem os "não comi"', async () => {
    const a = await makeUser(prisma);
    const e1 = await add(a.id, D(1), 'LUNCH');
    const e2 = await add(a.id, D(1), 'DINNER', [frango]);
    await plan.skip(a.id, e2.id);
    const day = (await plan.range(a.id, D(1), D(1))).days[0];
    expect(day.entries.map((e) => e.id)).toEqual([e1.id, e2.id]);
    expect(day.totals).toMatchObject({ kcal: 380, protein: 47.5 });
    expect(day.pending.kcal).toBe(380);
  });

  it('"Comi" cria a refeição real, liga o plano e não entra duas vezes', async () => {
    const a = await makeUser(prisma);
    const e = await add(a.id, today);
    const r = await plan.log(a.id, e.id, {});
    expect(r.entry).toMatchObject({ status: 'LOGGED', loggedMealId: r.meal.id });
    expect(r.meal.items).toHaveLength(2);
    expect(r.addedItemIds).toHaveLength(2);
    await expect(plan.log(a.id, e.id, {})).rejects.toBeInstanceOf(ConflictException);
    await expect(plan.skip(a.id, e.id)).rejects.toBeInstanceOf(ConflictException);
  });

  it('"Comi" junta os itens a uma refeição que já existe naquele tipo e data', async () => {
    const a = await makeUser(prisma);
    const existing = await meals.create(a.id, { date: today, type: 'LUNCH', items: [{ name: 'Salada', grams: 80, kcal: 20, protein: 1, carbs: 3, fat: 0 }] } as any);
    const e = await add(a.id, today);
    const r = await plan.log(a.id, e.id, {});
    expect(r.merged).toBe(true);
    expect(r.meal.id).toBe(existing.id);
    expect(r.meal.items).toHaveLength(3);
    expect(await prisma.meal.count({ where: { userId: a.id } })).toBe(1);
  });

  it('"Comi" respeita o ajuste de porção (proporcional) e valida a lista', async () => {
    const a = await makeUser(prisma);
    const e = await add(a.id, today);
    await expect(plan.log(a.id, e.id, { grams: [50] })).rejects.toBeInstanceOf(BadRequestException);
    const r = await plan.log(a.id, e.id, { grams: [200, 75] });
    const byName = Object.fromEntries(r.meal.items.map((i: any) => [i.name, i]));
    expect(byName.Arroz).toMatchObject({ grams: 200, kcal: 260 });
    expect(byName.Frango).toMatchObject({ grams: 75, kcal: 125, protein: 22.5 });
  });

  it('o planejado fica fora dos totais do dia; só o registrado conta', async () => {
    const a = await makeUser(prisma);
    const e = await add(a.id, today);
    expect((await meals.day(a.id, today)).totals.kcal).toBe(0);
    await plan.log(a.id, e.id, {});
    expect((await meals.day(a.id, today)).totals.kcal).toBe(380);
    // Planejar outra coisa não muda o que foi comido
    await add(a.id, today, 'DINNER');
    expect((await meals.day(a.id, today)).totals.kcal).toBe(380);
  });

  it('"Não comi" e voltar a planejado (desfazer do registro)', async () => {
    const a = await makeUser(prisma);
    const e = await add(a.id, today);
    expect((await plan.skip(a.id, e.id)).status).toBe('SKIPPED');
    const r = await plan.log(a.id, e.id, {});
    await expect(plan.update(a.id, e.id, { note: 'x' })).rejects.toBeInstanceOf(ConflictException);
    const back = await plan.update(a.id, e.id, { status: 'PLANNED' });
    expect(back).toMatchObject({ status: 'PLANNED', loggedMealId: null });
    expect(r.entry.loggedMealId).not.toBeNull();
  });

  it('"Ajustar": liga o item a uma refeição própria (nunca de outra pessoa)', async () => {
    const a = await makeUser(prisma);
    const b = await makeUser(prisma);
    const e = await add(a.id, today);
    const mine = await meals.create(a.id, { date: today, type: 'LUNCH', items: [arroz] } as any);
    const theirs = await meals.create(b.id, { date: today, type: 'LUNCH', items: [arroz] } as any);
    await expect(plan.link(a.id, e.id, theirs.id)).rejects.toBeInstanceOf(NotFoundException);
    expect(await plan.link(a.id, e.id, mine.id)).toMatchObject({ status: 'LOGGED', loggedMealId: mine.id });
    await expect(plan.link(a.id, e.id, mine.id)).rejects.toBeInstanceOf(ConflictException);
  });

  it('apagar devolve o snapshot e restaurar recria (uma vez só); limpar o dia também', async () => {
    const a = await makeUser(prisma);
    const e = await add(a.id, D(2));
    const snap = await plan.remove(a.id, e.id);
    expect(await prisma.mealPlanEntry.count()).toBe(0);
    const back = await plan.restore(a.id, [snap as any]);
    expect(back.entries[0]).toMatchObject({ id: e.id, date: D(2), type: 'LUNCH' });
    await expect(plan.restore(a.id, [snap as any])).rejects.toBeInstanceOf(ConflictException);

    await add(a.id, D(2), 'DINNER');
    const cleared = await plan.clearDay(a.id, D(2));
    expect(cleared.snapshots).toHaveLength(2);
    expect(await prisma.mealPlanEntry.count()).toBe(0);
    expect((await plan.restore(a.id, cleared.snapshots as any)).entries).toHaveLength(2);
  });

  it('copia o dia planejado e o dia registrado, sem sobrescrever e devolvendo o que pulou', async () => {
    const a = await makeUser(prisma);
    await add(a.id, D(1), 'LUNCH');
    await add(a.id, D(1), 'DINNER', [frango]);
    await add(a.id, D(3), 'LUNCH', [arroz]); // já existe: não pode ser sobrescrito
    const r = await plan.copy(a.id, { fromDate: D(1), toDates: [D(2), D(3), D(40)], source: 'plan' });
    expect(r.created).toBe(3);
    expect(r.skipped).toEqual(expect.arrayContaining([{ date: D(3), type: 'LUNCH', reason: 'ja_planejado' }, { date: D(40), type: 'LUNCH', reason: 'fora_do_periodo' }]));
    const d3 = (await plan.range(a.id, D(3), D(3))).days[0].entries;
    expect(d3.find((e) => e.type === 'LUNCH')!.items).toHaveLength(1);
    expect(d3.find((e) => e.type === 'DINNER')!.items[0].name).toBe('Frango');

    await meals.create(a.id, { date: today, type: 'BREAKFAST', items: [{ name: 'Pão', grams: 50, kcal: 130, protein: 4, carbs: 25, fat: 1 }] } as any);
    const l = await plan.copy(a.id, { fromDate: today, toDates: [D(5)], source: 'logged' });
    expect(l.created).toBe(1);
    const e5 = (await plan.range(a.id, D(5), D(5))).days[0].entries;
    expect(e5[0]).toMatchObject({ type: 'BREAKFAST', status: 'PLANNED' });
  });

  it.each([['MONDAY', 1], ['SUNDAY', 0]] as const)('copia a semana com início em %s', async (start, weekday) => {
    const a = await makeUser(prisma);
    await profile(a.id, start);
    let from = D(0);
    while (new Date(`${from}T00:00:00Z`).getUTCDay() !== weekday) from = addDays(from, 1);
    const to = addDays(from, 7);
    await add(a.id, from, 'LUNCH');
    await add(a.id, addDays(from, 2), 'DINNER');
    const r = await plan.copyWeek(a.id, { fromWeekStart: from, toWeekStart: to });
    expect(r.created).toBe(2);
    const w = await plan.range(a.id, to, addDays(to, 6));
    expect(w.days[0].entries[0].type).toBe('LUNCH');
    expect(w.days[2].entries[0].type).toBe('DINNER');
    // Dia que não é o início da semana
    await expect(plan.copyWeek(a.id, { fromWeekStart: addDays(from, 1), toWeekStart: addDays(to, 1) })).rejects.toBeInstanceOf(BadRequestException);
  });

  async function recipe(userId: string) {
    return prisma.recipe.create({
      data: {
        ownerId: userId, name: 'Marmita', servings: 4, kcal100: 150, protein100: 10, carbs100: 15, fat100: 4,
        ingredients: { create: [
          { name: 'Arroz', grams: 300, kcal: 390, protein: 7, carbs: 84, fat: 1, position: 0 },
          { name: 'Frango', grams: 500, kcal: 800, protein: 150, carbs: 0, fat: 20, position: 1 },
        ] },
      },
    });
  }

  it('lote: uma entrada por porção, mesmo batchId, e mostra as restantes', async () => {
    const a = await makeUser(prisma);
    const r = await recipe(a.id);
    const out = await plan.batch(a.id, { recipeId: r.id, portions: 4, assignments: [{ date: D(1), type: 'LUNCH' }, { date: D(2), type: 'LUNCH' }, { date: D(2), type: 'DINNER' }] });
    expect(out.created).toBe(3);
    expect(out.remaining).toBe(1);
    expect(new Set(out.entries.map((e) => e.batchId)).size).toBe(1);
    // 800 g de base / 4 porções = 200 g; 150 kcal por 100 g
    expect(out.entries[0].items[0]).toMatchObject({ name: 'Marmita', grams: 200, kcal: 300, recipeId: r.id });
    await expect(plan.batch(a.id, { recipeId: r.id, portions: 1, assignments: [{ date: D(1), type: 'LUNCH' }, { date: D(2), type: 'LUNCH' }] })).rejects.toBeInstanceOf(BadRequestException);
    const other = await makeUser(prisma);
    await expect(plan.batch(other.id, { recipeId: r.id, portions: 1, assignments: [{ date: D(1), type: 'LUNCH' }] })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lista de compras soma receitas (na proporção da porção) e itens avulsos, arredondando a 10 g', async () => {
    const a = await makeUser(prisma);
    const r = await recipe(a.id);
    await plan.batch(a.id, { recipeId: r.id, portions: 4, assignments: [{ date: D(1), type: 'LUNCH' }, { date: D(2), type: 'LUNCH' }] });
    await add(a.id, D(3), 'LUNCH', [{ name: 'Arroz', grams: 123, kcal: 160, protein: 3, carbs: 34, fat: 0 }]);
    const list = await plan.shoppingList(a.id, D(1), D(7));
    expect(list.entryCount).toBe(3);
    const items = Object.fromEntries(list.groups.flatMap((g) => g.items).map((i) => [i.name, i.grams]));
    // 2 porções de 200 g de 800 g = metade da receita: arroz 150 + 123 avulso = 273 → 270; frango 250
    expect(items).toEqual({ Arroz: 270, Frango: 250 });
    // o que já foi registrado não entra
    const e = (await plan.range(a.id, D(3), D(3))).days[0].entries[0];
    await plan.skip(a.id, e.id);
    expect((await plan.shoppingList(a.id, D(1), D(7))).entryCount).toBe(2);
  });

  it('o job diário apaga só PLANNED de datas passadas há mais de 7 dias', async () => {
    const a = await makeUser(prisma);
    const old = new Date(`${addDays(today, -9)}T00:00:00Z`);
    const mk = (status: any, date = old) => prisma.mealPlanEntry.create({ data: { userId: a.id, date, type: 'LUNCH', items: [arroz], status } });
    await mk('PLANNED');
    await mk('LOGGED');
    await mk('SKIPPED');
    await mk('PLANNED', new Date(`${addDays(today, -3)}T00:00:00Z`));
    expect(await plan.sweep()).toBe(1);
    expect(await prisma.mealPlanEntry.count()).toBe(3);
  });

  it('apagar a conta leva o plano junto', async () => {
    const a = await makeUser(prisma);
    await add(a.id, today);
    await prisma.user.delete({ where: { id: a.id } });
    expect(await prisma.mealPlanEntry.count()).toBe(0);
  });
});
