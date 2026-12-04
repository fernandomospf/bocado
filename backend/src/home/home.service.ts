import { ForbiddenException, Injectable } from '@nestjs/common';
import { addDays } from '../plan/plan';
import { AiQuotaService } from '../ai-usage/ai-quota.service';
import { FavoritesService } from '../favorites/favorites.service';
import { FastingService } from '../fasting/fasting.service';
import { assertHealthAccess } from '../glp1/glp1.access';
import { Glp1Service } from '../glp1/glp1.service';
import { WellbeingService } from '../glp1/wellbeing.service';
import { MealsService } from '../meals/meals.service';
import { SharedMealsService } from '../meals/shared-meals.service';
import { PlanService } from '../plan/plan.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReportsService } from '../reports/reports.service';
import { ReportSharesService } from '../reports/shares.service';
import { assertSupplementsAccess } from '../supplements/supplements.guard';
import { SupplementsService } from '../supplements/supplements.service';
import { WaterService } from '../water/water.service';
import { WorkoutsService } from '../workouts/workouts.service';
import type { HomeQueryDto } from './home.dto';
import { type FirstSteps, isNewAccount } from './first-steps';

/** Roda a checagem de acesso de um módulo sensível: só passa quem pode ver (menor de 18 anos e módulo desligado ficam de fora). */
async function allowed(check: () => Promise<void>): Promise<boolean> {
  try {
    await check();
    return true;
  } catch (err) {
    if (err instanceof ForbiddenException) return false;
    throw err;
  }
}

/**
 * Tudo o que a Home precisa para abrir, numa chamada só. Cada pedaço vem do MESMO serviço que a rota própria usa (o
 * formato é idêntico, o app grava cada um no cache da rota correspondente). As consultas rodam em paralelo (Promise.all),
 * sem N+1, e os módulos sensíveis (suplementos, jejum, GLP-1) só são consultados quando a pessoa os ativou. Só dados
 * do próprio usuário.
 */
@Injectable()
export class HomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly meals: MealsService,
    private readonly shared: SharedMealsService,
    private readonly plan: PlanService,
    private readonly water: WaterService,
    private readonly workouts: WorkoutsService,
    private readonly fasting: FastingService,
    private readonly supplements: SupplementsService,
    private readonly reports: ReportsService,
    private readonly shares: ReportSharesService,
    private readonly glp1: Glp1Service,
    private readonly wellbeing: WellbeingService,
    private readonly quota: AiQuotaService,
    private readonly favorites: FavoritesService,
  ) {}

  /**
   * Primeiros passos: só para contas com menos de 14 dias (nulo = o card não existe para essa pessoa). Cada item é
   * marcado pelo uso do recurso, lendo só dados do próprio usuário.
   */
  async firstSteps(userId: string): Promise<FirstSteps> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true, profile: { select: { goalWeightKg: true } } } });
    if (!user || !isNewAccount(user.createdAt)) return null;
    const has = (n: number) => n > 0;
    const [aiMeal, water, workout, favorite, plan] = await Promise.all([
      this.prisma.meal.count({ where: { userId, source: { in: ['PHOTO', 'TEXT'] } }, take: 1 }),
      this.prisma.waterEntry.count({ where: { userId }, take: 1 }),
      this.prisma.workout.count({ where: { userId }, take: 1 }),
      this.prisma.favoriteMeal.count({ where: { userId }, take: 1 }),
      this.prisma.mealPlanEntry.count({ where: { userId }, take: 1 }),
    ]);
    return { done: { aiMeal: has(aiMeal), water: has(water), workout: has(workout), goalWeight: user.profile?.goalWeightKg != null, favorite: has(favorite), plan: has(plan) } };
  }

  async home(userId: string, q: HomeQueryDto) {
    const { date } = q;
    const today = q.today ?? date;
    const hour = q.hour ?? 12;
    const ranges = q.ranges ? q.ranges.split(',') : [];

    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { hideCalories: true, waterEnabled: true, movementEnabled: true },
    });
    const [fastingOn, supplementsOn, glp1On] = await Promise.all([
      allowed(() => assertHealthAccess(this.prisma, userId, ['fastingEnabled'])),
      allowed(() => assertSupplementsAccess(this.prisma, userId)),
      allowed(() => assertHealthAccess(this.prisma, userId, ['glp1Mode'])),
    ]);
    const waterOn = !!profile?.waterEnabled;

    const [day, yesterday, plan, water, movementWeek, lastWorkout, fasting, supplements, offers, notices, weekly, lastLog, glp1, aiQuota, rangeList, favorites, firstSteps] =
      await Promise.all([
        this.meals.day(userId, date),
        this.meals.day(userId, addDays(date, -1)),
        this.plan.range(userId, date, date),
        waterOn ? this.water.get(userId, date) : null,
        this.workouts.week(userId, date),
        this.workouts.last(userId),
        fastingOn ? this.fasting.current(userId) : null,
        supplementsOn ? Promise.all([this.supplements.listPlans(userId, { today }), this.supplements.day(userId, date)]).then(([plans, d]) => ({ plans, day: d })) : null,
        this.shared.listOffers(userId),
        this.shares.notices(userId),
        // O relatório da semana destacada vem junto (o card "Sua semana" mostra um resumo dele)
        this.reports.pending(userId, today, hour).then(async (pending) => ({ pending, report: pending ? await this.reports.weekly(userId, pending.weekStart) : null })),
        this.meals.lastLog(userId, today),
        glp1On ? Promise.all([this.glp1.summary(userId, today), this.wellbeing.get(userId, date)]).then(([summary, wb]) => ({ summary, wellbeing: wb })) : null,
        this.quota.quota(userId),
        Promise.all(ranges.map((from) => this.meals.range(userId, from, today).then((r) => [from, r] as const))),
        this.favorites.list(userId),
        this.firstSteps(userId),
      ]);

    return {
      date,
      today,
      flags: {
        hideCalories: !!profile?.hideCalories,
        waterEnabled: waterOn,
        movementEnabled: !!profile?.movementEnabled,
        fastingEnabled: fastingOn,
        supplementsEnabled: supplementsOn,
        glp1Mode: glp1On,
      },
      day,
      yesterday,
      plan: plan.days[0],
      water,
      movementWeek,
      lastWorkout,
      fasting,
      supplements,
      offers,
      notices,
      weeklyPending: weekly.pending,
      weeklyReport: weekly.report,
      favorites,
      firstSteps,
      lastLog,
      glp1,
      aiQuota,
      ranges: Object.fromEntries(rangeList),
    };
  }
}
