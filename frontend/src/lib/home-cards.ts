/**
 * Hierarquia da Home, num lugar só (puro, testável).
 *
 * Ordem na tela: 1) cluster de medidores (sempre); 2) no máximo UM card de destaque, logo abaixo, e uma linha
 * compacta "N avisos" para os demais; 3) linhas compactas (jejum ativo, "Como você está hoje?"); 4) as seções
 * (Refeições, Atividades, Suplementos e medicações).
 */

export type HomeCardId = 'offers' | 'notice' | 'weekly' | 'return' | 'glp1' | 'start';

/** Prioridade do destaque, da maior para a menor. "Primeiros passos" é sempre o último. */
export const CARD_PRIORITY: readonly HomeCardId[] = ['offers', 'notice', 'weekly', 'return', 'glp1', 'start'];

export type Eligible = Partial<Record<HomeCardId, boolean>>;

export interface PickedCards {
  /** O único card mostrado em destaque (nulo se nenhum está ativo). */
  featured: HomeCardId | null;
  /** Os outros cards ativos, na mesma ordem de prioridade (vão para a folha "Avisos"). */
  others: HomeCardId[];
  /** Todos os ativos, na ordem de prioridade (o conteúdo da folha). */
  all: HomeCardId[];
}

export function pickCards(eligible: Eligible): PickedCards {
  const all = CARD_PRIORITY.filter((id) => eligible[id]);
  return { featured: all[0] ?? null, others: all.slice(1), all };
}

/** "1 aviso", "2 avisos". */
export const avisosLabel = (n: number) => `${n} ${n === 1 ? 'aviso' : 'avisos'}`;

/** Evento que os cards disparam ao ser dispensados (a Home refaz a escolha do destaque). */
export const HOME_CARDS_EVENT = 'bocado:home-cards';
