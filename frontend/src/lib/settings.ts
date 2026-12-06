/**
 * Ajustes (a antiga aba Perfil): as seções, na ordem da lista, e a busca por nome (puro, testável).
 * Cada seção abre uma subtela em /profile/<slug>. `keywords` são os nomes das opções que ela guarda, para a busca
 * "Buscar ajuste" achar a seção também pelo nome de uma opção (ex.: "esconder calorias" → Metas e plano).
 */

export interface SettingsSection {
  slug: string;
  title: string;
  keywords: string[];
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { slug: 'metas', title: 'Metas e plano', keywords: ['metas diárias', 'calorias', 'proteína', 'proteína por kg', 'gramas por kg', 'ganhar massa', 'esconder calorias', 'meta adaptativa', 'semana começa', 'objetivo', 'altura', 'idade', 'atividade', 'jejum intermitente', 'janela de jejum'] },
  { slug: 'peso', title: 'Peso e meta de peso', keywords: ['registrar peso', 'meta de peso', 'tendência', 'importar histórico', 'app saúde', 'csv'] },
  { slug: 'agua', title: 'Água', keywords: ['contador de água', 'meta de água', 'garrafa', 'copo'] },
  { slug: 'movimento', title: 'Movimento e treino', keywords: ['meta de movimento', 'minutos por dia', 'dias de descanso', 'treino', 'estimar calorias do treino', 'somar à meta'] },
  { slug: 'hoje', title: 'Tela Hoje', keywords: ['medidor', 'centro do medidor', 'legenda', 'calorias gastas', 'mostrar proteína', 'carboidratos', 'gorduras', 'personalizar', 'o que aparece'] },
  { slug: 'suplementos', title: 'Suplementos e medicações', keywords: ['suplementos', 'medicações', 'lembretes', 'glp-1', 'modo glp-1', 'piso de proteína', 'bem-estar'] },
  { slug: 'casa', title: 'Casa', keywords: ['convidar', 'dividir refeição', 'receitas da casa', 'sair da casa'] },
  { slug: 'relatorios', title: 'Relatórios e compartilhamento', keywords: ['relatório para o nutricionista', 'link', 'pdf', 'mostrar peso nos relatórios', 'código', 'aparelhos'] },
  { slug: 'dados', title: 'Exportar e importar dados', keywords: ['exportar', 'baixar csv', 'refeições favoritas', 'favoritas', 'importar'] },
  { slug: 'atalhos', title: 'Atalhos', keywords: ['siri', 'android', 'atalhos de teclado', 'links dos atalhos', 'voz'] },
  { slug: 'acessibilidade', title: 'Acessibilidade', keywords: ['alto contraste', 'reduzir transparência', 'reduzir movimento', 'texto grande', 'leitor de tela'] },
  { slug: 'ia', title: 'Uso da IA', keywords: ['cota', 'análise por foto', 'descrição', 'limite mensal'] },
  { slug: 'privacidade', title: 'Privacidade e conta', keywords: ['termos de uso', 'política de privacidade', 'excluir conta', 'apagar meus dados'] },
];

export const findSection = (slug: string) => SETTINGS_SECTIONS.find((s) => s.slug === slug);

/** Sem acento, minúsculo, só letras e números (a busca ignora "Á" x "a" e pontuação). */
export const normalizeText = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Seções que combinam com a busca (pelo título ou por uma opção). Busca vazia = todas. Todas as palavras precisam aparecer. */
export function filterSections(query: string, sections: readonly SettingsSection[] = SETTINGS_SECTIONS): SettingsSection[] {
  const words = normalizeText(query).split(' ').filter(Boolean);
  if (words.length === 0) return [...sections];
  return sections.filter((s) => {
    const hay = normalizeText([s.title, ...s.keywords].join(' '));
    return words.every((w) => hay.includes(w));
  });
}
