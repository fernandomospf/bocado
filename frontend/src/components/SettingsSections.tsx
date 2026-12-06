'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSWRConfig } from 'swr';
import { api, errorMessage } from '@/lib/api';
import { fmtDec, fmtInt } from '@/lib/format';
import { tap } from '@/lib/haptics';
import { useDisplayPrefs } from '@/lib/display-prefs';
import { useMe, useProfile } from '@/lib/hooks';
import { ACTIVITY_OPTIONS, GOAL_OPTIONS } from '@/lib/labels';
import type { Profile, WeekStart } from '@/lib/types';
import { A11yPrefs } from './A11yPrefs';
import { AdaptiveSection } from './AdaptiveSection';
import { AiUsageSection } from './AiUsageSection';
import { BodyForm } from './BodyForm';
import { DeleteAccountSheet } from './DeleteAccountSheet';
import { ExportCard } from './ExportCard';
import { FastingPrefs } from './FastingPrefs';
import { FavoritesSection } from './FavoritesSection';
import { Glp1Prefs } from './Glp1Prefs';
import { HouseholdSection } from './HouseholdSection';
import { ChevronRight } from './Icons';
import { HomePrefs } from './HomePrefs';
import { MovementPrefs } from './MovementPrefs';
import { NutritionistReportSheet } from './NutritionistReport';
import { Sheet } from './Sheet';
import { ShortcutsSection } from './ShortcutsSection';
import { SupplementsPrefs } from './SupplementsPrefs';
import { fromDraft, TargetsEditor, type TargetsDraft, toDraft } from './TargetsEditor';
import { useToast } from './Toast';
import { WaterPrefs } from './WaterPrefs';
import { WeightSection } from './WeightSection';
import { WorkoutPrefs } from './WorkoutPrefs';

const WEEK_START_OPTIONS: { value: WeekStart; label: string }[] = [
  { value: 'MONDAY', label: 'Segunda' },
  { value: 'SUNDAY', label: 'Domingo' },
];

/**
 * O conteúdo de cada subtela de Ajustes. Os componentes são os MESMOS da antiga aba Perfil, com o mesmo
 * comportamento: só mudaram de lugar.
 */
export function SectionBody({ slug }: { slug: string }) {
  const { data: profile, error } = useProfile();
  if (error) {
    return (
      <p className="alert" role="alert">
        {error.message}
      </p>
    );
  }
  if (!profile) return <div className="skeleton" style={{ height: 160 }} />;
  switch (slug) {
    case 'metas':
      return <GoalsSection profile={profile} />;
    case 'peso':
      return <WeightSection />;
    case 'agua':
      return (
        <section className="card glass stack">
          <WaterPrefs />
        </section>
      );
    case 'movimento':
      return (
        <section className="card glass stack">
          <MovementPrefs />
          <WorkoutPrefs />
        </section>
      );
    case 'hoje':
      return (
        <section className="card glass stack">
          <HomePrefs />
        </section>
      );
    case 'suplementos':
      return (
        <section className="card glass stack">
          <SupplementsPrefs />
          <Glp1Prefs />
        </section>
      );
    case 'casa':
      return <HouseholdSection />;
    case 'relatorios':
      return <ReportsSection profile={profile} />;
    case 'dados':
      return (
        <>
          <FavoritesSection />
          <ExportCard />
        </>
      );
    case 'atalhos':
      return <ShortcutsSection />;
    case 'acessibilidade':
      return (
        <section className="card glass stack">
          <A11yPrefs />
        </section>
      );
    case 'ia':
      return <AiUsageSection />;
    case 'privacidade':
      return <PrivacySection />;
    default:
      return null;
  }
}

/** Atualiza uma preferência com resposta otimista (e volta ao valor do servidor se der erro). */
function usePrefUpdater(profile: Profile) {
  const { mutate } = useProfile();
  const toast = useToast();
  return async (patch: Partial<Profile>, after?: () => unknown) => {
    tap();
    await mutate(async () => api<Profile>('/profile/preferences', { method: 'PATCH', json: patch }), {
      optimisticData: { ...profile, ...patch },
      rollbackOnError: true,
      revalidate: false,
    })
      .then(() => after?.())
      .catch((err) => toast.show({ message: errorMessage(err), tone: 'error' }));
  };
}

