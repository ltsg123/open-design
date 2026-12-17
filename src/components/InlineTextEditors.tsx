import { t } from '../i18n';
import React, { useEffect, useRef } from 'react';

/** Keep unfinished names in the input, including any IME preedit text. Only blur commits. */
export function RenameInput({ name, label, onFinish, className, autoFocus = true }: {
  name: string;
  label: string;
  onFinish: (next?: string) => void;
  className: string;
  autoFocus?: boolean;
}) {
  const cancelled = useRef(false);
  return <input type="text" data-canvas-rename="" aria-label={label} autoFocus={autoFocus}
    defaultValue={name} className={className}
    onPointerDown={e => e.stopPropagation()}
    onFocus={e => { cancelled.current = false; e.currentTarget.select(); }}
    onBlur={e => {
      const next = e.currentTarget.value.trim();
      if (cancelled.current || !next || next === name) {
        e.currentTarget.value = name;
        onFinish();
      } else {
        e.currentTarget.value = next;
        onFinish(next);
      }
    }}
    onKeyDown={e => {
      if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      cancelled.current = e.key === 'Escape';
      e.currentTarget.blur();
    }}
  />;
}

interface AutoGrowInlineTextareaProps {
  value: string;
  onChange: (next: string) => void;
  onCommit?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
  selectAllOnFocus?: boolean;
  singleLineEnterCommits?: boolean;
  fitContent?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Seamless borderless transparent auto-growing textarea using the CSS grid mirror technique.
 * Guarantees 100% visual identity between view and edit states, zero scrollbars,
 * full multi-line Enter support, and native Chinese IME composition with zero cursor jumps.
 */
export const AutoGrowInlineTextarea: React.FC<AutoGrowInlineTextareaProps> = ({
  value,
  onChange,
  onCommit,
  placeholder,
  autoFocus = false,
  selectAllOnFocus = false,
  singleLineEnterCommits = false,
  fitContent = false,
  className = '',
  style,
}) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!autoFocus || !ref.current) return;
    const el = ref.current;
    el.focus();
    if (selectAllOnFocus) {
      el.select();
    } else {
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }
  }, [autoFocus, selectAllOnFocus]);

  return (
    <div className={fitContent ? 'relative grid w-max' : 'grid w-full'} style={{ gridTemplateColumns: fitContent ? 'max-content' : 'minmax(0, 1fr)' }}>
      <div
        aria-hidden="true"
        style={{ ...style, gridArea: '1 / 1 / 2 / 2' }}
        className={`invisible pointer-events-none ${fitContent ? 'whitespace-pre min-w-px' : 'whitespace-pre-wrap break-words'} ${className}`}
      >
        {fitContent ? value + '\u200b' : (value || placeholder || ' ') + '\n'}
      </div>
      <textarea
        ref={ref}
        rows={1}
        value={value}
        placeholder={placeholder}
        aria-label={fitContent ? t("Canvas text") : undefined}
        wrap={fitContent ? 'off' : undefined}
        style={{ ...style, gridArea: '1 / 1 / 2 / 2' }}
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => onCommit?.()}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            ref.current?.blur();
            return;
          }
          if (singleLineEnterCommits && e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            ref.current?.blur();
          }
        }}
        className={`w-full h-full bg-transparent border-0 outline-none resize-none overflow-hidden p-0 m-0 ${fitContent ? 'absolute inset-0 whitespace-pre' : 'whitespace-pre-wrap break-words'} ${className}`}
      />
    </div>
  );
};
