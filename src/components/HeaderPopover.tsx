import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface HeaderPopoverProps {
  /** Accessible name of the trigger button */
  label: string;
  /** Tooltip of the trigger button */
  title?: string;
  /** Extra classes for the trigger (the pill look) */
  buttonClassName?: string;
  /** Trigger content; receives the open state */
  trigger: (open: boolean) => React.ReactNode;
  /** Popover content; `close` dismisses it */
  children: (close: () => void) => React.ReactNode;
  panelClassName?: string;
}

/**
 * Header pill that opens a small popover. The panel is rendered in a portal with fixed positioning,
 * because the header row scrolls horizontally on phones and would clip a normal absolute popover.
 */
export const HeaderPopover: React.FC<HeaderPopoverProps> = ({ label, title, buttonClassName = '', trigger, children, panelClassName = '' }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; right: number }>({ top: 56, right: 8 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);

  const place = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    setPos({ top: Math.round(r.bottom + 8), right: Math.max(8, Math.round(window.innerWidth - r.right)) });
  }, []);

  useEffect(() => {
    if (!open) return;
    place();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={label}
        title={title ?? label}
        className={`inline-flex items-center justify-center gap-2 h-10 px-2.5 rounded-lg border bg-raised text-fg-soft hover:text-fg hover:bg-raised-hover transition-colors duration-500 ${
          open ? 'border-accent' : 'border-line-strong'
        } ${buttonClassName}`}
      >
        {trigger(open)}
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            style={{ top: pos.top, right: pos.right, maxWidth: 'calc(100vw - 16px)' }}
            className={`fixed z-[70] rounded-xl border border-line-strong bg-panel/95 backdrop-blur-xl shadow-2xl p-2 text-fg ${panelClassName}`}
          >
            {children(close)}
          </div>,
          document.body
        )}
    </>
  );
};
