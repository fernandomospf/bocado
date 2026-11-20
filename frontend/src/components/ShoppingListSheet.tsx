'use client';

import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import type { ShoppingList } from '@/lib/shopping';
import type { RecipeSummary } from '@/lib/types';
import { Sheet } from './Sheet';
import { ShoppingResult } from './ShoppingResult';
import { useToast } from './Toast';

const MAX_TIMES = 10;

/**
 * Lista de compras das receitas. Passo 1: escolher receitas e quantas vezes vai preparar cada uma (1 a 10).
 * Passo 2: a lista somada (sem IA), com "já tenho em casa" (só neste aparelho), copiar, compartilhar e CSV.
 */
export function ShoppingListSheet({ recipes, onClose }: { recipes: RecipeSummary[]; onClose: () => void }) {
  const toast = useToast();
  const [times, setTimes] = useState<Record<string, number>>({});
  const [list, setList] = useState<ShoppingList | null>(null);
  const [busy, setBusy] = useState(false);
  const picked = Object.entries(times).filter(([, t]) => t > 0);

  async function generate() {
    setBusy(true);
    try {
      setList(await api<ShoppingList>('/recipes/shopping-list', { method: 'POST', json: { items: picked.map(([recipeId, t]) => ({ recipeId, times: t })) } }));
    } catch (err) {
      toast.show({ message: errorMessage(err), tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open title="Lista de compras" onClose={onClose}>
      {!list ? (
        <div className="stack-lg">
          <div>
            <h2 className="title">Lista de compras</h2>
            <p className="caption">Escolha as receitas e quantas vezes vai preparar cada uma.</p>
          </div>
          <ul className="list shopping-pick">
            {recipes.map((r) => {
              const t = times[r.id] ?? 0;
              return (
                <li key={r.id} className="list-row">
                  <span className="list-row-main">
                    <span className="list-row-title">{r.name}</span>
                  </span>
                  <span className="shopping-stepper" role="group" aria-label={`Vezes: ${r.name}`}>
                    <button type="button" className="btn btn-glass btn-icon" aria-label={`Menos uma vez: ${r.name}`} disabled={t <= 0} onClick={() => setTimes((p) => ({ ...p, [r.id]: Math.max(0, t - 1) }))}>
                      −
                    </button>
                    <output className="shopping-stepper-value num" aria-live="polite">{t}×</output>
                    <button type="button" className="btn btn-glass btn-icon" aria-label={`Mais uma vez: ${r.name}`} disabled={t >= MAX_TIMES} onClick={() => setTimes((p) => ({ ...p, [r.id]: t + 1 }))}>
                      +
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
          <button type="button" className="btn btn-primary btn-block" disabled={busy || picked.length === 0} onClick={generate}>
            {busy ? <span className="spinner" aria-label="Montando" /> : `Montar a lista${picked.length ? ` (${picked.length})` : ''}`}
          </button>
        </div>
      ) : (
        <ShoppingResult groups={list.groups} caption={list.recipes.map((r) => `${r.name} ${r.times}×`).join(' · ')} onBack={() => setList(null)} backLabel="Mudar receitas" />
      )}
    </Sheet>
  );
}
