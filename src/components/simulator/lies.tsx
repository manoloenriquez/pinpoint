import { LIES, type Lie } from '@/lib/types';
import { cx } from '@/components/ui';

export const LIE_LABEL: Record<Lie, string> = { green: 'Green', fairway: 'Fairway', rough: 'Rough', bunker: 'Bunker', water: 'Water', ob: 'Out of bounds' };
export const LIE_COLOR: Record<Lie, string> = {
  green: 'var(--color-lie-green)', fairway: 'var(--color-lie-fairway)', rough: 'var(--color-lie-rough)',
  bunker: 'var(--color-lie-bunker)', water: 'var(--color-lie-water)', ob: 'var(--color-lie-ob)',
};
/** Lighter steps of the same hues, for dots drawn on turf. Index matches LIES. */
export const LIE_DOT = ['#57e6a4', '#f0fbb4', '#d8d07c', '#ffc04d', '#8ad6ff', '#ff7a5e'];

/** The landing mix as one bar, in a fixed order so the eye can compare plans. */
export function LieBar({ prob, className }: { prob: Record<Lie, number>; className?: string }) {
  const parts = LIES.filter((l) => prob[l] > 0);
  return (
    <div className={cx('flex gap-0.5 overflow-hidden rounded-[5px]', className)} role="img" aria-label={parts.map((l) => `${LIE_LABEL[l]} ${(prob[l] * 100).toFixed(0)}%`).join(', ')}>
      {parts.map((l) => <span key={l} className="h-full min-w-[2px]" style={{ flexGrow: prob[l], flexBasis: 0, background: LIE_COLOR[l] }} />)}
    </div>
  );
}
