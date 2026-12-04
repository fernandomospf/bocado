/** "Primeiros passos" na Home (puro, testável): os itens, o que já foi feito e quando o card existe. Sem percentuais. */

export type FirstStepId = 'aiMeal' | 'water' | 'workout' | 'goalWeight' | 'favorite' | 'plan';

export interface FirstStepsData {
  done: Record<FirstStepId, boolean>;
}

export const FIRST_STEPS_HIDDEN_KEY = 'bocado:first-steps:hidden';

/** Os itens, na ordem da lista (no máximo 6). */
export const FIRST_STEP_ITEMS: readonly { id: FirstStepId; label: string; action: string }[] = [
  { id: 'aiMeal', label: 'Registrar uma refeição por foto, descrição ou voz', action: 'Descrever' },
  { id: 'water', label: 'Registrar água', action: 'Registrar' },
  { id: 'workout', label: 'Registrar um treino', action: 'Registrar' },
  { id: 'goalWeight', label: 'Definir a meta de peso', action: 'Definir' },
  { id: 'favorite', label: 'Salvar uma refeição favorita', action: 'Ver como' },
  { id: 'plan', label: 'Planejar o dia de amanhã', action: 'Planejar' },
];

export const allStepsDone = (d: FirstStepsData['done']) => FIRST_STEP_ITEMS.every((i) => d[i.id]);

/** O card existe para contas novas (o servidor manda nulo para as de 14 dias ou mais), enquanto houver algo a descobrir e a pessoa não o ocultou. */
export function firstStepsVisible(data: FirstStepsData | null | undefined, hidden: boolean): boolean {
  return !!data && !hidden && !allStepsDone(data.done);
}
