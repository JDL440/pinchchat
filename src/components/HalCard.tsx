import { Check, X, Download, FileText, CalendarDays, ExternalLink } from 'lucide-react';
import type { HalCard as HalCardData, HalCardAction } from '../lib/halCard';
import { ImageBlock } from './ImageBlock';

interface Props {
  card: HalCardData;
  onAction?: (action: HalCardAction) => void;
}

function formatSize(size: string | number): string {
  if (typeof size === 'string') return size;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

const shellClass =
  'my-2 rounded-2xl border border-pc-border bg-[var(--pc-bg-surface)]/80 p-3.5 text-left';

export function HalCard({ card, onAction }: Props) {
  switch (card.type) {
    case 'options':
      return (
        <div className={shellClass} data-card-type="options">
          {card.prompt && (
            <div className="text-sm font-medium text-pc-text mb-2.5">{card.prompt}</div>
          )}
          <div className="flex flex-col gap-1.5">
            {card.options.map((option) => (
              <button
                key={option}
                onClick={() => onAction?.({ kind: 'option', value: option })}
                className="w-full text-left px-3 py-2 rounded-xl border border-pc-border text-sm text-pc-text-secondary hover:bg-[var(--pc-hover)] hover:text-pc-text hover:border-[var(--pc-accent-dim)] transition-all"
                aria-label={option}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      );

    case 'approval':
      return (
        <div className={shellClass} data-card-type="approval">
          <div className="text-sm font-medium text-pc-text">{card.title}</div>
          {card.detail && (
            <div className="mt-1 text-xs leading-relaxed text-pc-text-secondary">{card.detail}</div>
          )}
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => onAction?.({ kind: 'approval', approved: true, title: card.title })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-pc-accent text-white text-xs font-medium hover:opacity-90 transition-opacity"
              aria-label={card.approveLabel || 'Approve'}
            >
              <Check size={13} />
              {card.approveLabel || 'Approve'}
            </button>
            <button
              onClick={() => onAction?.({ kind: 'approval', approved: false, title: card.title })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-pc-border-strong text-xs font-medium text-pc-text hover:bg-[var(--pc-hover)] transition-colors"
              aria-label={card.denyLabel || 'Deny'}
            >
              <X size={13} />
              {card.denyLabel || 'Deny'}
            </button>
          </div>
        </div>
      );

    case 'agenda':
      return (
        <div className={shellClass} data-card-type="agenda">
          <div className="flex items-center gap-1.5 text-sm font-medium text-pc-text mb-2">
            <CalendarDays size={14} className="text-pc-accent-light" />
            {card.title || 'Agenda'}
          </div>
          <div className="divide-y divide-pc-border/60">
            {card.items.map((item, i) => (
              <div key={i} className="flex items-baseline gap-3 py-1.5 first:pt-0 last:pb-0">
                <span className="text-xs font-medium text-pc-accent-light tabular-nums shrink-0 w-20">
                  {item.time}
                </span>
                <span className="text-sm text-pc-text-secondary">{item.title}</span>
              </div>
            ))}
          </div>
        </div>
      );

    case 'file':
      return (
        <div className={shellClass} data-card-type="file">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-pc-border bg-pc-elevated/40 shrink-0">
              <FileText size={16} className="text-pc-accent-light" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-pc-text truncate">{card.name}</div>
              {card.size !== undefined && (
                <div className="text-[11px] text-pc-text-faint">{formatSize(card.size)}</div>
              )}
            </div>
            {card.url && (
              <a
                href={card.url}
                download={card.name}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-pc-border text-xs text-pc-text-secondary hover:bg-[var(--pc-hover)] hover:text-pc-text transition-colors shrink-0"
                aria-label={`Download ${card.name}`}
              >
                <Download size={13} />
                Download
              </a>
            )}
          </div>
        </div>
      );

    case 'image':
      return (
        <div className="my-2" data-card-type="image">
          <ImageBlock src={card.url} alt={card.alt || card.caption || 'Image'} />
          {card.caption && (
            <div className="mt-1.5 text-xs text-pc-text-muted">{card.caption}</div>
          )}
        </div>
      );

    case 'list':
      return (
        <div className={shellClass} data-card-type="list">
          {card.title && (
            <div className="text-sm font-medium text-pc-text mb-2">{card.title}</div>
          )}
          <ul className="space-y-1">
            {card.items.map((item, i) => (
              <li key={i} className="flex gap-2 text-sm text-pc-text-secondary">
                <span className="mt-[9px] h-1 w-1 rounded-full bg-pc-accent-light shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      );

    case 'link':
      return (
        <div className={shellClass} data-card-type="link">
          <div className="text-sm font-medium text-pc-text">{card.title}</div>
          <div className="mt-0.5 text-[11px] text-pc-text-faint">{hostnameOf(card.url)}</div>
          <div className="mt-3">
            <a
              href={card.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-pc-accent text-white text-xs font-medium hover:opacity-90 transition-opacity"
              aria-label={card.label || 'Open'}
            >
              <ExternalLink size={13} />
              {card.label || 'Open'}
            </a>
          </div>
        </div>
      );
  }
}
