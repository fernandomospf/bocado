'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { api, errorMessage } from '@/lib/api';
import { addDays, pillLabel } from '@/lib/date';
import { useDisplayPrefs } from '@/lib/display-prefs';
import { fmtInt, parseNum } from '@/lib/format';
import { MEAL_ORDER, MEAL_SHORT } from '@/lib/labels';
import type { PlanMealType } from '@/lib/plan';
import { recipeSubtitle } from '@/lib/recipe';
import type { RecipeSummary } from '@/lib/types';
import { usePlanActions } from '@/lib/usePlan';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

const MAX_PORTIONS = 14;
const DAYS = 14;

interface Slot {
  date: string;
  type: PlanMealType;
}
const same = (a: Slot, b: Slot) => a.date === b.date && a.type === b.type;

/**
 * "Preparar em lote" (marmitas): escolhe a receita, o número de porções e marca em quais dias e refeições cada porção
 * entra (uma lista com os dias e chips de refeição, que funciona igual no celular e no desktop). Mostra as porções
 * que sobram. Cada porção vira uma entrada do plano, todas com o mesmo lote.
 */
export function PlanBatchSheet({ today, recipeId, onClose }: { today: string; recipeId?: string; onClose: () => void }) {
  const { data: recipes } = useSWR<RecipeSummary[]>('/recipes');
  const { hideCalories: hide } = useDisplayPrefs();
  const actions = usePlanActions();
  const toast = useToast();
  const [pickedId, setPickedId] = useState<string | undefined>(recipeId);
  const [portions, setPortions] = useState(4);
  const [gramsText, setGramsText] = useState('');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recipe = recipes?.find((r) => r.id === pickedId);
  const left = portions - slots.length;
  const days = Array.from({ length: DAYS }, (_, i) => addDays(today, i));

  function setPortionCount(n: number) {
    const v = Math.min(MAX_PORTIONS, Math.max(1, n));
    setPortions(v);
    setSlots((s) => s.slice(0, v));
  }

  function toggle(slot: Slot) {
    setSlots((s) => (s.some((x) => same(x, slot)) ? s.filter((x) => !same(x, slot)) : s.length < portions ? [...s, slot] : s));
  }

  async function save() {
    if (!recipe) return;
    setBusy(true);
    setError(null);
    try {
      const grams = parseNum(gramsText);
      await api('/plan/batch', {
        method: 'POST',
        json: { recipeId: recipe.id, portions, ...(grams > 0 ? { gramsPerPortion: grams } : {}), assignments: slots },
      });
      await actions.refresh();
      toast.show({ message: left > 0 ? `${slots.length} porções planejadas · ${left} ficam de fora` : `${slots.length} porções planejadas`, durationMs: 4000 });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Sheet open title="Preparar em lote" onClose={onClose}>
      <div className="stack-lg">
        <div className="stack" style={{ gap: 2 }}>
          <h2 className="title">Preparar em lote</h2>
          <p className="caption">Escolha onde cada porção entra. Nada é registrado até você comer.</p>
        </div>

        {!recipe ? (
          <section className="stack" aria-label="Receita">
            {!recipes ? (
              <div className="skeleton" style={{ height: 52 }} />
            ) : recipes.length === 0 ? (
              <p className="caption">Você ainda não tem receitas. Cadastre uma para preparar em lote.</p>
            ) : (
              <ul className="list">
                {recipes.map((r) => (
                  <li key={r.id}>
                    <button type="button" className="list-row" onClick={() => setPickedId(r.id)}>
                      <span className="list-row-main">
                        <span className="list-row-title">{r.name}</span>
                        <span className="list-row-sub">{recipeSubtitle(r, hide)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : (
          <>
            <section className="stack" aria-label="Receita escolhida">
              <div className="spread">
                <strong>{recipe.name}</strong>
                {!recipeId && (
                  <button type="button" className="btn btn-ghost" onClick={() => { setPickedId(undefined); setSlots([]); }}>
                    Trocar
                  </button>
                )}
              </div>
              <div className="spread">
                <span id="batch-portions">Porções</span>
                <span className="shopping-stepper" role="group" aria-labelledby="batch-portions">
                  <button type="button" className="btn btn-glass btn-icon" aria-label="Menos uma porção" disabled={portions <= 1} onClick={() => setPortionCount(portions - 1)}>
                    −
                  </button>
                  <output className="shopping-stepper-value num" aria-live="polite">{portions}</output>
                  <button type="button" className="btn btn-glass btn-icon" aria-label="Mais uma porção" disabled={portions >= MAX_PORTIONS} onClick={() => setPortionCount(portions + 1)}>
                    +
                  </button>
                </span>
              </div>
              <label className="field">
                <span className="field-label">Gramas por porção</span>
                <div className="input-suffix">
                  <input
                    className="input num"
                    inputMode="decimal"
                    value={gramsText}
                    placeholder={recipe.portionGrams ? String(Math.round(recipe.portionGrams)) : 'ex.: 350'}
                    onChange={(e) => setGramsText(e.target.value)}
                  />
                  <span>g</span>
                </div>
              </label>
            </section>

            <section className="stack" aria-label="Distribuir as porções">
              <p className="headline" role="status" aria-live="polite">
                {left > 0 ? `${left} ${left === 1 ? 'porção sobrando' : 'porções sobrando'}` : 'Todas as porções distribuídas'}
              </p>
              <ul className="batch-days">
                {days.map((d) => (
                  <li key={d} className="batch-day">
                    <span className="batch-day-label">{pillLabel(d, today, true)}</span>
                    <span className="batch-chips" role="group" aria-label={pillLabel(d, today, true)}>
                      {MEAL_ORDER.map((type) => {
                        const on = slots.some((s) => same(s, { date: d, type }));
                        return (
                          <button
                            key={type}
                            type="button"
                            className="batch-chip"
                            aria-pressed={on}
                            disabled={!on && left <= 0}
                            onClick={() => toggle({ date: d, type })}
                          >
                            {MEAL_SHORT[type]}
                          </button>
                        );
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            <button type="button" className="btn btn-primary btn-block" disabled={busy || slots.length === 0} onClick={() => void save()}>
              {busy ? 'Salvando…' : `Planejar ${slots.length} ${slots.length === 1 ? 'porção' : 'porções'}`}
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}
