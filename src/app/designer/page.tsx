import type { Metadata } from 'next';
import { DesignerView } from '@/components/designer/designer-view';

export const metadata: Metadata = { title: 'Hole Designer' };
export default function Page() {
  return <DesignerView />;
}
