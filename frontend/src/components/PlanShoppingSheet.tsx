'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { errorMessage } from '@/lib/api';
import { addDays, dayMonth, weekStart } from '@/lib/date';
import type { ShoppingGroup } from '@/lib/shopping';
import type { WeekStart } from '@/lib/types';
import { Sheet } from './Sheet';
import { ShoppingResult } from './ShoppingResult';

type Period = 'week' | 'next' | 'custom';

interface PlanShopping {
  from: string;
  to: string;
  entryCount: number;
  groups: ShoppingGroup[];
  itemCount: number;
}

/** Lista de compras do que está planejado (só itens ainda não registrados), com os mesmos recursos da lista de receitas. */
export function PlanShoppingSheet({ today, weekStartsOn, onClose }: { today: string; weekStartsOn: WeekStart; onClose: () => void }) {
  const [period, setPeriod] = useState<Period>('week');
  const thisStart = weekStart(today, weekStartsOn);
  const [custom, setCustom] = useState({ from: today, to: addDays(today, 6) });

  // "Esta semana" começa hoje: o que ficou para trás não precisa ser comprado
  const range =
    period === 'week'
      ? { from: today, to: addDays(thisStart, 6) }
      : period === 'next'
        ? { from: addDays(thisStart, 7), to: addDays(thisStart, 13) }
        : custom;
  const valid = range.from <= range.to && range.to <= addDays(range.from, 30);
  const { data, error, isLoading } = useSWR<PlanShopping>(valid ? `/plan/shopping-list?from=${range.from}&to=${range.to}` : null, { revalidateOnFocus: false });

  return (
    <Sheet open title="Lista de compras do plano" onClose={onClose}>
      <div className="stack-lg">
        <div className="stack" style={{ gap: 2 }}>
          <h2 className="title">Lista de compras do plano</h2>
          <p className="caption">
            {dayMonth(range.from)} a {dayMonth(range.to)} · só o que ainda está planejado
          </p>
        </div>

        <div className="segmented" role="group" aria-label="Período">
          {(
            [
              ['week', 'Esta semana'],
              ['next', 'Próxima'],
              ['custom', 'Personalizado'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={period === id} onClick={() => setPeriod(id)}>
              {label}
            </button>
          ))}
        </div>

        {period === 'custom' && (
          <div className="grid-2">
            <label className="field">
              <span className="field-label">De</span>
              <input className="input" type="date" value={custom.from} min={today} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, from: e.target.value }))} />
            </label>
            <label className="field">
              <span className="field-label">Até</span>
              <input className="input" type="date" value={custom.to} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))} />
            </label>
          </div>
        )}
        {!valid && <p className="caption">Escolha um período de até 31 dias.</p>}

        {error && (
          <p className="alert" role="alert">
            {errorMessage(error)}
          </p>
        )}
        {isLoading && <div className="skeleton" style={{ height: 80 }} />}
        {data && data.itemCount === 0 && <p className="body-2">Nada planejado neste período. Quando você planejar refeições, os ingredientes aparecem aqui.</p>}
        {data && data.itemCount > 0 && (
          <ShoppingResult groups={data.groups} caption={`${data.entryCount} ${data.entryCount === 1 ? 'refeição planejada' : 'refeições planejadas'}`} />
        )}
      </div>
    </Sheet>
  );
}
