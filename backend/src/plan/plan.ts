import { formatDay, parseDay } from '../common/dates';

/** Item do snapshot guardado em MealPlanEntry.items. */
export interface PlanItem {
  name: string;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  foodId?: string;
  recipeId?: string;
}

export interface PlanTotals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

/** Quantos dias à frente se pode planejar e o tamanho máximo de uma consulta. */
export const MAX_AHEAD_DAYS = 30;
export const MAX_RANGE_DAYS = 31;
/** Planejado e não tocado, de datas passadas há mais de tantos dias, é apagado pelo job diário. */
export const STALE_PLANNED_DAYS = 7;

const DAY_MS = 86_400_000;
const round1 = (n: number) => Math.round(n * 10) / 10;

export const addDays = (day: string, n: number) => formatDay(new Date(parseDay(day).getTime() + n * DAY_MS));
export const daysBetween = (from: string, to: string) => Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / DAY_MS);

/**
 * Janela de datas em que se pode planejar. O servidor não sabe o fuso: o "hoje" mais atrasado é UTC-12 e o mais
 * adiantado UTC+14, então a janela vai de um a outro (+30 dias).
 */
export function planWindow(now = new Date()) {
  const min = formatDay(new Date(now.getTime() - 12 * 3_600_000));
  const latest = formatDay(new Date(now.getTime() + 14 * 3_600_000));
  return { min, max: addDays(latest, MAX_AHEAD_DAYS) };
}

export const inWindow = (day: string, now = new Date()) => {
  const w = planWindow(now);
  return day >= w.min && day <= w.max;
};

export function sumPlanItems(items: Pick<PlanItem, 'kcal' | 'protein' | 'carbs' | 'fat'>[]): PlanTotals {
  const t = items.reduce(
    (a, i) => ({ kcal: a.kcal + i.kcal, protein: a.protein + i.protein, carbs: a.carbs + i.carbs, fat: a.fat + i.fat }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  );
  return { kcal: Math.round(t.kcal), protein: round1(t.protein), carbs: round1(t.carbs), fat: round1(t.fat) };
}

/** Ajuste de porção: muda os gramas e os macros na mesma proporção (item sem gramas só ganha os gramas). */
export function scaleItem(item: PlanItem, grams: number): PlanItem {
  if (!(item.grams > 0)) return { ...item, grams };
  const f = grams / item.grams;
  return { ...item, grams: round1(grams), kcal: round1(item.kcal * f), protein: round1(item.protein * f), carbs: round1(item.carbs * f), fat: round1(item.fat * f) };
}

/** 0 = domingo. */
export const weekdayOf = (day: string) => parseDay(day).getUTCDay();
