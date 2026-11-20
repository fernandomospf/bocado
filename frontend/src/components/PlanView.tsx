'use client';

import { useState } from 'react';
import { useToast } from '@/components/Toast';
import { errorMessage } from '@/lib/api';
import { useSearchParams } from 'next/navigation';
import { addDays, fromISO, isValidISO, pillLabel, todayISO, weekStart } from '@/lib/date';
import { useDisplayPrefs } from '@/lib/display-prefs';
import { fmtInt } from '@/lib/format';
import { usePlanRange, useProfile, useWeekStartsOn } from '@/lib/hooks';
import { MEAL_LABEL, MEAL_ORDER } from '@/lib/labels';
import { PLAN_WEEKS, type PlanDay, type PlanEntry, type PlanMealType, canPlanOn, planSummary, proteinHint } from '@/lib/plan';
import { usePlanActions } from '@/lib/usePlan';
import { ChevronRight, PlusIcon, TrashIcon } from './Icons';
import { PlanAddSheet } from './PlanAddSheet';
import { PlanDayActions } from './PlanDayActions';
import { PlanExtras } from './PlanExtras';

/** Até 3 semanas à frente (a API aceita até 30 dias e a consulta cobre 31). */
const MAX_OFFSET = PLAN_WEEKS - 2;

const weekdayWord = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', { weekday: 'long' }).format(fromISO(iso)).replace('-feira', '');
const dayNum = (iso: string) => fromISO(iso).getDate();

/**
 * Planejar refeições. Celular: faixa com 7 dias e os 4 cards do dia escolhido. Desktop: grade semanal (dias × refeições)
 * com os totais no rodapé de cada coluna. O planejado nunca entra nos totais do Hoje: só vira registro no "Comi".
 */
export function PlanView() {
  const today = todayISO();
  const weekStartsOn = useWeekStartsOn();
  const { hideCalories: hide } = useDisplayPrefs();
  const targets = useProfile().data?.targets ?? null;
  const actions = usePlanActions();
  const toast = useToast();

  const base = weekStart(today, weekStartsOn);
  const { data, error } = usePlanRange(base, addDays(base, 30));
  const byDate = new Map<string, PlanDay>((data?.days ?? []).map((d) => [d.date, d]));

  const [offset, setOffset] = useState(0);
  // /plan?day=AAAA-MM-DD abre direto no dia (ex.: "Planejar amanhã")
  const param = useSearchParams().get('day');
  const [selected, setSelected] = useState(isValidISO(param) && param >= today && param <= addDays(today, 6) ? param : today);
  const [adding, setAdding] = useState<{ date: string; type: PlanMealType } | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);

  const stripFrom = addDays(today, offset * 7);
  const strip = Array.from({ length: 7 }, (_, i) => addDays(stripFrom, i));
  const gridFrom = addDays(base, offset * 7);
  const grid = Array.from({ length: 7 }, (_, i) => addDays(gridFrom, i));
  const current = strip.includes(selected) ? selected : strip[0];

  const go = (next: number) => {
    const o = Math.min(MAX_OFFSET, Math.max(0, next));
    setOffset(o);
    setSelected(addDays(today, o * 7));
  };

  async function save(items: Parameters<typeof actions.add>[2]) {
    if (!adding) return;
    await actions.add(adding.date, adding.type, items);
  }

  const dayProps = { today, hide, targets, byDate, onAdd: (date: string, type: PlanMealType) => setAdding({ date, type }), actions, menu: setMenuFor };

  return (
    <main className="screen plan-screen">
      <header className="header">
        <div>
          <p className="caption">Planejar</p>
          <h1 className="large-title">Suas refeições</h1>
        </div>
      </header>
      <p className="body-2">Planeje com calma. O que está no plano só entra nos totais quando você registra.</p>

      {error && (
        <p className="alert" role="alert">
          {errorMessage(error)}
        </p>
      )}

      <PlanExtras today={today} weekStartsOn={weekStartsOn} />

      <nav className="plan-weeknav" aria-label="Semanas">
        <button type="button" className="btn btn-ghost" onClick={() => go(offset - 1)} disabled={offset === 0} aria-label="Semana anterior">
          <ChevronRight width={16} height={16} style={{ transform: 'rotate(180deg)' }} aria-hidden />
        </button>
        <span className="caption" aria-live="polite">
          {offset === 0 ? 'Esta semana' : offset === 1 ? 'Próxima semana' : 'Daqui a 2 semanas'}
        </span>
        <button type="button" className="btn btn-ghost" onClick={() => go(offset + 1)} disabled={offset >= MAX_OFFSET} aria-label="Próxima semana">
          <ChevronRight width={16} height={16} aria-hidden />
        </button>
      </nav>

      {/* Celular e tablet: faixa de dias + o dia escolhido */}
      <div className="plan-day-view">
        <div className="plan-strip" role="group" aria-label="Dias">
          {strip.map((d) => {
            const day = byDate.get(d);
            return (
              <button key={d} type="button" className="plan-pill" aria-pressed={d === current} onClick={() => setSelected(d)}>
                <span>{pillLabel(d, today)}</span>
                {day && day.entries.length > 0 && <span className="plan-dot" aria-label="com plano" />}
              </button>
            );
          })}
        </div>
        <DayColumn date={current} {...dayProps} />
      </div>

      {/* Desktop: grade semanal */}
      <div className="plan-week" role="group" aria-label="Semana">
        {grid.map((d) => (
          <DayColumn key={d} date={d} compact {...dayProps} />
        ))}
      </div>

      {adding && <PlanAddSheet date={adding.date} type={adding.type} onClose={() => setAdding(null)} onSave={save} />}
      {menuFor && <PlanDayActions date={menuFor} today={today} weekStartsOn={weekStartsOn} onClose={() => setMenuFor(null)} actions={actions} toast={toast} />}
    </main>
  );
}

