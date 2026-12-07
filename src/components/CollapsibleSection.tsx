import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

/** Phones start compact (collapsed); tablets and desktops start open. Matches the app's `md` breakpoint. */
const startsOpen = (): boolean => {
  try {
    return !window.matchMedia('(max-width: 767px)').matches;
  } catch {
    return true;
  }
};

interface CollapsibleSectionProps {
  title: string;
  /** Small uppercase label above the title */
  tag?: string;
  /** Short live text on the right of the header, handy when the section is collapsed */
  summary?: string;
  children: React.ReactNode;
}

/** Sidebar section with a hairline border and a one-tap header that folds the body away. */
export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({ title, tag, summary, children }) => {
  const [open, setOpen] = useState<boolean>(startsOpen);
  const bodyId = useId();
  return (
    <section className="border-b border-line/70">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={bodyId}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 min-h-[48px] text-left hover:bg-raised-hover/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
      >
        <span className="min-w-0">
          {tag && <span className="block text-[11px] font-bold uppercase tracking-widest text-accent leading-none mb-0.5">{tag}</span>}
          <span className="block text-sm font-bold text-fg truncate">{title}</span>
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {!open && summary && <span className="text-xs font-mono tabular-nums text-fg-muted truncate max-w-[9rem]">{summary}</span>}
          <ChevronDown className={`w-4 h-4 text-fg-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </span>
      </button>
      {open && (
        <div id={bodyId} className="px-4 pb-3.5">
          {children}
        </div>
      )}
    </section>
  );
};
