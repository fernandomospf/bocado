'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useSWRConfig } from 'swr';
import { api } from '@/lib/api';
import { todayISO } from '@/lib/date';
import { useDisplayPrefs } from '@/lib/display-prefs';
import { fmtDec, fmtInt } from '@/lib/format';
import { useHousehold, useMe, useProfile, useWaterDay, useWeightSummary } from '@/lib/hooks';
import { fmtLiters } from '@/lib/gaugeModel';
import { filterSections, normalizeText, SETTINGS_SECTIONS } from '@/lib/settings';
import type { Profile } from '@/lib/types';
import { Avatar } from './Avatar';
import { ChevronRight } from './Icons';
import { useQuickSheets } from './QuickSheets';

/** Um resumo de uma linha por seção (a lista é para achar, não para editar). */
function useSummaries(profile: Profile | undefined, hide: boolean): Record<string, string> {
  const { data: house } = useHousehold();
  const water = useWaterDay(todayISO(), !!profile?.waterEnabled);
  if (!profile) return {};
  const t = profile.targets;
  const goalKg = profile.goalWeightKg;
  const waterLine = !profile.waterEnabled
    ? 'desligado'
    : profile.waterGoalMode === 'MANUAL' && profile.waterGoalManualMl
      ? `meta ${fmtLiters(profile.waterGoalManualMl)}`
      : water.data?.goalMl
        ? `meta automática ${fmtLiters(water.data.goalMl)}`
        : 'meta automática';
  const meds = [profile.supplementsEnabled ? 'suplementos ligados' : 'suplementos desligados', profile.glp1Mode ? 'modo GLP-1 ligado' : null].filter(Boolean).join(' · ');
  const a11y = [profile.a11yHighContrast ? 'alto contraste' : null, profile.a11yReduceTransparency ? 'menos transparência' : null, profile.a11yReduceMotion ? 'menos movimento' : null].filter(Boolean);
  return {
    metas: hide ? `proteína ${fmtInt(t.protein)} g · carboidratos ${fmtInt(t.carbs)} g · gorduras ${fmtInt(t.fat)} g` : `${fmtInt(t.kcal)} kcal · proteína ${fmtInt(t.protein)} g`,
    peso: goalKg ? `meta de peso ${fmtDec(goalKg)} kg` : 'sem meta de peso',
    agua: waterLine,
    movimento: profile.movementEnabled ? (profile.movementDailyGoalMin ? `meta de ${profile.movementDailyGoalMin} min por dia` : 'sem meta diária') : 'desligado',
    hoje: `centro: ${hide || profile.homeGaugeCenter === 'PROTEIN' ? 'proteína' : 'calorias'} · ${profile.homeLegend.length} na legenda`,
    suplementos: meds,
    casa: house ? house.name : 'sem casa',
    relatorios: profile.hideWeightInReports ? 'peso oculto nos relatórios' : 'com peso nos relatórios',
    dados: 'exportar CSV · importar histórico de peso',
    atalhos: 'teclado, Siri e Android',
    acessibilidade: a11y.length ? a11y.join(' · ') : 'padrão do sistema',
    ia: 'cotas do mês',
    privacidade: 'termos, política e excluir conta',
  };
}

/**
 * Ajustes (aba Perfil): cartão do usuário, "Metas", "Peso" e a lista de seções, cada uma numa subtela
 * (/profile/<seção>) com "Voltar". A busca "Buscar ajuste" filtra seções e opções por nome.
 */
