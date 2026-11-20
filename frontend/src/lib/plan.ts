/**
 * Planejamento de refeições (puro, testável). O planejado NUNCA entra nos totais do dia: só o que foi registrado conta.
 * Tom neutro: o plano é uma intenção, não uma cobrança.
 */

export type PlanMealType = 'BREAKFAST' | 'LUNCH' | 'SNACK' | 'DINNER';
export type PlanStatus = 'PLANNED' | 'LOGGED' | 'SKIPPED';

export interface PlanMacros {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface PlanItem extends PlanMacros {
  name: string;
  grams: number;
  foodId?: string;
  recipeId?: string;
}

export interface PlanEntry {
  id: string;
  date: string;
  type: PlanMealType;
  items: PlanItem[];
  note: string | null;
  status: PlanStatus;
  loggedMealId: string | null;
  batchId: string | null;
  totals: PlanMacros;
}

export interface PlanDay {
  date: string;
  entries: PlanEntry[];
  /** O plano do dia (sem os "não comi"). */
  totals: PlanMacros;
  /** Só o que ainda falta registrar. */
  pending: PlanMacros;
}

export interface PlanRange {
  from: string;
  to: string;
  days: PlanDay[];
}

export interface PlanSnapshot {
  id: string;
  date: string;
  type: PlanMealType;
  items: PlanItem[];
  note: string | null;
  status: PlanStatus;
  batchId: string | null;
}

export interface PlanSkipped {
  date: string;
  type: PlanMealType;
  reason: 'ja_planejado' | 'fora_do_periodo';
}

/** Janelas fixas da tela: 4 semanas a partir do início da semana de hoje (cabe nos 31 dias da API). */
export const PLAN_WEEKS = 4;

const int = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const n0 = (n: number) => int.format(Math.round(n));
const round1 = (n: number) => Math.round(n * 10) / 10;

export const planRangeKey = (from: string, to: string) => `/plan?from=${from}&to=${to}`;

export const EMPTY_MACROS: PlanMacros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

export function addMacros(a: PlanMacros, b: PlanMacros): PlanMacros {
  return { kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat };
}

/** Itens do plano ajustados para outra porção (macros na mesma proporção). */
export function scaleItem(item: PlanItem, grams: number): PlanItem {
  if (!(item.grams > 0)) return { ...item, grams };
  const f = grams / item.grams;
  return { ...item, grams: round1(grams), kcal: round1(item.kcal * f), protein: round1(item.protein * f), carbs: round1(item.carbs * f), fat: round1(item.fat * f) };
}

export function sumItems(items: PlanMacros[]): PlanMacros {
  return items.reduce(addMacros, EMPTY_MACROS);
}

/** "Plano: 1.950 de 2.400 kcal · P 140 de 194 g". Com "esconder calorias", só as macros. */
export function planSummary(planned: PlanMacros, targets: PlanMacros | null | undefined, hideCalories: boolean): string {
  if (!targets) return hideCalories ? `Plano: P ${n0(planned.protein)} g` : `Plano: ${n0(planned.kcal)} kcal · P ${n0(planned.protein)} g`;
  const p = `P ${n0(planned.protein)} de ${n0(targets.protein)} g`;
  return hideCalories ? `Plano: ${p}` : `Plano: ${n0(planned.kcal)} de ${n0(targets.kcal)} kcal · ${p}`;
}

/** Dica local (sem IA): proteína planejada abaixo de 85% da meta. Neutra, sem cobrança. */
export function proteinHint(planned: PlanMacros, targets: PlanMacros | null | undefined, weekdayLabel: string): string | null {
  if (!targets || !(targets.protein > 0) || planned.kcal <= 0) return null;
  if (planned.protein >= targets.protein * 0.85) return null;
  return `Faltam ${n0(targets.protein - planned.protein)} g de proteína no plano de ${weekdayLabel}.`;
}

/** "Seguindo o plano": o que já foi registrado mais o que ainda está planejado. */
export const projectedTotals = (logged: PlanMacros, pending: PlanMacros): PlanMacros => addMacros(logged, pending);

export const hasPending = (pending: PlanMacros) => pending.kcal > 0 || pending.protein > 0;

/** "Seguindo o plano: 2.050 de 2.400 kcal" (ou a proteína, sem calorias). */
export function followingPlanLine(projected: PlanMacros, targets: PlanMacros, hideCalories: boolean): string {
  return hideCalories
    ? `Seguindo o plano: ${n0(projected.protein)} de ${n0(targets.protein)} g de proteína`
    : `Seguindo o plano: ${n0(projected.kcal)} de ${n0(targets.kcal)} kcal`;
}

/** Entradas ainda por registrar, em um dia, por tipo de refeição. */
export const pendingFor = (entries: PlanEntry[], type: PlanMealType) => entries.filter((e) => e.type === type && e.status === 'PLANNED');

/** Pode planejar de hoje em diante. */
export const canPlanOn = (date: string, today: string) => date >= today;
