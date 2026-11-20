'use client';

import { useMemo, useState } from 'react';
import { errorMessage } from '@/lib/api';
import { saveFile } from '@/lib/saveFile';
import { fmtQty, itemKey, type ShoppingGroup, shoppingToCsv, shoppingToText } from '@/lib/shopping';
import { useToast } from './Toast';

/**
 * A lista de compras pronta (sem IA): itens por categoria com "já tenho em casa" (só neste aparelho), copiar,
 * compartilhar e CSV. Usada pela lista das receitas e pela lista do plano.
 */
export function ShoppingResult({
  groups,
  caption,
  onBack,
  backLabel,
}: {
  groups: ShoppingGroup[];
  caption: string;
  onBack?: () => void;
  backLabel?: string;
}) {
  const toast = useToast();
  const [have, setHave] = useState<Set<string>>(new Set());
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const text = useMemo(() => shoppingToText(groups, have), [groups, have]);

  function toggleHave(key: string) {
    setHave((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.show({ message: 'Lista copiada' });
    } catch {
      toast.show({ message: 'Não foi possível copiar. Use Compartilhar ou o CSV.', tone: 'error' });
    }
  }

  async function share() {
    try {
      await navigator.share({ title: 'Lista de compras', text });
    } catch {
      // A pessoa fechou a folha de compartilhar: nada a fazer
    }
  }

  async function csv() {
    try {
      await saveFile(new Blob([shoppingToCsv(groups)], { type: 'text/csv;charset=utf-8' }), 'bocado-lista-de-compras.csv');
    } catch (err) {
      toast.show({ message: errorMessage(err), tone: 'error' });
    }
  }

  return (
    <div className="stack-lg">
      <div>
        <h2 className="title">Lista de compras</h2>
        <p className="caption">{caption}</p>
      </div>
      {groups.map((g) => (
        <section key={g.category} className="stack-sm" aria-label={g.category}>
          <h3 className="field-label">{g.category}</h3>
          <ul className="list">
            {g.items.map((i) => {
              const key = itemKey(g.category, i.name);
              return (
                <li key={key}>
                  <label className="check-row shopping-item" data-have={have.has(key) || undefined}>
                    <input type="checkbox" checked={have.has(key)} onChange={() => toggleHave(key)} aria-label={`Já tenho: ${i.name}`} />
                    <span className="list-row-main">{i.name}</span>
                    <span className="num">{fmtQty(i.grams)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="caption">Marque o que já tem em casa: fica só neste aparelho e sai da lista copiada.</p>
      <div className="grid-2">
        <button type="button" className="btn btn-glass" onClick={copy}>
          Copiar
        </button>
        {canShare && (
          <button type="button" className="btn btn-glass" onClick={share}>
            Compartilhar
          </button>
        )}
        <button type="button" className="btn btn-glass" onClick={csv}>
          Baixar CSV
        </button>
        {onBack && (
          <button type="button" className="btn btn-plain" onClick={onBack}>
            {backLabel ?? 'Voltar'}
          </button>
        )}
      </div>
    </div>
  );
}
