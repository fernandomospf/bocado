import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SettingsSubscreen } from '@/components/SettingsSubscreen';
import { findSection, SETTINGS_SECTIONS } from '@/lib/settings';

export function generateStaticParams() {
  return SETTINGS_SECTIONS.map((s) => ({ section: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  return { title: findSection(section)?.title ?? 'Ajustes' };
}

export default async function SettingsSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!findSection(section)) notFound();
  return <SettingsSubscreen slug={section} />;
}
