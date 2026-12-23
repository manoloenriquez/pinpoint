'use client';
import { Backpack, Crosshair, Flag, History, LayoutGrid, Menu, PencilRuler, Settings2, Target } from 'lucide-react';
import { motion, MotionConfig } from 'motion/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Button, cx, Dialog } from '@/components/ui';
import { Toaster } from '@/components/ui/toaster';
import { useApp } from '@/store/app';
import { Logo } from './logo';
import { Welcome } from './welcome';

const NAV = [
  { href: '/', label: 'Overview', icon: LayoutGrid },
  { href: '/bag', label: 'My Bag', icon: Backpack },
  { href: '/practice', label: 'Practice', icon: Target },
  { href: '/dispersion', label: 'Dispersion', icon: Crosshair },
  { href: '/simulator', label: 'Course Simulator', short: 'Simulator', icon: Flag },
  { href: '/designer', label: 'Hole Designer', icon: PencilRuler },
  { href: '/history', label: 'Session History', icon: History },
  { href: '/settings', label: 'Settings', icon: Settings2 },
] as const;
const TABS = ['/', '/practice', '/simulator', '/dispersion'];

const isActive = (path: string, href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`));

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const status = useApp((s) => s.status);
  const onboarded = useApp((s) => s.settings.onboarded);
  const name = useApp((s) => s.settings.golferName);
  const [more, setMore] = useState(false);

  useEffect(() => {
    void useApp.getState().hydrate();
    if (!('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => {});
    // `pnpm start` and `pnpm dev` share an origin; a leftover worker has no business in development.
    else void navigator.serviceWorker.getRegistrations().then((all) => all.forEach((r) => r.unregister()));
  }, []);

  // Before a profile exists every section shows the welcome page, so there is nowhere to navigate to.
  const bare = status === 'ready' && !onboarded;
  const rest = NAV.filter((n) => !TABS.includes(n.href));
  const restActive = rest.some((n) => isActive(path, n.href));

  return (
    <MotionConfig reducedMotion="user">
      <a href="#main" className="fixed top-2 left-2 z-[60] -translate-y-20 rounded-lg bg-paper px-4 py-2 focus:translate-y-0 focus:shadow-float">Skip to content</a>
      <div className="lg:grid lg:grid-cols-[224px_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-dvh flex-col bg-forest-900 text-paper lg:flex">
          <Link href="/" className="flex items-center gap-2.5 px-5 pt-7 pb-8">
            <Logo />
            <span className="display text-[25px]">Pinpoint</span>
          </Link>
          <nav aria-label="Sections" hidden={bare} className="flex flex-col gap-0.5 px-3 [&[hidden]]:hidden">
            {NAV.map((n) => {
              const on = isActive(path, n.href);
              return (
                <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined} className={cx('relative flex h-11 items-center gap-3 rounded-lg px-3 text-[14.5px] transition-colors', on ? 'font-medium text-paper' : 'text-paper/70 hover:text-paper')}>
                  {on && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-lg bg-forest-700/80" transition={{ type: 'spring', stiffness: 520, damping: 42 }} />}
                  <n.icon size={18} strokeWidth={1.75} className="relative" aria-hidden />
                  <span className="relative">{n.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="mt-auto px-6 pb-6 text-[13px] text-paper/65">
            {name && <div className="text-[14.5px] text-paper">{name}</div>}
            Saved on this device only
          </div>
        </aside>

        <main id="main" className="min-h-dvh min-w-0 pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0">
          {status === 'error' ? (
            <div className="mx-auto max-w-md px-6 py-24 text-center">
              <h1 className="display text-3xl">Storage is unavailable</h1>
              <p className="mt-3 text-ink-2">Pinpoint keeps your shots in this browser&rsquo;s database, and the browser would not open it. Private windows and full disks are the usual causes.</p>
              <Button variant="primary" className="mt-6" onClick={() => location.reload()}>Try again</Button>
            </div>
          ) : status === 'loading' ? (
            <div role="status" className="grid min-h-[70dvh] place-items-center text-ink-2">Loading your shots…</div>
          ) : onboarded ? (
            children
          ) : (
            <Welcome />
          )}
        </main>
      </div>

      <nav aria-label="Sections" hidden={bare} className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 [&[hidden]]:hidden bg-forest-900 pb-[env(safe-area-inset-bottom)] text-paper lg:hidden">
        {NAV.filter((n) => TABS.includes(n.href)).map((n) => {
          const on = isActive(path, n.href);
          return (
            <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined} className={cx('relative flex h-16 flex-col items-center justify-center gap-1 text-[11.5px]', on ? 'text-paper' : 'text-paper/65')}>
              {on && <motion.span layoutId="tab-bar" className="absolute top-0 h-[3px] w-9 rounded-b bg-sand" transition={{ type: 'spring', stiffness: 520, damping: 42 }} />}
              <n.icon size={21} strokeWidth={1.7} aria-hidden />
              {'short' in n ? n.short : n.label}
            </Link>
          );
        })}
        <button type="button" onClick={() => setMore(true)} className={cx('relative flex h-16 flex-col items-center justify-center gap-1 text-[11.5px]', restActive ? 'text-paper' : 'text-paper/65')}>
          {restActive && <span className="absolute top-0 h-[3px] w-9 rounded-b bg-sand" />}
          <Menu size={21} strokeWidth={1.7} aria-hidden />
          More
        </button>
      </nav>
      <Dialog open={more} onClose={() => setMore(false)} title="More">
        <div className="grid grid-cols-2 gap-2">
          {rest.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setMore(false)} aria-current={isActive(path, n.href) ? 'page' : undefined} className="flex h-20 flex-col justify-between rounded-xl bg-ivory p-3 font-medium aria-[current=page]:bg-forest-100">
              <n.icon size={20} strokeWidth={1.7} aria-hidden />
              {n.label}
            </Link>
          ))}
        </div>
      </Dialog>
      <Toaster />
    </MotionConfig>
  );
}
