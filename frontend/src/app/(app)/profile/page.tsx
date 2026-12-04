import type { Metadata } from 'next';
import { SettingsView } from '@/components/SettingsView';

export const metadata: Metadata = { title: 'Perfil' };

export default function ProfilePage() {
  return <SettingsView />;
}
