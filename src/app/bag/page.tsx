import type { Metadata } from 'next';
import { BagView } from '@/components/bag/bag-view';

export const metadata: Metadata = { title: 'My Bag' };
export default function Page() {
  return <BagView />;
}
