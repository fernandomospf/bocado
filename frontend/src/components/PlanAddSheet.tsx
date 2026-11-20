'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { errorMessage } from '@/lib/api';
import { dayTitle } from '@/lib/date';
import { useDisplayPrefs } from '@/lib/display-prefs';
import { fmtInt, parseNum } from '@/lib/format';
import { useFavorites, useRecentMeals } from '@/lib/hooks';
import { MEAL_LABEL } from '@/lib/labels';
import { type PlanItem, type PlanMealType, scaleItem, sumItems } from '@/lib/plan';
import { matchesName, recipeSubtitle } from '@/lib/recipe';
import type { RecipeSummary } from '@/lib/types';
import { FoodSearch } from './FoodSearch';
import { TrashIcon } from './Icons';
import { type DraftItem, toPayload } from './ItemsEditor';
import { Sheet } from './Sheet';

type Tab = 'fav' | 'recipes' | 'recent' | 'search';
const TABS: { id: Tab; label: string }[] = [
  { id: 'fav', label: 'Favoritas' },
  { id: 'recipes', label: 'Receitas' },
  { id: 'recent', label: 'Recentes' },
  { id: 'search', label: 'Buscar' },
];

interface Line {
  key: string;
  /** Item como entrou (a porção ajustada escala a partir dele). */
  base: PlanItem;
  item: PlanItem;
  gramsText: string;
}

let seq = 0;
const line = (item: PlanItem): Line => ({ key: `l${++seq}`, base: item, item, gramsText: String(Math.round(item.grams * 10) / 10).replace('.', ',') });

const fromDraft = (d: DraftItem): PlanItem => ({ ...toPayload(d), ...(d.foodId ? { foodId: d.foodId } : {}), ...(d.recipeId ? { recipeId: d.recipeId } : {}) });
const fromQuick = (i: PlanItem) => ({ name: i.name, grams: i.grams, kcal: i.kcal, protein: i.protein, carbs: i.carbs, fat: i.fat });

/**
 * Adicionar ao plano de uma refeição: Favoritas, Receitas, Recentes e Buscar (os mesmos componentes e fontes do registro),
 * com o ajuste de porção antes de confirmar. Nada é registrado aqui: o plano não entra nos totais do dia.
 */
