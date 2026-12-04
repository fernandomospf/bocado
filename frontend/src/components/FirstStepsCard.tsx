'use client';

import Link from 'next/link';
import { addDays, todayISO } from '@/lib/date';
import { FIRST_STEP_ITEMS, FIRST_STEPS_HIDDEN_KEY, type FirstStepId, type FirstStepsData } from '@/lib/first-steps';
import { HOME_CARDS_EVENT } from '@/lib/home-cards';
import { CheckIcon } from './Icons';
import { useQuickSheets } from './QuickSheets';

/**
 * "Primeiros passos": uma lista curta de recursos para descobrir, marcados sozinhos quando a pessoa os usa. Sem pressa,
 * sem percentuais e sem cobrança. "Ocultar" a qualquer momento; some sozinho quando todos estiverem feitos.
 */
export function FirstStepsCard({ data }: { data: FirstStepsData }) {
  const { openWater, openWorkout } = useQuickSheets();

  function hide() {
    try {
      window.localStorage.setItem(FIRST_STEPS_HIDDEN_KEY, '1');
    } catch {
      // Sem armazenamento: o card só some nesta sessão (volta no próximo acesso)
    }
    window.dispatchEvent(new Event(HOME_CARDS_EVENT));
  }

  const go = (id: FirstStepId, label: string, action: string) => {
    const cls = 'btn btn-glass btn-sm first-step-go';
    const aria = `${action}: ${label}`;
    switch (id) {
      case 'water':
        return (
          <button type="button" className={cls} aria-label={aria} onClick={() => openWater()}>
            {action}
          </button>
        );
      case 'workout':
        return (
          <button type="button" className={cls} aria-label={aria} onClick={() => openWorkout()}>
            {action}
          </button>
        );
      default: {
        const href = { aiMeal: '/add?mode=text', goalWeight: '/profile/peso', favorite: '/add', plan: `/plan?day=${addDays(todayISO(), 1)}` }[id];
        return (
          <Link href={href ?? '/add'} className={cls} aria-label={aria}>
            {action}
          </Link>
        );
      }
    }
  };

  return (
    <section className="card glass stack first-steps" aria-label="Primeiros passos">
      <div>
        <h2 className="headline">Primeiros passos</h2>
        <p className="caption">Coisas que o Bocado faz por você. Quando quiser.</p>
      </div>
      <ul className="first-steps-list">
        {FIRST_STEP_ITEMS.map((i) => {
          const done = data.done[i.id];
          return (
            <li key={i.id} className="first-step" data-done={done || undefined}>
              <span className="first-step-mark" aria-hidden>
                {done && <CheckIcon width={14} height={14} />}
              </span>
              <span className="first-step-label">
                {i.label}
                {done && <span className="sr-only"> (feito)</span>}
              </span>
              {!done && go(i.id, i.label, i.action)}
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn btn-plain btn-sm" style={{ alignSelf: 'flex-start', paddingLeft: 0 }} onClick={hide}>
        Ocultar
      </button>
    </section>
  );
}
