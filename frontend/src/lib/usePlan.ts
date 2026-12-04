'use client';

import { useCallback } from 'react';
import { useSWRConfig } from 'swr';
import { useToast } from '@/components/Toast';
import { api, errorMessage } from './api';
import { tap } from './haptics';
import { MEAL_LABEL } from './labels';
import type { PlanEntry, PlanItem, PlanMealType, PlanSkipped, PlanSnapshot } from './plan';
import type { Meal } from './types';
import { useRevalidateDay } from './useRevalidateDay';

interface LogResult {
  entry: PlanEntry;
  meal: Meal;
  addedItemIds: string[];
  merged: boolean;
}

/** Tudo o que depende do plano (a tela /plan, a Home e a lista de compras) é revalidado junto. */
export function usePlanActions() {
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const revalidateDay = useRevalidateDay();

  const refresh = useCallback(
    async (...dates: string[]) => {
      await Promise.all([
        mutate((key) => typeof key === 'string' && (key.startsWith('/plan') || key.startsWith('/home') || key === '/first-steps')),
        ...dates.map((d) => revalidateDay(d)),
      ]);
    },
    [mutate, revalidateDay],
  );

  const fail = useCallback((err: unknown) => toast.show({ message: errorMessage(err), tone: 'error' }), [toast]);

  const restore = useCallback(
    async (snapshots: PlanSnapshot[], date: string) => {
      try {
        await api('/plan/restore', { method: 'POST', json: { snapshots } });
        tap();
        await refresh(date);
        toast.show({ message: 'Desfeito', durationMs: 2000 });
      } catch (err) {
        fail(err);
      }
    },
    [fail, refresh, toast],
  );

  const add = useCallback(
    async (date: string, type: PlanMealType, items: PlanItem[], note?: string) => {
      const entry = await api<PlanEntry>('/plan', { method: 'POST', json: { date, type, items, ...(note ? { note } : {}) } });
      tap();
      await refresh(date);
      toast.show({
        message: `Planejado em ${MEAL_LABEL[type]}`,
        action: {
          label: 'Desfazer',
          onClick: () =>
            void api(`/plan/${entry.id}`, { method: 'DELETE' })
              .then(() => refresh(date))
              .catch(fail),
        },
      });
      return entry;
    },
    [fail, refresh, toast],
  );

  const remove = useCallback(
    async (entry: PlanEntry) => {
      try {
        const snap = await api<PlanSnapshot>(`/plan/${entry.id}`, { method: 'DELETE' });
        tap();
        await refresh(entry.date);
        toast.show({ message: 'Removido do plano', action: { label: 'Desfazer', onClick: () => void restore([snap], entry.date) } });
      } catch (err) {
        fail(err);
      }
    },
    [fail, refresh, restore, toast],
  );

  const clearDay = useCallback(
    async (date: string) => {
      try {
        const { snapshots } = await api<{ snapshots: PlanSnapshot[] }>(`/plan/day/${date}`, { method: 'DELETE' });
        tap();
        await refresh(date);
        if (snapshots.length === 0) return toast.show({ message: 'Este dia já estava vazio', durationMs: 2500 });
        toast.show({ message: 'Dia limpo', action: { label: 'Desfazer', onClick: () => void restore(snapshots, date) } });
      } catch (err) {
        fail(err);
      }
    },
    [fail, refresh, restore, toast],
  );

  /** Desfazer o "Comi": apaga só os itens que o registro criou e volta o item do plano para "planejado". */
  const undoLog = useCallback(
    async (r: LogResult) => {
      try {
        for (const id of r.addedItemIds) await api(`/meals/${r.meal.id}/items/${id}`, { method: 'DELETE' });
        await api(`/plan/${r.entry.id}`, { method: 'PATCH', json: { status: 'PLANNED' } });
        tap();
        await refresh(r.meal.date, r.entry.date);
        toast.show({ message: 'Desfeito', durationMs: 2000 });
      } catch (err) {
        fail(err);
        void refresh(r.meal.date, r.entry.date);
      }
    },
    [fail, refresh, toast],
  );

  /** "Comi": registra exatamente o planejado (ou com a porção ajustada). */
  const log = useCallback(
    async (entry: PlanEntry, opts: { grams?: number[]; date?: string } = {}) => {
      try {
        const r = await api<LogResult>(`/plan/${entry.id}/log`, { method: 'POST', json: opts });
        tap();
        await refresh(r.meal.date, entry.date);
        toast.show({ message: `Registrado em ${MEAL_LABEL[entry.type]}`, action: { label: 'Desfazer', onClick: () => void undoLog(r) } });
        return r;
      } catch (err) {
        fail(err);
        return null;
      }
    },
    [fail, refresh, toast, undoLog],
  );

  const skip = useCallback(
    async (entry: PlanEntry) => {
      try {
        await api(`/plan/${entry.id}/skip`, { method: 'POST' });
        tap();
        await refresh(entry.date);
        toast.show({
          message: 'Tudo bem. Marcado como não comi.',
          action: {
            label: 'Desfazer',
            onClick: () =>
              void api(`/plan/${entry.id}`, { method: 'PATCH', json: { status: 'PLANNED' } })
                .then(() => refresh(entry.date))
                .catch(fail),
          },
        });
      } catch (err) {
        fail(err);
      }
    },
    [fail, refresh, toast],
  );

  const copy = useCallback(
    async (fromDate: string, toDates: string[], source: 'plan' | 'logged') => {
      const r = await api<{ created: number; skipped: PlanSkipped[] }>('/plan/copy', { method: 'POST', json: { fromDate, toDates, source } });
      tap();
      await refresh(...toDates);
      return r;
    },
    [refresh],
  );

  const copyWeek = useCallback(
    async (fromWeekStart: string, toWeekStart: string) => {
      const r = await api<{ created: number; skipped: PlanSkipped[] }>('/plan/copy-week', { method: 'POST', json: { fromWeekStart, toWeekStart } });
      tap();
      await refresh();
      return r;
    },
    [refresh],
  );

  return { add, remove, clearDay, log, skip, copy, copyWeek, refresh, restore };
}