interface DayProps {
  date: string;
  today: string;
  hide: boolean;
  targets: { kcal: number; protein: number; carbs: number; fat: number } | null;
  byDate: Map<string, PlanDay>;
  onAdd: (date: string, type: PlanMealType) => void;
  actions: ReturnType<typeof usePlanActions>;
  menu: (date: string) => void;
  compact?: boolean;
}

function DayColumn({ date, today, hide, targets, byDate, onAdd, actions, menu, compact }: DayProps) {
  const day = byDate.get(date);
  const past = date < today;
  const planned = day?.totals ?? { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  const hint = proteinHint(planned, targets, weekdayWord(date));

  return (
    <section className={`plan-col${compact ? ' plan-col-compact' : ''}`} aria-label={`${pillLabel(date, today)}, ${dayNum(date)}`} data-past={past || undefined}>
      <div className="plan-col-head">
        <h2 className="headline">{compact ? `${pillLabel(date, today)}` : weekdayLabel(date, today)}</h2>
        <button type="button" className="btn btn-ghost plan-more" aria-label={`Ações de ${weekdayWord(date)}`} onClick={() => menu(date)}>
          …
        </button>
      </div>

      {MEAL_ORDER.map((type) => (
        <MealSlot key={type} date={date} type={type} entries={(day?.entries ?? []).filter((e) => e.type === type)} today={today} hide={hide} onAdd={onAdd} actions={actions} />
      ))}

      <div className="plan-col-foot">
        <p className="caption num">{planSummary(planned, targets, hide)}</p>
        {hint && <p className="caption plan-hint">{hint}</p>}
      </div>
    </section>
  );
}

const weekdayLabel = (iso: string, today: string) => {
  const w = weekdayWord(iso);
  const name = w.charAt(0).toUpperCase() + w.slice(1);
  return iso === today ? `Hoje · ${name}` : `${name}, ${dayNum(iso)}`;
};

function MealSlot({
  date,
  type,
  entries,
  today,
  hide,
  onAdd,
  actions,
}: {
  date: string;
  type: PlanMealType;
  entries: PlanEntry[];
  today: string;
  hide: boolean;
  onAdd: (date: string, type: PlanMealType) => void;
  actions: ReturnType<typeof usePlanActions>;
}) {
  const [busy, setBusy] = useState(false);
  const canAdd = canPlanOn(date, today);
  const kcal = entries.filter((e) => e.status !== 'SKIPPED').reduce((s, e) => s + e.totals.kcal, 0);
  const protein = entries.filter((e) => e.status !== 'SKIPPED').reduce((s, e) => s + e.totals.protein, 0);

  return (
    <article className="card glass plan-meal" aria-label={MEAL_LABEL[type]}>
      <div className="meal-head">
        <h3 className="headline">{MEAL_LABEL[type]}</h3>
        {entries.length > 0 && <span className="list-row-end num">{hide ? `${fmtInt(protein)} g de proteína` : `${fmtInt(kcal)} kcal`}</span>}
      </div>

      {entries.length === 0 && !canAdd && <p className="caption">Nada planejado</p>}

      {entries.map((e) => (
        <div key={e.id} className="plan-entry" data-status={e.status}>
          <div className="plan-entry-main">
            <span className="list-row-title">{e.items.slice(0, 2).map((i) => i.name).join(' + ')}{e.items.length > 2 ? ` +${e.items.length - 2}` : ''}</span>
            <span className="list-row-sub num">
              {e.items.reduce((s, i) => s + i.grams, 0) > 0 && `${fmtInt(e.items.reduce((s, i) => s + i.grams, 0))} g · `}
              {hide ? `${fmtInt(e.totals.protein)} g de proteína` : `${fmtInt(e.totals.kcal)} kcal`}
            </span>
          </div>
          {e.status === 'LOGGED' && <span className="badge badge-origin-recipe">Registrado</span>}
          {e.status === 'SKIPPED' && <span className="badge badge-estimate">Não comi</span>}
          {e.status === 'PLANNED' && date <= today && (
            <button
              type="button"
              className="btn btn-primary plan-comi"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await actions.log(e);
                setBusy(false);
              }}
            >
              Comi
            </button>
          )}
          {e.status !== 'LOGGED' && (
            <button type="button" className="btn-icon" aria-label={`Remover ${e.items[0]?.name ?? 'item'} do plano`} onClick={() => void actions.remove(e)}>
              <TrashIcon width={18} height={18} />
            </button>
          )}
        </div>
      ))}

      {canAdd && (
        <button type="button" className="empty-add" onClick={() => onAdd(date, type)}>
          <PlusIcon width={18} height={18} />
          {entries.length > 0 ? 'Adicionar mais' : 'Planejar'}
        </button>
      )}
    </article>
  );
}
