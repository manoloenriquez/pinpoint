'use client';
import { create } from 'zustand';

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'error';
  action?: { label: string; run: () => void };
}
let next = 1;
export const useToasts = create<{ items: Toast[]; dismiss: (id: number) => void }>()((set) => ({
  items: [],
  dismiss: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}));

export function toast(text: string, tone: Toast['tone'] = 'info', action?: Toast['action']): void {
  const id = next++;
  useToasts.setState((s) => ({ items: [...s.items, { id, text, tone, action }].slice(-3) }));
  setTimeout(() => useToasts.getState().dismiss(id), tone === 'error' ? 8000 : action ? 6000 : 3200);
}