export function SettingsView() {
  const router = useRouter();
  const { mutate: globalMutate } = useSWRConfig();
  const { data: me } = useMe();
  const { data: profile, error } = useProfile();
  const { hideCalories: hide } = useDisplayPrefs();
  const summaries = useSummaries(profile, hide);
  const { data: weight } = useWeightSummary();
  const { openWeight } = useQuickSheets();
  const [query, setQuery] = useState('');
  const results = filterSections(query);
  const searching = normalizeText(query).length > 0;

  // Links antigos (#exportar etc.) levam à subtela certa
  useEffect(() => {
    const target = ({ '#exportar': '/profile/dados#exportar', '#atalhos': '/profile/atalhos#atalhos', '#acessibilidade': '/profile/acessibilidade#acessibilidade' } as Record<string, string>)[window.location.hash];
    if (target) router.replace(target);
  }, [router]);

  async function logout() {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    await globalMutate(() => true, undefined, { revalidate: false });
    router.replace('/login');
  }

  const t = profile?.targets;
  return (
    <main className="screen profile-screen settings-screen">
      <header className="header">
        <h1 className="large-title">Perfil</h1>
      </header>

      {me && (
        <section className="card glass row" style={{ gap: 14 }}>
          <Avatar name={me.name} url={me.avatarUrl} large />
          <div style={{ minWidth: 0 }}>
            <p className="title">{me.name}</p>
            <p className="body-2" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {me.email}
            </p>
          </div>
        </section>
      )}

      {error && (
        <p className="alert" role="alert">
          {error.message}
        </p>
      )}

      <div className="settings-pair">
        <section className="card glass stack-sm" aria-label="Metas">
          <h2 className="headline">Metas</h2>
          {t ? (
            <p className="body-2 num">
              {hide ? `Proteína ${fmtInt(t.protein)} g · carboidratos ${fmtInt(t.carbs)} g · gorduras ${fmtInt(t.fat)} g` : `${fmtInt(t.kcal)} kcal por dia · proteína ${fmtInt(t.protein)} g`}
            </p>
          ) : (
            <div className="skeleton" style={{ height: 22 }} />
          )}
          <Link href="/profile/metas" className="btn btn-glass btn-sm" style={{ alignSelf: 'flex-start' }}>
            Editar metas
          </Link>
        </section>

        <section className="card glass stack-sm" aria-label="Peso">
          <h2 className="headline">Peso</h2>
          <p className="body-2 num">
            {weight?.latest ? `${fmtDec(weight.latest.weightKg)} kg` : weight ? 'Sem pesagens ainda' : '…'}
            {weight?.trendKg != null ? ` · tendência ${fmtDec(weight.trendKg)} kg` : ''}
          </p>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-glass btn-sm" onClick={openWeight}>
              Registrar peso
            </button>
            <Link href="/profile/peso" className="btn btn-plain btn-sm">
              Histórico e meta
            </Link>
          </div>
        </section>
      </div>

      <div className="screen-group">
        <label className="field">
          <span className="sr-only">Buscar ajuste</span>
          <input
            className="input"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Buscar ajuste"
            aria-label="Buscar ajuste"
            value={query}
            maxLength={60}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>

        <section className="card glass" aria-label="Seções de ajustes">
          {results.length === 0 ? (
            <p className="body-2" style={{ padding: 12 }} role="status">
              Nenhum ajuste com esse nome.
            </p>
          ) : (
            <ul className="list settings-list">
              {results.map((s) => {
                const matched = searching ? s.keywords.filter((k) => normalizeText(k).includes(normalizeText(query).split(' ')[0] ?? '')).slice(0, 2) : [];
                return (
                  <li key={s.slug}>
                    <Link href={`/profile/${s.slug}`} className="list-row settings-row">
                      <span className="list-row-main">
                        <span className="list-row-title">{s.title}</span>
                        <span className="list-row-sub">
                          {summaries[s.slug] ?? '…'}
                          {matched.length > 0 && ` · opção: ${matched.join(', ')}`}
                        </span>
                      </span>
                      <ChevronRight width={16} height={16} aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <button className="btn btn-glass btn-block btn-danger" onClick={logout}>
        Sair da conta
      </button>
    </main>
  );
}

export const SETTINGS_COUNT = SETTINGS_SECTIONS.length;
