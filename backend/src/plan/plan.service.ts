import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { MealPlanEntry, MealSource, MealType, PlanStatus, Prisma } from '@prisma/client';
import { formatDay, parseDay } from '../common/dates';
import { MealsService, latestAllowedDay } from '../meals/meals.service';
import { PrismaService } from '../prisma/prisma.service';
import { RecipesService } from '../recipes/recipes.service';
import { buildShoppingList } from '../recipes/shopping-list';
import { BatchPlanDto, CopyPlanDto, CopyWeekDto, CreatePlanDto, LogPlanDto, PlanItemDto, PlanSnapshotDto, UpdatePlanDto } from './dto/plan.dto';
import { MAX_RANGE_DAYS, PlanItem, STALE_PLANNED_DAYS, addDays, daysBetween, inWindow, planWindow, scaleItem, sumPlanItems, weekdayOf } from './plan';

const SWEEP_EVERY_MS = 24 * 3_600_000;
const round1 = (n: number) => Math.round(n * 10) / 10;
const MEAL_ORDER: MealType[] = ['BREAKFAST', 'LUNCH', 'SNACK', 'DINNER'];

export interface SkippedPlan {
  date: string;
  type: MealType;
  reason: 'ja_planejado' | 'fora_do_periodo';
}

@Injectable()
export class PlanService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PlanService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly meals: MealsService,
    private readonly recipes: RecipesService,
  ) {}

  onModuleInit() {
    void this.sweep();
    this.timer = setInterval(() => void this.sweep(), SWEEP_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /**
   * Job diário: itens PLANNED de datas passadas há mais de 7 dias são apagados (planejado que ninguém tocou não
   * vale guardar). Itens registrados ou marcados "não comi" ficam, e nada que foi registrado (Meal) é mexido.
   */
  async sweep(now = new Date()) {
    try {
      const cutoff = addDays(planWindow(now).min, -STALE_PLANNED_DAYS);
      const r = await this.prisma.mealPlanEntry.deleteMany({ where: { status: PlanStatus.PLANNED, date: { lt: parseDay(cutoff) } } });
      if (r.count) this.logger.log(`Planejamento: ${r.count} item(ns) antigo(s) removido(s)`);
      return r.count;
    } catch (err) {
      this.logger.warn(`Falha na limpeza do planejamento: ${(err as Error).message}`);
      return 0;
    }
  }

  // ---------------------------------------------------------------- leitura

  async range(userId: string, from: string, to: string) {
    const span = daysBetween(from, to);
    if (span < 0) throw new BadRequestException('Período inválido');
    if (span + 1 > MAX_RANGE_DAYS) throw new BadRequestException(`O período pode ter no máximo ${MAX_RANGE_DAYS} dias`);
    const rows = await this.prisma.mealPlanEntry.findMany({
      where: { userId, date: { gte: parseDay(from), lte: parseDay(to) } },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    });
    const days = Array.from({ length: span + 1 }, (_, i) => {
      const date = addDays(from, i);
      const entries = rows
        .filter((r) => formatDay(r.date) === date)
        .sort((a, b) => MEAL_ORDER.indexOf(a.type) - MEAL_ORDER.indexOf(b.type))
        .map((r) => this.serialize(r));
      const live = entries.filter((e) => e.status !== 'SKIPPED');
      return {
        date,
        entries,
        // Plano do dia (o que se pretende comer, sem os "não comi") e o que ainda falta registrar
        totals: sumPlanItems(live.flatMap((e) => e.items)),
        pending: sumPlanItems(entries.filter((e) => e.status === 'PLANNED').flatMap((e) => e.items)),
      };
    });
    return { from, to, days };
  }

  /** Lista de compras dos itens ainda PLANNED do período (mesma soma da lista de receitas). */
  async shoppingList(userId: string, from: string, to: string) {
    const span = daysBetween(from, to);
    if (span < 0) throw new BadRequestException('Período inválido');
    if (span + 1 > MAX_RANGE_DAYS) throw new BadRequestException(`O período pode ter no máximo ${MAX_RANGE_DAYS} dias`);
    const rows = await this.prisma.mealPlanEntry.findMany({
      where: { userId, status: PlanStatus.PLANNED, date: { gte: parseDay(from), lte: parseDay(to) } },
    });
    const lines = rows.flatMap((r) => this.itemsOf(r));
    const groups = buildShoppingList(await this.recipes.expandForShopping(userId, lines));
    return { from, to, entryCount: rows.length, groups, itemCount: groups.reduce((s, g) => s + g.items.length, 0) };
  }

  // ---------------------------------------------------------------- criar, editar, apagar

  async create(userId: string, dto: CreatePlanDto) {
    this.assertWindow(dto.date);
    const items = await this.cleanItems(userId, dto.items);
    const row = await this.prisma.mealPlanEntry.create({
      data: { userId, date: parseDay(dto.date), type: dto.type, items: items as unknown as Prisma.InputJsonValue, note: dto.note || null },
    });
    return this.serialize(row);
  }

  async update(userId: string, id: string, dto: UpdatePlanDto) {
    const e = await this.owned(userId, id);
    if (e.status === PlanStatus.LOGGED && dto.status !== 'PLANNED') throw new ConflictException('Este item já foi registrado');
    if (dto.date) this.assertWindow(dto.date);
    const data: Prisma.MealPlanEntryUpdateInput = {};
    if (dto.date) data.date = parseDay(dto.date);
    if (dto.type) data.type = dto.type;
    if (dto.items) data.items = (await this.cleanItems(userId, dto.items)) as unknown as Prisma.InputJsonValue;
    if (dto.note !== undefined) data.note = dto.note || null;
    if (dto.status) {
      data.status = dto.status;
      // Voltar a planejado desfaz o vínculo com a refeição registrada (o app apaga os itens que o "Comi" criou)
      if (dto.status === 'PLANNED') data.loggedMeal = { disconnect: true };
    }
    return this.serialize(await this.prisma.mealPlanEntry.update({ where: { id }, data }));
  }

  async remove(userId: string, id: string) {
    const e = await this.owned(userId, id);
    await this.prisma.mealPlanEntry.delete({ where: { id } });
    return this.snapshot(e);
  }

  /** "Limpar dia": apaga todos os itens da data e devolve os snapshots para o "Desfazer". */
  async clearDay(userId: string, date: string) {
    const rows = await this.prisma.mealPlanEntry.findMany({ where: { userId, date: parseDay(date) } });
    await this.prisma.mealPlanEntry.deleteMany({ where: { userId, id: { in: rows.map((r) => r.id) } } });
    return { snapshots: rows.map((r) => this.snapshot(r)) };
  }

  async restore(userId: string, snapshots: PlanSnapshotDto[]) {
    if (snapshots.length === 0) throw new BadRequestException('Nada para restaurar');
    const ids = snapshots.map((s) => s.id);
    if ((await this.prisma.mealPlanEntry.count({ where: { id: { in: ids } } })) > 0) throw new ConflictException('Este item já foi restaurado');
    const rows: MealPlanEntry[] = [];
    for (const s of snapshots) {
      const items = await this.cleanItems(userId, s.items);
      rows.push(
        await this.prisma.mealPlanEntry.create({
          data: {
            id: s.id,
            userId,
            date: parseDay(s.date),
            type: s.type,
            items: items as unknown as Prisma.InputJsonValue,
            note: s.note || null,
            status: s.status,
            batchId: s.batchId ?? null,
          },
        }),
      );
    }
    return { entries: rows.map((r) => this.serialize(r)) };
  }

  // ---------------------------------------------------------------- registrar ("Comi") e pular

  /**
   * Cria a refeição real com os itens do plano (com o ajuste de porção). Se já houver refeição própria do mesmo tipo
   * naquela data, os itens entram nela. Devolve os ids dos itens criados, para o "Desfazer" do app.
   */
  async log(userId: string, id: string, dto: LogPlanDto) {
    const e = await this.owned(userId, id);
    if (e.status === PlanStatus.LOGGED) throw new ConflictException('Este item já foi registrado');
    const planned = this.itemsOf(e);
    if (dto.grams && dto.grams.length !== planned.length) throw new BadRequestException('Informe os gramas de cada item');
    const date = dto.date ?? formatDay(e.date);
    if (date > latestAllowedDay()) throw new BadRequestException('Não dá para registrar em uma data futura');

    const scaled = planned.map((i, n) => (dto.grams ? scaleItem(i, dto.grams[n]) : i));
    const data = await this.meals.keepVisibleRecipeIds(
      userId,
      scaled.map(({ foodId: _foodId, ...i }) => i),
    );

    const out = await this.prisma.$transaction(async (tx) => {
      // Refeição própria do dia e do tipo (as recebidas por divisão da casa não recebem itens do plano)
      const existing = await tx.meal.findFirst({ where: { userId, date: parseDay(date), type: e.type, sharedGroupId: null }, orderBy: { createdAt: 'asc' } });
      const mealId =
        existing?.id ??
        (await tx.meal.create({ data: { userId, date: parseDay(date), type: e.type, source: MealSource.SEARCH, note: null } })).id;
      const addedItemIds: string[] = [];
      for (const item of data) addedItemIds.push((await tx.mealItem.create({ data: { ...item, mealId } })).id);
      const entry = await tx.mealPlanEntry.update({ where: { id }, data: { status: PlanStatus.LOGGED, loggedMealId: mealId } });
      const meal = await tx.meal.findUniqueOrThrow({ where: { id: mealId }, include: { items: true } });
      return { entry, meal, addedItemIds, merged: !!existing };
    });
    return { entry: this.serialize(out.entry), meal: this.meals.serializeMeal(out.meal), addedItemIds: out.addedItemIds, merged: out.merged };
  }

  async link(userId: string, id: string, mealId: string) {
    const e = await this.owned(userId, id);
    if (e.status === PlanStatus.LOGGED) throw new ConflictException('Este item já foi registrado');
    const meal = await this.prisma.meal.findFirst({ where: { id: mealId, userId }, select: { id: true } });
    if (!meal) throw new NotFoundException('Refeição não encontrada');
    return this.serialize(await this.prisma.mealPlanEntry.update({ where: { id }, data: { status: PlanStatus.LOGGED, loggedMealId: meal.id } }));
  }

  async skip(userId: string, id: string) {
    const e = await this.owned(userId, id);
    if (e.status === PlanStatus.LOGGED) throw new ConflictException('Este item já foi registrado');
    return this.serialize(await this.prisma.mealPlanEntry.update({ where: { id: e.id }, data: { status: PlanStatus.SKIPPED } }));
  }

  // ---------------------------------------------------------------- cópias e lote

  /** Copia o plano de um dia, ou o que foi registrado nele, para outras datas. Não sobrescreve nada. */
  async copy(userId: string, dto: CopyPlanDto) {
    const sources = dto.source === 'plan' ? await this.planSources(userId, dto.fromDate, dto.fromDate) : await this.loggedSources(userId, dto.fromDate);
    const dates = [...new Set(dto.toDates)];
    return this.place(userId, dates.map((date) => ({ date, sources: sources.get(dto.fromDate) ?? [] })));
  }

  /** Copia a semana inteira (7 dias) para outra, usando o início de semana do perfil. */
  async copyWeek(userId: string, dto: CopyWeekDto) {
    const profile = await this.prisma.profile.findUnique({ where: { userId }, select: { weekStartsOn: true } });
    const startDay = profile?.weekStartsOn === 'SUNDAY' ? 0 : 1;
    if (weekdayOf(dto.fromWeekStart) !== startDay || weekdayOf(dto.toWeekStart) !== startDay) {
      throw new BadRequestException('Use o primeiro dia da semana');
    }
    if (dto.fromWeekStart === dto.toWeekStart) throw new BadRequestException('Escolha outra semana');
    const sources = await this.planSources(userId, dto.fromWeekStart, addDays(dto.fromWeekStart, 6));
    return this.place(
      userId,
      Array.from({ length: 7 }, (_, i) => ({ date: addDays(dto.toWeekStart, i), sources: sources.get(addDays(dto.fromWeekStart, i)) ?? [] })),
    );
  }

  /** "Preparar em lote": uma entrada por porção distribuída, todas com o mesmo batchId. */
  async batch(userId: string, dto: BatchPlanDto) {
    if (dto.assignments.length > dto.portions) throw new BadRequestException('Há mais refeições do que porções');
    for (const a of dto.assignments) this.assertWindow(a.date);
    const recipe = await this.recipes.visibleRecipe(userId, dto.recipeId);
    if (!recipe) throw new NotFoundException('Receita não encontrada');
    const grams = dto.gramsPerPortion ?? (recipe.servings ? round1(recipe.baseGrams / recipe.servings) : null);
    if (!grams) throw new BadRequestException('Informe os gramas de cada porção');
    const f = grams / 100;
    const item: PlanItem = {
      name: recipe.name,
      grams,
      kcal: round1(recipe.kcal100 * f),
      protein: round1(recipe.protein100 * f),
      carbs: round1(recipe.carbs100 * f),
      fat: round1(recipe.fat100 * f),
      recipeId: recipe.id,
    };
    const batchId = crypto.randomUUID();
    const rows = await this.prisma.$transaction(
      dto.assignments.map((a) =>
        this.prisma.mealPlanEntry.create({
          data: { userId, date: parseDay(a.date), type: a.type, items: [item] as unknown as Prisma.InputJsonValue, batchId },
        }),
      ),
    );
    return { batchId, created: rows.length, remaining: dto.portions - rows.length, entries: rows.map((r) => this.serialize(r)) };
  }

  // ---------------------------------------------------------------- internos

  private async planSources(userId: string, from: string, to: string) {
    const rows = await this.prisma.mealPlanEntry.findMany({
      where: { userId, status: { in: [PlanStatus.PLANNED, PlanStatus.LOGGED] }, date: { gte: parseDay(from), lte: parseDay(to) } },
      orderBy: { createdAt: 'asc' },
    });
    const by = new Map<string, Source[]>();
    for (const r of rows) {
      const d = formatDay(r.date);
      by.set(d, [...(by.get(d) ?? []), { type: r.type, items: this.itemsOf(r), note: r.note }]);
    }
    return by;
  }

  /** O que foi registrado no dia (uma entrada por tipo de refeição; várias refeições do mesmo tipo se juntam). */
  private async loggedSources(userId: string, day: string) {
    const meals = await this.prisma.meal.findMany({ where: { userId, date: parseDay(day) }, include: { items: true }, orderBy: { createdAt: 'asc' } });
    const byType = new Map<MealType, PlanItem[]>();
    for (const m of meals) {
      const items = m.items.map(({ name, grams, kcal, protein, carbs, fat, recipeId }) => ({ name, grams, kcal, protein, carbs, fat, ...(recipeId ? { recipeId } : {}) }));
      byType.set(m.type, [...(byType.get(m.type) ?? []), ...items]);
    }
    const sources: Source[] = [...byType.entries()].filter(([, items]) => items.length > 0).map(([type, items]) => ({ type, items: items.slice(0, 30), note: null }));
    return new Map([[day, sources]]);
  }

  /** Cria as entradas PLANNED; pula (e conta) o que já existe naquele dia e tipo ou cai fora da janela de datas. */
  private async place(userId: string, targets: { date: string; sources: Source[] }[]) {
    const existing = await this.prisma.mealPlanEntry.findMany({
      where: { userId, date: { in: targets.map((t) => parseDay(t.date)) } },
      select: { date: true, type: true },
    });
    const taken = new Set(existing.map((e) => `${formatDay(e.date)}|${e.type}`));
    const skipped: SkippedPlan[] = [];
    const data: Prisma.MealPlanEntryCreateManyInput[] = [];
    for (const t of targets) {
      for (const s of t.sources) {
        const key = `${t.date}|${s.type}`;
        if (!inWindow(t.date)) skipped.push({ date: t.date, type: s.type, reason: 'fora_do_periodo' });
        else if (taken.has(key)) skipped.push({ date: t.date, type: s.type, reason: 'ja_planejado' });
        else {
          taken.add(key);
          data.push({ userId, date: parseDay(t.date), type: s.type, items: s.items as unknown as Prisma.InputJsonValue, note: s.note });
        }
      }
    }
    if (data.length) await this.prisma.mealPlanEntry.createMany({ data });
    return { created: data.length, skipped };
  }

  private assertWindow(day: string) {
    if (!inWindow(day)) throw new BadRequestException('Planeje de hoje até 30 dias à frente');
  }

  private async owned(userId: string, id: string) {
    const e = await this.prisma.mealPlanEntry.findFirst({ where: { id, userId } });
    if (!e) throw new NotFoundException('Item do plano não encontrado');
    return e;
  }

  /** Receitas que a pessoa não pode ver viram item avulso (mesma regra das refeições). */
  private async cleanItems(userId: string, items: PlanItemDto[]): Promise<PlanItem[]> {
    return this.meals.keepVisibleRecipeIds(userId, items) as Promise<PlanItem[]>;
  }

  private itemsOf(e: Pick<MealPlanEntry, 'items'>): PlanItem[] {
    return Array.isArray(e.items) ? (e.items as unknown as PlanItem[]) : [];
  }

  private serialize(e: MealPlanEntry) {
    return {
      id: e.id,
      date: formatDay(e.date),
      type: e.type,
      items: this.itemsOf(e),
      note: e.note,
      status: e.status,
      loggedMealId: e.loggedMealId,
      batchId: e.batchId,
      totals: sumPlanItems(this.itemsOf(e)),
    };
  }

  private snapshot(e: MealPlanEntry) {
    return { id: e.id, date: formatDay(e.date), type: e.type, items: this.itemsOf(e), note: e.note, status: e.status, batchId: e.batchId };
  }
}

interface Source {
  type: MealType;
  items: PlanItem[];
  note: string | null;
}
