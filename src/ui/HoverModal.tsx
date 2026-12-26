import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface HoverModalProps {
  /** Single Japanese kanji seal rendered in the crimson hanko stamp */
  seal: string;
  /** Display heading rendered in Instrument Serif */
  title: string;
  /** Short one-line plain-English helper subtitle */
  subtitle: string;
  /** Modal max width utility, e.g. "max-w-3xl" */
  maxWidthClass?: string;
  /** Optional header action rendered beside the close button */
  headerRight?: ReactNode;
  /** Optional footer bar anchored below scrolling body */
  footer?: ReactNode;
  /** Close handler invoked on ×, backdrop click, or Escape */
  onClose: () => void;
  /** Scrollable or two-column modal content */
  children: ReactNode;
  /** Optional accessible label */
  ariaLabel?: string;
  /** Optional extra class on body wrapper */
  bodyClassName?: string;
}

/**
 * Centered hovering lacquer modal over the live 3D alley.
 * Includes click-outside dismiss, Escape key handler, focus management,
 * brass corner L-brackets, crimson hanko seal, and snappy spring pop-in.
 */
export function HoverModal({
  seal,
  title,
  subtitle,
  maxWidthClass = 'max-w-3xl',
  headerRight,
  footer,
  onClose,
  children,
  ariaLabel,
  bodyClassName = 'p-4 sm:p-5 overflow-y-auto flex-1 min-h-0',
}: HoverModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    containerRef.current?.focus({ preventScroll: true });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-2.5 sm:p-5 pointer-events-auto bg-black/58 animate-backdrop-fade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={containerRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel ?? title}
        className={`relative w-full ${maxWidthClass} max-h-[min(84dvh,640px)] lacquer-modal rounded-2xl flex flex-col overflow-hidden outline-none animate-modal-pop`}
      >
        {/* Glowing vermilion-amber top rim */}
        <div className="h-[2.5px] w-full lacquer-accent-bar shrink-0" />

        {/* Subtle brass corner L-brackets */}
        <span className="pointer-events-none absolute top-2.5 left-2.5 w-3 h-3 border-t-[1.5px] border-l-[1.5px] border-[#ffb460]/55 rounded-tl-[2px]" />
        <span className="pointer-events-none absolute top-2.5 right-2.5 w-3 h-3 border-t-[1.5px] border-r-[1.5px] border-[#ffb460]/55 rounded-tr-[2px]" />
        <span className="pointer-events-none absolute bottom-2.5 left-2.5 w-3 h-3 border-b-[1.5px] border-l-[1.5px] border-[#ffb460]/45 rounded-bl-[2px]" />
        <span className="pointer-events-none absolute bottom-2.5 right-2.5 w-3 h-3 border-b-[1.5px] border-r-[1.5px] border-[#ffb460]/45 rounded-br-[2px]" />

        {/* Header */}
        <div className="relative z-10 px-4 sm:px-5 py-3 border-b border-[#ffb460]/15 flex items-center justify-between gap-3 shrink-0 bg-gradient-to-b from-[#ffb460]/[0.06] to-transparent">
          <div className="flex items-center gap-3 min-w-0">
            <div className="hanko-seal" aria-hidden="true">
              {seal}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[1.75rem] leading-[1.08] tracking-wide text-[#faf3e6] truncate">
                {title}
              </h2>
              <p className="text-xs text-[#cec0ae] mt-0.5 truncate">{subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerRight}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close panel"
              title="Close (Esc)"
              className="w-8 h-8 rounded-full flex items-center justify-center bg-[#f6efe4]/[0.06] hover:bg-[#d9463c]/30 border border-[#ffb460]/25 hover:border-[#ff8a80]/60 text-[#e8dccb] hover:text-white transition cursor-pointer active:scale-95"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className={`relative z-10 ${bodyClassName}`}>{children}</div>

        {/* Optional Footer */}
        {footer && (
          <div className="relative z-10 px-4 sm:px-5 py-3 border-t border-[#ffb460]/15 bg-[#0a0709]/65 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