const PROTEIN_MIN = 0.8;
const PROTEIN_MAX = 3;
const PROTEIN_DEFAULT = 1.6;
const dec1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Proteína por kg de peso: muda a meta de proteína (e rebalanceia os carboidratos, mantendo as calorias). */
function ProteinPerKgCard({ profile, update }: { profile: Profile; update: ReturnType<typeof usePrefUpdater> }) {
  const { mutate: globalMutate } = useSWRConfig();
  const [busy, setBusy] = useState(false);
  const value = profile.proteinPerKg;
  const set = async (next: number) => {
    const v = Math.min(PROTEIN_MAX, Math.max(PROTEIN_MIN, Math.round(next * 10) / 10));
    if (v === value || busy) return;
    setBusy(true);
    await update({ proteinPerKg: v }, () => globalMutate((key) => typeof key === 'string' && (key.startsWith('/days') || key.startsWith('/home'))));
    setBusy(false);
  };
  return (
    <div className="screen-group">
      <h2 className="section-title">Proteína por kg</h2>
      <section className="card glass stack">
        <div className="spread" style={{ alignItems: 'center', gap: 12 }}>
          <button type="button" className="btn btn-glass" aria-label="Diminuir 0,1 g por kg" disabled={busy || value <= PROTEIN_MIN} onClick={() => void set(value - 0.1)}>
            −
          </button>
          <div style={{ textAlign: 'center' }} role="status" aria-live="polite">
            <div className="headline num">{dec1.format(value)} g/kg</div>
            <div className="caption">≈ {fmtInt(profile.targets.protein)} g por dia</div>
          </div>
          <button type="button" className="btn btn-glass" aria-label="Aumentar 0,1 g por kg" disabled={busy || value >= PROTEIN_MAX} onClick={() => void set(value + 0.1)}>
            +
          </button>
        </div>
        <p className="caption">
          O padrão é {dec1.format(PROTEIN_DEFAULT)} g por kg. Para ganhar massa muscular, costuma-se usar de 1,6 a 2,2 g por kg. Mudar aqui recalcula a meta de proteína e ajusta os carboidratos, sem mexer nas calorias.
        </p>
        <button type="button" className="btn btn-glass" disabled={busy || value === PROTEIN_DEFAULT} onClick={() => void set(PROTEIN_DEFAULT)}>
          Voltar ao padrão ({dec1.format(PROTEIN_DEFAULT)})
        </button>
      </section>
    </div>
  );
}

