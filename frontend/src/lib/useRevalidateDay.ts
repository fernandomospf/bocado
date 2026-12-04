'use client';

import { useCallback } from 'react';
import { useSWRConfig } from 'swr';
import { getActiveHome } from './home';

/** O dia, a faixa da semana/histórico, o "Para fechar o dia" e os recentes dependem das refeições. */
export function useRevalidateDay() {
  const { mutate } = useSWRConfig();
  return useCallback(
    (date: string) =>
      mutate(
        (key) =>
          typeof key === 'string' &&
          // Com a Home aberta nesse dia, /home refaz o dia, as faixas e o plano de uma vez (e regrava o cache de cada um)
          ((getActiveHome() === date ? key.startsWith('/home') : key === `/days/${date}` || key.startsWith('/home')) ||
            (getActiveHome() !== date && key.startsWith('/days?')) ||
            key === '/first-steps' ||
            key.startsWith('/suggestions/close-day') ||
            key.startsWith('/meals/recent')),
      ),
    [mutate],
  );
}
