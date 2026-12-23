import type { Metadata } from 'next';
import { DispersionView } from '@/components/dispersion/dispersion-view';

export const metadata: Metadata = { title: 'Dispersion' };
export default function Page() {
  return <DispersionView />;
}