/** Metas e plano: metas diárias, seus dados, foco (sem calorias), semana, jejum e meta adaptativa. */
function GoalsSection({ profile }: { profile: Profile }) {
  const { mutate: globalMutate } = useSWRConfig();
  const { mutate } = useProfile();
  const { hideCalories: hide } = useDisplayPrefs();
  const update = usePrefUpdater(profile);
  const [draft, setDraft] = useState<TargetsDraft | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => setDraft(toDraft(profile.targets)), [profile]);
  const dirty = draft ? JSON.stringify(fromDraft(draft)) !== JSON.stringify(profile.targets) : false;

  async function apply(action: () => Promise<Profile>, ok: string) {
    setBusy(true);
    setMessage(null);
    try {
      const updated = await action();
      await mutate(updated, { revalidate: false });
      void globalMutate((key) => typeof key === 'string' && key.startsWith('/days'));
      setMessage({ kind: 'ok', text: ok });
    } catch (err) {
      setMessage({ kind: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  const goal = GOAL_OPTIONS.find((o) => o.value === profile.goal)?.label;
  const activity = ACTIVITY_OPTIONS.find((o) => o.value === profile.activityLevel)?.label;

  return (
    <>
      {draft && (
        <div className="screen-group">
          <h2 className="section-title">Metas diárias</h2>
          <section className="card glass stack-lg">
            <TargetsEditor value={draft} onChange={setDraft} hideKcal={hide} />
            <p className="caption">
              {hide
                ? `Sugestão para você: proteína ${fmtInt(profile.suggestion.protein)} g · carboidratos ${fmtInt(profile.suggestion.carbs)} g · gorduras ${fmtInt(profile.suggestion.fat)} g.`
                : `Sugestão para você: ${fmtInt(profile.suggestion.kcal)} kcal · gasto estimado de ${fmtInt(profile.suggestion.tdee)} kcal por dia.`}
            </p>
            {message && (
              <p className={message.kind === 'error' ? 'alert' : 'note'} role="status">
                {message.text}
              </p>
            )}
            <div className="grid-2">
              <button className="btn btn-glass" disabled={busy || (!profile.customTargets && !dirty)} onClick={() => apply(() => api<Profile>('/profile/targets/reset', { method: 'POST' }), 'Metas recalculadas.')}>
                Usar sugestão
              </button>
              <button className="btn btn-primary" disabled={busy || !dirty} onClick={() => apply(() => api<Profile>('/profile/targets', { method: 'PUT', json: fromDraft(draft) }), 'Metas salvas.')}>
                Salvar metas
              </button>
            </div>
          </section>
        </div>
      )}

      <ProteinPerKgCard profile={profile} update={update} />

      <div className="screen-group">
        <h2 className="section-title">Seus dados</h2>
        <section className="card glass">
          <div className="list">
            {[
              ['Objetivo', goal],
              ['Peso', `${fmtDec(profile.weightKg)} kg`],
              ['Altura', `${profile.heightCm} cm`],
              ['Idade', `${profile.age} anos`],
              ['Atividade', activity],
            ].map(([label, value]) => (
              <div key={label} className="list-row">
                <span className="list-row-main body-2">{label}</span>
                <span className="list-row-end" style={{ color: 'var(--text)' }}>
                  {value}
                </span>
              </div>
            ))}
            <button className="list-row" onClick={() => setEditing(true)} style={{ color: 'var(--accent)' }}>
              <span className="list-row-main headline">Editar dados</span>
              <ChevronRight width={18} height={18} />
            </button>
          </div>
        </section>
      </div>

      <div className="screen-group">
        <h2 className="section-title">Foco</h2>
        <section className="card glass stack">
          <label className="switch-row">
            <span>Esconder calorias</span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={profile.hideCalories}
              onChange={(e) =>
                void update({ hideCalories: e.target.checked }, () =>
                  // Tudo que mostra calorias muda de cara: dias, relatórios, meta adaptativa, treinos e a Home
                  globalMutate((key) => typeof key === 'string' && ['/days', '/reports', '/adaptive', '/workouts', '/suggestions', '/home'].some((p) => key.startsWith(p))),
                )
              }
            />
          </label>
          <p className="caption">
            Para quem prefere não ver números de calorias. Você continua acompanhando proteína e constância, e pode voltar atrás
            quando quiser. Seus dados continuam guardados.
          </p>
        </section>
      </div>

      <div className="screen-group">
        <h2 className="section-title">Semana e jejum</h2>
        <section className="card glass stack">
          <p className="body-2" id="week-start-label">
            A semana começa na
          </p>
          <div className="segmented" role="group" aria-labelledby="week-start-label">
            {WEEK_START_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={profile.weekStartsOn === o.value}
                onClick={() => {
                  if (profile.weekStartsOn === o.value) return;
                  // O resumo de movimento é por semana: muda junto com o início da semana
                  void update({ weekStartsOn: o.value }, () => globalMutate((key) => typeof key === 'string' && key.startsWith('/workouts/week')));
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
          <FastingPrefs />
        </section>
      </div>

      <div className="screen-group">
        <h2 className="section-title">Meta adaptativa</h2>
        <AdaptiveSection />
      </div>

      <Sheet open={editing} title="Editar dados" onClose={() => setEditing(false)}>
        <BodyForm
          key={profile.updatedAt}
          profile={profile}
          onSaved={async (updated) => {
            await mutate(updated, { revalidate: false });
            void globalMutate((key) => typeof key === 'string' && key.startsWith('/days'));
            setEditing(false);
          }}
        />
      </Sheet>
    </>
  );
}

/** Relatórios e compartilhamento: o relatório para o nutricionista (com o link seguro) e o peso nos relatórios. */
function ReportsSection({ profile }: { profile: Profile }) {
  const { mutate: globalMutate } = useSWRConfig();
  const update = usePrefUpdater(profile);
  const [open, setOpen] = useState(false);
  return (
    <>
      <section className="card glass stack">
        <label className="switch-row">
          <span>Mostrar peso nos relatórios</span>
          <input
            type="checkbox"
            role="switch"
            className="switch"
            checked={!profile.hideWeightInReports}
            onChange={(e) => void update({ hideWeightInReports: !e.target.checked }, () => globalMutate((key) => typeof key === 'string' && key.startsWith('/reports')))}
          />
        </label>
      </section>
      <button type="button" className="btn btn-glass btn-block" onClick={() => setOpen(true)}>
        Relatório para o nutricionista
      </button>
      {open && <NutritionistReportSheet onClose={() => setOpen(false)} />}
    </>
  );
}

/** Privacidade e conta: termos, política e excluir a conta. */
function PrivacySection() {
  const { data: me } = useMe();
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <section className="card glass">
        <div className="list">
          <Link href="/termos" className="list-row">
            <span className="list-row-main headline">Termos de Uso</span>
            <ChevronRight width={18} height={18} aria-hidden />
          </Link>
          <Link href="/privacidade" className="list-row">
            <span className="list-row-main headline">Política de Privacidade</span>
            <ChevronRight width={18} height={18} aria-hidden />
          </Link>
        </div>
      </section>
      {me && (
        <section className="danger-zone" aria-labelledby="danger-zone-title">
          <h2 className="caption" id="danger-zone-title">
            Área de perigo
          </h2>
          <button type="button" className="btn btn-plain btn-danger" onClick={() => setDeleting(true)}>
            Excluir conta
          </button>
          <DeleteAccountSheet
            open={deleting}
            hasPassword={me.hasPassword}
            onClose={() => setDeleting(false)}
            onExportFirst={() => {
              setDeleting(false);
              window.location.assign('/profile/dados#exportar');
            }}
          />
        </section>
      )}
    </>
  );
}