export function PlanAddSheet({
  date,
  type,
  onClose,
  onSave,
}: {
  date: string;
  type: PlanMealType;
  onClose: () => void;
  onSave: (items: PlanItem[]) => Promise<unknown>;
}) {
  const { hideCalories: hide } = useDisplayPrefs();
  const [tab, setTab] = useState<Tab>('fav');
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addItems = (items: PlanItem[]) => setLines((l) => [...l, ...items.slice(0, 30 - l.length).map(line)]);
  const setGrams = (key: string, text: string) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, gramsText: text, item: scaleItem(l.base, parseNum(text)) } : l)));
  const totals = sumItems(lines.map((l) => l.item));

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await onSave(lines.map((l) => l.item).filter((i) => i.grams > 0 || i.kcal > 0));
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Sheet open title={`Planejar ${MEAL_LABEL[type]}`} onClose={onClose}>
      <div className="stack-lg">
        <div className="stack" style={{ gap: 2 }}>
          <h2 className="title">Planejar {MEAL_LABEL[type]}</h2>
          <p className="caption">{dayTitle(date)} · não entra nos totais até você registrar</p>
        </div>

        <div className="segmented" role="group" aria-label="De onde vem">
          {TABS.map((t) => (
            <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'fav' && <FavoritesTab hide={hide} onPick={addItems} />}
        {tab === 'recipes' && <RecipesTab hide={hide} onPick={addItems} />}
        {tab === 'recent' && <RecentTab type={type} hide={hide} onPick={addItems} />}
        {tab === 'search' && <FoodSearch onAdd={(d) => addItems([fromDraft(d)])} />}

        <section className="stack" aria-label="No plano desta refeição">
          <h3 className="headline">Nesta refeição</h3>
          {lines.length === 0 ? (
            <p className="caption">Escolha acima o que entra no plano.</p>
          ) : (
            <ul className="list">
              {lines.map((l) => (
                <li key={l.key} className="list-row plan-line">
                  <span className="list-row-main">
                    <span className="list-row-title">{l.item.name}</span>
                    <span className="list-row-sub num">{hide ? `${fmtInt(l.item.protein)} g de proteína` : `${fmtInt(l.item.kcal)} kcal`}</span>
                  </span>
                  <label className="plan-grams">
                    <span className="sr-only">Gramas de {l.item.name}</span>
                    <input className="input num" inputMode="decimal" value={l.gramsText} onChange={(e) => setGrams(l.key, e.target.value)} />
                    <span aria-hidden>g</span>
                  </label>
                  <button type="button" className="btn-icon" aria-label={`Remover ${l.item.name}`} onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))}>
                    <TrashIcon width={18} height={18} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {lines.length > 0 && (
            <p className="caption num">
              {hide ? '' : `${fmtInt(totals.kcal)} kcal · `}P {fmtInt(totals.protein)} g · C {fmtInt(totals.carbs)} g · G {fmtInt(totals.fat)} g
            </p>
          )}
        </section>

        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <button type="button" className="btn btn-primary btn-block" disabled={lines.length === 0 || busy} onClick={() => void save()}>
          {busy ? 'Salvando…' : 'Planejar'}
        </button>
      </div>
    </Sheet>
  );
}

function Empty({ children }: { children: string }) {
  return <p className="caption">{children}</p>;
}

function FavoritesTab({ hide, onPick }: { hide: boolean; onPick: (items: PlanItem[]) => void }) {
  const { data } = useFavorites();
  if (!data) return <div className="skeleton" style={{ height: 52 }} />;
  if (data.length === 0) return <Empty>Você ainda não tem refeições favoritas.</Empty>;
  return (
    <ul className="list">
      {data.map((f) => (
        <li key={f.id}>
          <button type="button" className="list-row" onClick={() => onPick(f.items.map(fromQuick))}>
            <span className="list-row-main">
              <span className="list-row-title">{f.name}</span>
              <span className="list-row-sub num">{f.items.length} {f.items.length === 1 ? 'item' : 'itens'}</span>
            </span>
            <span className="list-row-end num">{hide ? `${fmtInt(f.totals.protein)} g` : `${fmtInt(f.totals.kcal)} kcal`}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function RecentTab({ type, hide, onPick }: { type: PlanMealType; hide: boolean; onPick: (items: PlanItem[]) => void }) {
  const { data } = useRecentMeals(type);
  if (!data) return <div className="skeleton" style={{ height: 52 }} />;
  if (data.length === 0) return <Empty>Quando você registrar refeições, as recentes aparecem aqui.</Empty>;
  return (
    <ul className="list">
      {data.map((m) => (
        <li key={m.mealId}>
          <button type="button" className="list-row" onClick={() => onPick(m.items.map(fromQuick))}>
            <span className="list-row-main">
              <span className="list-row-title">{m.items.slice(0, 2).map((i) => i.name).join(' + ')}{m.items.length > 2 ? ` +${m.items.length - 2}` : ''}</span>
              <span className="list-row-sub">{MEAL_LABEL[m.type]}</span>
            </span>
            <span className="list-row-end num">{hide ? `${fmtInt(m.totals.protein)} g` : `${fmtInt(m.totals.kcal)} kcal`}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function RecipesTab({ hide, onPick }: { hide: boolean; onPick: (items: PlanItem[]) => void }) {
  const { data } = useSWR<RecipeSummary[]>('/recipes');
  const [q, setQ] = useState('');
  if (!data) return <div className="skeleton" style={{ height: 52 }} />;
  if (data.length === 0) return <Empty>Você ainda não tem receitas.</Empty>;
  const list = data.filter((r) => matchesName(r.name, q));
  const pick = (r: RecipeSummary) => {
    const grams = r.portionGrams ?? 100;
    const f = grams / 100;
    onPick([
      {
        name: r.name,
        grams,
        kcal: Math.round(r.per100.kcal * f * 10) / 10,
        protein: Math.round(r.per100.protein * f * 10) / 10,
        carbs: Math.round(r.per100.carbs * f * 10) / 10,
        fat: Math.round(r.per100.fat * f * 10) / 10,
        recipeId: r.id,
      },
    ]);
  };
  return (
    <div className="stack">
      <input className="input" type="search" placeholder="Filtrar receitas" aria-label="Filtrar receitas" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="list">
        {list.map((r) => (
          <li key={r.id}>
            <button type="button" className="list-row" onClick={() => pick(r)}>
              <span className="list-row-main">
                <span className="list-row-title">{r.name}</span>
                <span className="list-row-sub">{recipeSubtitle(r, hide)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
