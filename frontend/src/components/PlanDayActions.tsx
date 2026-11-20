'use client';

import { useState } from 'react';
import { errorMessage } from '@/lib/api';
import { addDays, dayTitle, pillLabel, weekStart } from '@/lib/date';
import type { PlanSkipped } from '@/lib/plan';
import type { WeekStart } from '@/lib/types';
import type { usePlanActions } from '@/lib/usePlan';
import { Sheet } from './Sheet';
import type { useToast } from './Toast';

/** O que uma cópia fez, em frases curtas e sem cobrança. */
export function copySummary(created: number, skipped: PlanSkipped[]): string {
  const kept = skipped.filter((s) => s.reason === 'ja_planejado').length;
  const out = skipped.filter((s) => s.reason === 'fora_do_periodo').length;
  const parts = [created === 0 ? 'Nada novo para copiar' : `${created} ${created === 1 ? 'refeição copiada' : 'refeições copiadas'}`];
  if (kept) parts.push(`${kept} já ${kept === 1 ? 'tinha' : 'tinham'} plano e ${kept === 1 ? 'foi mantida' : 'foram mantidas'}`);
  if (out) parts.push(`${out} ficou${out === 1 ? '' : 'ram'} fora do período`);
  return parts.join(' · ');
}

/** Ações do dia: copiar para outras datas, copiar a semana passada e limpar (com "Desfazer"). */
export function PlanDayActions({
  date,
  today,
  weekStartsOn,
  onClose,
  actions,
  toast,
}: {
  date: string;
  today: string;
  weekStartsOn: WeekStart;
  onClose: () => void;
  actions: ReturnType<typeof usePlanActions>;
  toast: ReturnType<typeof useToast>;
}) {
  const [step, setStep] = useState<'menu' | 'copy'>('menu');
  const [source, setSource] = useState<'plan' | 'logged'>(date < today ? 'logged' : 'plan');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const thisWeek = weekStart(date, weekStartsOn);
  // A semana de destino precisa ter ao menos um dia de hoje em diante
  const canCopyWeek = addDays(thisWeek, 6) >= today;
  const targets = Array.from({ length: 14 }, (_, i) => addDays(today, i)).filter((d) => d !== date);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
      onClose();
    } catch (err) {
      toast.show({ message: errorMessage(err), tone: 'error' });
      setBusy(false);
    }
  }

  return (
    <Sheet open title="Ações do dia" onClose={onClose}>
      <div className="stack-lg">
        <div className="stack" style={{ gap: 2 }}>
          <h2 className="title">Ações do dia</h2>
          <p className="caption">{dayTitle(date)}</p>
        </div>

        {step === 'menu' ? (
          <div className="stack">
            <button type="button" className="btn btn-block" onClick={() => setStep('copy')}>
              Copiar este dia para…
            </button>
            <button
              type="button"
              className="btn btn-block"
              disabled={busy || !canCopyWeek}
              onClick={() =>
                void run(async () => {
                  const r = await actions.copyWeek(addDays(thisWeek, -7), thisWeek);
                  toast.show({ message: copySummary(r.created, r.skipped), durationMs: 6000 });
                })
              }
            >
              Copiar a semana passada
            </button>
            <button
              type="button"
              className="btn btn-block"
              disabled={busy}
              onClick={() => void run(() => actions.clearDay(date))}
            >
              Limpar dia
            </button>
          </div>
        ) : (
          <div className="stack">
            {date < today ? (
              <p className="caption">Copia o que você registrou nesse dia.</p>
            ) : (
              <div className="segmented" role="group" aria-label="O que copiar">
                <button type="button" aria-pressed={source === 'plan'} onClick={() => setSource('plan')}>
                  Do plano
                </button>
                <button type="button" aria-pressed={source === 'logged'} onClick={() => setSource('logged')}>
                  Do que comi
                </button>
              </div>
            )}
            <fieldset className="plan-dates">
              <legend className="caption">Copiar para</legend>
              {targets.map((d) => (
                <label key={d} className="plan-date-chip">
                  <input
                    type="checkbox"
                    checked={picked.includes(d)}
                    onChange={(e) => setPicked((p) => (e.target.checked ? [...p, d] : p.filter((x) => x !== d)))}
                  />
                  <span>{pillLabel(d, today, true)}</span>
                </label>
              ))}
            </fieldset>
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={busy || picked.length === 0}
              onClick={() =>
                void run(async () => {
                  const r = await actions.copy(date, picked, source);
                  toast.show({ message: copySummary(r.created, r.skipped), durationMs: 6000 });
                })
              }
            >
              Copiar
            </button>
            <button type="button" className="btn btn-ghost btn-block" onClick={() => setStep('menu')}>
              Voltar
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
