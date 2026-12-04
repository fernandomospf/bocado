'use client';

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { findSection } from '@/lib/settings';
import { ChevronLeft } from './Icons';
import { SectionBody } from './SettingsSections';

/** Subtela de Ajustes: título e "Voltar", com o conteúdo da seção (os mesmos componentes da antiga aba Perfil). */
export function SettingsSubscreen({ slug }: { slug: string }) {
  const section = findSection(slug);
  if (!section) notFound();
  return (
    <main className="screen profile-screen settings-sub">
      <header className="header" style={{ alignItems: 'center', gap: 12 }}>
        <Link href="/profile" className="btn btn-glass btn-icon" aria-label="Voltar para Ajustes">
          <ChevronLeft width={20} height={20} />
        </Link>
        <h1 className="large-title settings-sub-title">{section.title}</h1>
      </header>
      <SectionBody slug={slug} />
    </main>
  );
}
