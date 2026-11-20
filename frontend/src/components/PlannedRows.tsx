'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { fmtInt } from '@/lib/format';
import type { PlanEntry } from '@/lib/plan';
import type { usePlanActions } from '@/lib/usePlan';
import { PREFILL_KEY } from './CloseDayCard';

/**
 * Itens planejados dentro do card da refeição, como linhas "fantasma" (tom mais claro, selo "Planejado").
 * Hoje: "Comi" registra exatamente, "Ajustar" abre a Nova refeição preenchida e, em "…", "Não comi".
 * Dias passados: só um aviso neutro ("Planejado · não registrado"), sem botões e sem cobrança.
 */
export function PlannedRows({
  entries,
  date,
  today,
  hide,
  actions,
}: {
  entries: PlanEntry[];
  date: string;
  today: string;
  hide: boolean;
  actions: ReturnType<typeof usePlanActions>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const pending = entries.filter((e) => e.status === 'PLANNED');
  if (pending.length === 0) return null;
  const isToday = date === today;
  const isPast = date < today;

  function adjust(e: PlanEntry) {
    sessionStorage.setItem(
      PREFILL_KEY,
      JSON.stringify({ date, type: e.type, planId: e.id, items: e.items.map(({ recipeId: _r, ...i }) => i) }),
    );
    router.push(`/add?type=${e.type}&date=${date}&prefill=1`);
  }

  return (
    <div className="planned-rows" aria-label="Planejado">
      {pending.map((e) => {
        const name = e.items.slice(0, 2).map((i) => i.name).join(' + ') + (e.items.length > 2 ? ` +${e.items.length - 2}` : '');
        const value = hide ? `${fmtInt(e.totals.protein)} g` : `${fmtInt(e.totals.kcal)} kcal`;
        return (
          <div key={e.id} className="planned-row" data-past={isPast || undefined}>
            <div className="planned-main">
              <span className="list-row-title">{name}</span>
              <span className="list-row-sub num">
                <span className="badge badge-planned">{isPast ? 'Planejado · não registrado' : 'Planejado'}</span> {value}
              </span>
            </div>
            {isToday && (
              <div className="planned-actions">
                <button
                  type="button"
                  className="btn btn-primary plan-comi"
                  disabled={busy === e.id}
                  onClick={async () => {
                    setBusy(e.id);
                    await actions.log(e);
                    setBusy(null);
                  }}
                >
                  Comi
                </button>
                <button type="button" className="btn btn-glass plan-comi" onClick={() => adjust(e)}>
                  Ajustar
                </button>
                <span className="planned-menu">
                  <button
                    type="button"
                    className="btn btn-ghost plan-more"
                    aria-label={`Mais opções para ${name}`}
                    aria-haspopup="menu"
                    aria-expanded={menu === e.id}
                    onClick={() => setMenu(menu === e.id ? null : e.id)}
                  >
                    …
                  </button>
                  {menu === e.id && (
                    <span className="planned-pop glass" role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        className="quick-sub"
                        onClick={() => {
                          setMenu(null);
                          void actions.skip(e);
                        }}
                      >
                        Não comi
                      </button>
                    </span>
                  )}
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
