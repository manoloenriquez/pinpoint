'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useToasts } from '@/store/toast';
import { cx } from '.';

/** At the top on phones, where the bottom edge holds the tab bar and the tools. */
export function Toaster() {
  const items = useToasts((s) => s.items);
  const dismiss = useToasts((s) => s.dismiss);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[calc(0.75rem+env(safe-area-inset-top))] z-50 flex flex-col items-center gap-2 px-4 lg:top-auto lg:bottom-6">
      <AnimatePresence initial={false}>
        {items.map((t) => (
          <motion.div
            key={t.id} layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ type: 'spring', stiffness: 480, damping: 38 }}
            className={cx('pointer-events-auto flex max-w-md items-center gap-4 rounded-xl px-4 py-3 text-[14.5px] shadow-float', t.tone === 'error' ? 'bg-clay text-white' : 'bg-forest-900 text-paper')}
          >
            <span>{t.text}</span>
            {t.action && (
              <button type="button" className="font-semibold text-sand underline-offset-4 hover:underline" onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
