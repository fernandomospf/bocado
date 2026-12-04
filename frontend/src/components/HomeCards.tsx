'use client';

import { useCallback, useEffect, useState } from 'react';
import useSWR from 'swr';
import { useProfile, useSharedOffers } from '@/lib/hooks';
import { avisosLabel, HOME_CARDS_EVENT, type HomeCardId, pickCards } from '@/lib/home-cards';
import { LOW_INTAKE_SEEN_KEY, lowIntakeVisible } from '@/lib/glp1';
import { RETURN_DISMISS_KEY, returnCardVisible, type LastLog } from '@/lib/returnCard';
import { weeklyDismissKey } from '@/lib/reports';
import type { WeeklyListItem } from '@/lib/types';
import { FIRST_STEPS_HIDDEN_KEY, type FirstStepsData, firstStepsVisible } from '@/lib/first-steps';
import { FirstStepsCard } from './FirstStepsCard';
import { LowIntakeNote } from './Glp1';
import { ChevronRight } from './Icons';
import { OfferCards } from './OfferCards';
import { ReportShareNotice } from './ReportShare';
import { ReturnCard } from './ReturnCard';
import { Sheet } from './Sheet';
import { WeeklyCard } from './WeeklyCard';

interface Notices {
  opened: unknown[];
  blocked: unknown[];
}

/** Lê o que cada card guarda no navegador (dispensas) e refaz a conta quando algum é dispensado. */
function useLocalDismissals(weekStart: string | null) {
  const [state, setState] = useState<{ ready: boolean; returnFor: string | null; weekly: boolean; lowIntakeShown: string | null; stepsHidden: boolean }>({
    ready: false,
    returnFor: null,
    weekly: false,
    lowIntakeShown: null,
    stepsHidden: false,
  });
  const read = useCallback(() => {
    try {
      setState({
        ready: true,
        returnFor: window.localStorage.getItem(RETURN_DISMISS_KEY),
        weekly: weekStart ? window.localStorage.getItem(weeklyDismissKey(weekStart)) === '1' : false,
        lowIntakeShown: window.localStorage.getItem(LOW_INTAKE_SEEN_KEY),
        stepsHidden: window.localStorage.getItem(FIRST_STEPS_HIDDEN_KEY) === '1',
      });
    } catch {
      setState({ ready: true, returnFor: null, weekly: false, lowIntakeShown: null, stepsHidden: false });
    }
  }, [weekStart]);
  useEffect(() => {
    read();
    window.addEventListener(HOME_CARDS_EVENT, read);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener(HOME_CARDS_EVENT, read);
      window.removeEventListener('storage', read);
    };
  }, [read]);
  return state;
}

/**
 * Os cards da Home com UMA regra de prioridade (lib/home-cards.ts): só o mais importante aparece em destaque, logo
 * abaixo do cluster; os demais viram a linha compacta "N avisos", que abre uma folha com todos.
 * Cada card continua cuidando do próprio conteúdo e das próprias dispensas; aqui só se decide quem aparece onde.
 */
export function HomeCards({ date, today, loggedToday, extra }: { date: string; today: string; loggedToday: boolean; extra?: Partial<Record<HomeCardId, boolean>> }) {
  const isToday = date === today;
  const [hour, setHour] = useState<number | null>(null);
  useEffect(() => setHour(new Date().getHours()), []);

  const { data: offers } = useSharedOffers();
  const { data: notices } = useSWR<Notices>('/reports/shares/notices', { revalidateOnFocus: true });
  const { data: pending } = useSWR<WeeklyListItem | null>(isToday && hour !== null ? `/reports/weekly/pending?today=${today}&hour=${hour}` : null, { revalidateOnFocus: false });
  const { data: last } = useSWR<LastLog>(isToday ? `/meals/last-log?today=${date}` : null, { revalidateOnFocus: false });
  const profile = useProfile().data;
  const { data: glp1 } = useSWR<{ lowIntake: boolean }>(profile?.glp1Mode && isToday ? `/glp1/summary?today=${today}` : null, { revalidateOnFocus: false });
  const { data: steps } = useSWR<FirstStepsData | null>('/first-steps', { revalidateOnFocus: false });
  const local = useLocalDismissals(pending?.weekStart ?? null);
  const [open, setOpen] = useState(false);

  const eligible: Partial<Record<HomeCardId, boolean>> = {
    offers: (offers?.length ?? 0) > 0,
    notice: isToday && !!notices && notices.opened.length + notices.blocked.length > 0,
    weekly: isToday && !!pending && !local.weekly,
    return: isToday && local.ready && returnCardVisible({ last, loggedToday, dismissedFor: local.returnFor }),
    glp1: isToday && !!glp1?.lowIntake && local.ready && lowIntakeVisible(local.lowIntakeShown, today),
    // Só para contas novas, e o de MENOR prioridade (nunca vence nenhum aviso)
    start: isToday && local.ready && firstStepsVisible(steps, local.stepsHidden),
    ...extra,
  };
  const { featured, all, others } = pickCards(eligible);
  if (!featured) return null;

  const render = (id: HomeCardId) => {
    switch (id) {
      case 'offers':
        return <OfferCards />;
      case 'notice':
        return <ReportShareNotice />;
      case 'weekly':
        return <WeeklyCard today={today} isToday={isToday} />;
      case 'return':
        return <ReturnCard date={date} />;
      case 'glp1':
        return <LowIntakeNote active />;
      case 'start':
        return steps ? <FirstStepsCard data={steps} /> : null;
      default:
        return null;
    }
  };

  return (
    <>
      {render(featured)}
      {others.length > 0 && (
        <button type="button" className="home-avisos" onClick={() => setOpen(true)} aria-haspopup="dialog">
          <span>{avisosLabel(others.length)}</span>
          <ChevronRight width={16} height={16} aria-hidden />
        </button>
      )}
      {open && (
        <Sheet open title="Avisos" onClose={() => setOpen(false)}>
          <div className="stack-lg">
            <h2 className="title">Avisos</h2>
            {all.map((id) => (
              <div key={id}>{render(id)}</div>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
