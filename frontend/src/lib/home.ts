'use client';

import type { Middleware, ScopedMutator } from 'swr';
import { addDays } from './date';
import type { PlanDay } from './plan';

/**
 * A Home abre com UMA chamada (GET /api/home). A resposta é gravada no cache do SWR sob as chaves das rotas próprias
 * (/days/:date, /water, /fasting/current…), então os componentes continuam lendo com os mesmos hooks, sem pedir de novo.
 * As Sheets seguem usando os endpoints próprios; depois de cada ação a Home revalida /api/home.
 */

export interface HomeData {
  date: string;
  today: string;
  flags: { hideCalories: boolean; waterEnabled: boolean; movementEnabled: boolean; fastingEnabled: boolean; supplementsEnabled: boolean; glp1Mode: boolean };
  day: unknown;
  yesterday: unknown;
  plan: PlanDay;
  water: unknown;
  movementWeek: unknown;
  lastWorkout: unknown;
  fasting: unknown;
  supplements: { plans: unknown; day: unknown } | null;
  offers: unknown;
  notices: unknown;
  weeklyPending: { weekStart: string } | null;
  weeklyReport: unknown;
  favorites: unknown;
  firstSteps: unknown;
  lastLog: unknown;
  glp1: { summary: unknown; wellbeing: unknown } | null;
  aiQuota: unknown;
  ranges: Record<string, unknown>;
}

/** Por quanto tempo uma chave gravada pela Home dispensa o pedido ao montar o componente que a lê. */
const SEED_TTL_MS = 30_000;
const seeded = new Map<string, number>();

/** A data da Home aberta agora (para as ações revalidarem a Home em vez de cada pedaço). */
let activeHomeDate: string | null = null;
export const setActiveHome = (date: string | null) => {
  activeHomeDate = date;
};
export const getActiveHome = () => activeHomeDate;

/** Chaves do SWR para cada pedaço da resposta (as mesmas que os componentes usam). */
export function homeKeys(h: HomeData, hour: number): [string, unknown][] {
  const { date, today } = h;
  const keys: [string, unknown][] = [
    [`/days/${date}`, h.day],
    [`/days/${addDays(date, -1)}`, h.yesterday],
    [`/plan?from=${date}&to=${date}`, { from: date, to: date, days: [h.plan] }],
    [`/workouts/week?today=${date}`, h.movementWeek],
    ['/workouts/last', h.lastWorkout],
    ['/shared-meals/offers', h.offers],
    ['/reports/shares/notices', h.notices],
    [`/reports/weekly/pending?today=${today}&hour=${hour}`, h.weeklyPending],
    [`/meals/last-log?today=${today}`, h.lastLog],
    ['/ai/quota', h.aiQuota],
    ['/favorites', h.favorites],
    ['/first-steps', h.firstSteps],
  ];
  if (h.weeklyPending) keys.push([`/reports/weekly?week=${h.weeklyPending.weekStart}`, h.weeklyReport]);
  for (const [from, range] of Object.entries(h.ranges)) keys.push([`/days?from=${from}&to=${today}`, range]);
  if (h.flags.waterEnabled) keys.push([`/water?date=${date}`, h.water]);
  if (h.flags.fastingEnabled) keys.push(['/fasting/current', h.fasting]);
  if (h.supplements) {
    keys.push([`/supplements/plans?today=${today}`, h.supplements.plans], [`/supplements/day?date=${date}`, h.supplements.day]);
  }
  if (h.glp1) keys.push([`/glp1/summary?today=${today}`, h.glp1.summary], [`/wellbeing/${date}`, h.glp1.wellbeing]);
  return keys;
}

/** Grava a resposta da Home no cache, sem disparar nenhum pedido. */
export async function seedHome(mutate: ScopedMutator, h: HomeData, hour: number) {
  const now = Date.now();
  await Promise.all(
    homeKeys(h, hour).map(([key, value]) => {
      seeded.set(key, now);
      return mutate(key, value, { revalidate: false });
    }),
  );
}

/**
 * Middleware do SWR: uma chave que a Home acabou de gravar não é pedida de novo ao montar o componente
 * (ele lê o cache). Foco da janela e `mutate` seguem revalidando normalmente.
 */
export const homeSeedMiddleware: Middleware = (useSWRNext) => (key, fetcher, config) => {
  const k = typeof key === 'function' ? undefined : key;
  const fresh = typeof k === 'string' && (seeded.get(k) ?? 0) > Date.now() - SEED_TTL_MS;
  return useSWRNext(key, fetcher, fresh ? { ...config, revalidateOnMount: false, revalidateIfStale: false } : config);
};
