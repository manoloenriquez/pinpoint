'use client';
import { useState } from 'react';
import { createHistory, newHole } from '@/lib/designer';
import { newId } from '@/lib/id';
import type { Hole } from '@/lib/types';
import { useApp } from '@/store/app';
import { toast } from '@/store/toast';
import { Editor, stashedSession, type EditSession } from './editor';
import { Library } from './library';

const openSession = (hole: Hole): EditSession => ({ history: createHistory(hole), saved: hole });

export function DesignerView() {
  const holes = useApp((s) => s.holes);
  const units = useApp((s) => s.settings.units);
  const [session, setSession] = useState<EditSession | null>(stashedSession);

  const duplicate = async (id: string) => {
    try {
      const copy = await useApp.getState().duplicateHole(id);
      if (copy) {
        setSession(openSession(copy));
        toast('Copy made. It is yours to change.');
      }
    } catch {
      /* The store has already explained. */
    }
  };

  if (session) {
    return <Editor key={session.history.present.id} initial={session} onClose={() => setSession(null)} onDuplicate={duplicate} />;
  }
  return (
    <Library
      holes={holes}
      units={units}
      onOpen={(h) => setSession(openSession(h))}
      onDuplicate={(h) => void duplicate(h.id)}
      onDelete={(h) => void useApp.getState().deleteHole(h.id).catch(() => {})}
      onNew={(par) => {
        const taken = new Set(holes.map((h) => h.name));
        let name = 'New hole';
        for (let i = 2; taken.has(name); i++) name = `New hole ${i}`;
        const now = Date.now();
        const hole = newHole({ par, id: newId(), name, now, seed: Math.floor(Math.random() * 1_000_000) });
        setSession({ history: createHistory(hole), saved: null });
      }}
    />
  );
}
