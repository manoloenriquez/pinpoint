'use client';
import { Fence, Flag, Grip, MousePointer2, Route, TreePine, Waves, CircleDot } from 'lucide-react';
import { cx } from '@/components/ui';

export type Tool = 'select' | 'tee' | 'green' | 'fairway' | 'bunker' | 'water' | 'boundary' | 'tree';
export type DrawTool = 'fairway' | 'bunker' | 'water' | 'boundary';
export const isDrawTool = (t: Tool): t is DrawTool => t === 'fairway' || t === 'bunker' || t === 'water' || t === 'boundary';

export const TOOLS = [
  { id: 'select', label: 'Select', name: 'Select', icon: MousePointer2 },
  { id: 'tee', label: 'Tee', name: 'Tee', icon: CircleDot },
  { id: 'green', label: 'Green', name: 'Green and flag', icon: Flag },
  { id: 'fairway', label: 'Fairway', name: 'Fairway', icon: Route },
  { id: 'bunker', label: 'Bunker', name: 'Bunker', icon: Grip },
  { id: 'water', label: 'Water', name: 'Water', icon: Waves },
  { id: 'boundary', label: 'Bounds', name: 'Boundary', icon: Fence },
  { id: 'tree', label: 'Tree', name: 'Tree', icon: TreePine },
] as const satisfies readonly { id: Tool; label: string; name: string; icon: typeof Flag }[];

/** A vertical rail beside the course on wide screens, a single row under it on phones. */
export function ToolBar({ tool, onPick, vertical }: { tool: Tool; onPick: (t: Tool) => void; vertical: boolean }) {
  return (
    <div
      role="toolbar"
      aria-label="Design tools"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      className={cx(
        'bg-forest-900 text-paper',
        vertical ? 'flex max-h-full flex-col gap-1 overflow-y-auto rounded-2xl p-1.5 shadow-float' : 'grid shrink-0 grid-cols-8 border-b border-paper/10 px-1 py-1',
      )}
    >
      {TOOLS.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-label={`${t.name} tool`}
          aria-pressed={tool === t.id}
          title={t.name}
          onClick={() => onPick(t.id)}
          className={cx(
            'flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg transition-colors focus-visible:outline-sand',
            vertical ? 'h-13 w-16 shrink-0 text-[11.5px]' : 'h-13 text-[10.5px]',
            tool === t.id ? 'bg-sand font-medium text-forest-950' : 'text-paper/80 hover:bg-paper/10 hover:text-paper',
          )}
        >
          <t.icon size={19} strokeWidth={1.75} aria-hidden />
          {t.label}
        </button>
      ))}
    </div>
  );
}
