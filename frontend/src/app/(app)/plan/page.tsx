import type { Metadata } from 'next';
import { PlanView } from '@/components/PlanView';

export const metadata: Metadata = { title: 'Planejar' };

export default function PlanPage() {
  return <PlanView />;
}
