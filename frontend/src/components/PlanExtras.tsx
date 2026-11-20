'use client';

import { useState } from 'react';
import type { WeekStart } from '@/lib/types';
import { BasketIcon, PotIcon } from './Icons';
import { PlanBatchSheet } from './PlanBatchSheet';
import { PlanShoppingSheet } from './PlanShoppingSheet';

/** "Preparar em lote" e "Lista de compras" da tela de planejamento. */
export function PlanExtras({ today, weekStartsOn }: { today: string; weekStartsOn: WeekStart }) {
  const [open, setOpen] = useState<'batch' | 'shopping' | null>(null);
  return (
    <>
      <div className="grid-2 plan-extras">
        <button type="button" className="btn btn-glass" onClick={() => setOpen('batch')}>
          <PotIcon width={20} height={20} />
          Preparar em lote
        </button>
        <button type="button" className="btn btn-glass" onClick={() => setOpen('shopping')}>
          <BasketIcon width={20} height={20} />
          Lista de compras
        </button>
      </div>
      {open === 'batch' && <PlanBatchSheet today={today} onClose={() => setOpen(null)} />}
      {open === 'shopping' && <PlanShoppingSheet today={today} weekStartsOn={weekStartsOn} onClose={() => setOpen(null)} />}
    </>
  );
}
