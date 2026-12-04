/**
 * "Primeiros passos" (puro, testável): o card de descoberta aparece só para contas novas e some quando tudo foi feito.
 * Nenhum item vira cobrança: o que já foi usado só aparece marcado.
 */

export const FIRST_STEPS_DAYS = 14;

export interface FirstStepsDone {
  /** Refeição registrada por foto, descrição ou voz. */
  aiMeal: boolean;
  water: boolean;
  workout: boolean;
  goalWeight: boolean;
  favorite: boolean;
  /** Já planejou alguma refeição (o card sugere "amanhã"). */
  plan: boolean;
}

export type FirstSteps = { done: FirstStepsDone } | null;

const DAY_MS = 86_400_000;

/** Conta com menos de 14 dias. */
export const isNewAccount = (createdAt: Date, now = new Date()) => now.getTime() - createdAt.getTime() < FIRST_STEPS_DAYS * DAY_MS;

export const allDone = (d: FirstStepsDone) => Object.values(d).every(Boolean);
