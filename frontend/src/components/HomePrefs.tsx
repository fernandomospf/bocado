'use client';

import { useCallback } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useDisplayPrefs } from '@/lib/display-prefs';
import { tap } from '@/lib/haptics';
import { useProfile } from '@/lib/hooks';
import type { Profile } from '@/lib/types';
import { useToast } from './Toast';

type LegendItem = Profile['homeLegend'][number];
type HomePatch = Partial<Pick<Profile, 'homeGaugeCenter' | 'homeLegend' | 'waterEnabled' | 'movementEnabled'>>;

const LEGEND: Array<{ key: LegendItem; label: string; kcal?: boolean }> = [
  { key: 'protein', label: 'Proteína' },
  { key: 'carbs', label: 'Carboidratos' },
  { key: 'fat', label: 'Gorduras' },
  { key: 'burned', label: 'Calorias gastas no treino', kcal: true },
];

/** Ajustes > Tela Hoje: o que o card dos medidores mostra (centro, medidores laterais e legenda). */
export function HomePrefs() {
  const toast = useToast();
  const { data: profile, mutate } = useProfile();
  const { hideCalories } = useDisplayPrefs();

  const save = useCallback(
    async (patch: HomePatch) => {
      if (!profile) return;
      tap();
      try {
        await mutate(async () => api<Profile>('/profile/preferences', { method: 'PATCH', json: patch }), {
          optimisticData: { ...profile, ...patch },
          rollbackOnError: true,
          revalidate: false,
        });
      } catch (err) {
        toast.show({ message: errorMessage(err), tone: 'error' });
      }
    },
    [mutate, profile, toast],
  );

  if (!profile) return null;
  const center = hideCalories ? 'PROTEIN' : profile.homeGaugeCenter;
  const toggle = (key: LegendItem, on: boolean) =>
    void save({ homeLegend: LEGEND.map((l) => l.key).filter((k) => (k === key ? on : profile.homeLegend.includes(k))) });

  return (
    <>
      <h3 className="headline" style={{ marginTop: 6 }}>
        Medidor do dia
      </h3>
      <div className="segmented" role="group" aria-label="Centro do medidor">
        <button type="button" aria-pressed={center === 'KCAL'} disabled={hideCalories} onClick={() => void save({ homeGaugeCenter: 'KCAL' })}>
          Calorias
        </button>
        <button type="button" aria-pressed={center === 'PROTEIN'} onClick={() => void save({ homeGaugeCenter: 'PROTEIN' })}>
          Proteína
        </button>
      </div>
      <p className="caption">
        {hideCalories ? 'Com "esconder calorias" ligado, o centro mostra a proteína.' : 'O que aparece no centro: a meta e o quanto você já consumiu.'}
      </p>

      <h3 className="headline" style={{ marginTop: 6 }}>
        Medidores ao lado
      </h3>
      <label className="switch-row">
        <span>Água</span>
        <input type="checkbox" role="switch" className="switch" checked={profile.waterEnabled} onChange={(e) => void save({ waterEnabled: e.target.checked })} />
      </label>
      <label className="switch-row">
        <span>Movimento</span>
        <input type="checkbox" role="switch" className="switch" checked={profile.movementEnabled} onChange={(e) => void save({ movementEnabled: e.target.checked })} />
      </label>

      <h3 className="headline" style={{ marginTop: 6 }}>
        Legenda
      </h3>
      {LEGEND.filter((l) => !(l.kcal && hideCalories) && !(l.key === 'protein' && center === 'PROTEIN')).map((l) => (
        <label className="switch-row" key={l.key}>
          <span>{l.label}</span>
          <input
            type="checkbox"
            role="switch"
            className="switch"
            checked={profile.homeLegend.includes(l.key)}
            onChange={(e) => toggle(l.key, e.target.checked)}
          />
        </label>
      ))}
      {center === 'PROTEIN' && <p className="caption">A proteína já está no centro do medidor.</p>}
    </>
  );
}
