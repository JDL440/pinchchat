import { useState, memo } from 'react';
import { ChevronRight, ChevronDown, Brain } from 'lucide-react';
import { useT } from '../hooks/useLocale';

/**
 * Open/closed state keyed by a stable block id. While a message is
 * streaming, its block list is rebuilt on every delta, which can remount
 * this component and would otherwise snap an opened block shut. Keeping
 * the state outside the component (keyed by message id) makes the toggle
 * survive remounts for the life of the app session.
 */
const openStateById = new Map<string, boolean>();

export const ThinkingBlock = memo(function ThinkingBlock({ text, id }: { text: string; id?: string }) {
  const t = useT();
  const [open, setOpen] = useState(() => (id ? openStateById.get(id) ?? false : false));

  const toggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (id) openStateById.set(id, next);
      return next;
    });
  };

  return (
    <div className="my-2">
      <button
        onClick={toggle}
        aria-expanded={open}
        aria-label={t('thinking.label')}
        className="inline-flex items-center gap-1.5 rounded-2xl border border-pc-border bg-pc-elevated/35 px-3 py-1.5 text-xs text-violet-300 hover:bg-[var(--pc-hover)] transition-colors"
      >
        <Brain size={13} />
        <span className="font-medium">{t('thinking.label')}</span>
        {open ? <ChevronDown size={12} className="ml-1 text-pc-text-muted" /> : <ChevronRight size={12} className="ml-1 text-pc-text-muted" />}
      </button>
      {open && (
        <div role="region" aria-label={t('thinking.label')} className="mt-2 rounded-2xl border border-pc-border bg-pc-elevated/25 p-3 text-sm italic text-pc-text-secondary whitespace-pre-wrap max-h-96 overflow-y-auto">
          {text}
        </div>
      )}
    </div>
  );
});
