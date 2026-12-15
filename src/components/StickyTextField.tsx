import { t } from '../i18n';
import React, { useLayoutEffect, useRef } from 'react';
import type { StickyListStyle } from '../types/design';

interface StickyTextFieldProps {
  field: 'title' | 'body';
  lines: string[];
  listStyle?: StickyListStyle;
  editing: boolean;
  className: string;
  style: React.CSSProperties;
  onChange: (lines: string[]) => void;
  onFinish: () => void;
  onFormat: (style: 'bold' | 'italic') => void;
}

function readLines(root: HTMLElement): string[] {
  if (!root.childNodes.length) return [''];
  return Array.from(root.childNodes, node => {
    if (!(node instanceof HTMLElement)) return node.textContent || '';
    // Chrome uses a final <br> to hold the caret in an empty line.
    const text = node.innerText;
    return node.lastChild?.nodeName === 'BR' ? text.replace(/\n$/, '') : text;
  });
}

/** Keep the actual text and list markers in place while the browser owns the caret. */
export function StickyTextField({ field, lines, listStyle = 'none', editing, className, style, onChange, onFinish, onFormat }: StickyTextFieldProps) {
  const ref = useRef<HTMLElement | null>(null);
  const rendered = useRef<string[]>([]);
  const Tag = listStyle === 'bullet' ? 'ul' : listStyle === 'number' ? 'ol' : 'div';

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const text = lines.length ? lines : [''];
    if (root.hasChildNodes() && text.length === rendered.current.length && text.every((line, i) => line === rendered.current[i])) return;
    rendered.current = text;
    root.replaceChildren(...text.map(line => {
      const row = document.createElement(Tag === 'div' ? 'div' : 'li');
      if (line) row.textContent = line;
      else row.append(document.createElement('br'));
      return row;
    }));
  }, [Tag, lines]);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !editing) return;
    root.focus({ preventScroll: true });
    const row = root.lastElementChild || root;
    const range = document.createRange();
    range.selectNodeContents(row);
    range.collapse(row.lastChild?.nodeName === 'BR');
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, [Tag, editing]);

  return <Tag ref={(node: HTMLElement | null) => { ref.current = node; }} data-sticky-field={field}
    role={editing ? 'textbox' : undefined} aria-label={editing ? (field === 'title' ? t("Edit note title") : t("Edit note text")) : undefined}
    aria-multiline={editing || undefined} contentEditable={editing} suppressContentEditableWarning
    className={`m-0 outline-none whitespace-pre-wrap break-words ${editing ? 'select-text cursor-text' : ''} ${className}`} style={style}
    onBlur={() => { if (editing) onFinish(); }}
    onInput={event => {
      if (!editing) return;
      rendered.current = readLines(event.currentTarget);
      onChange(rendered.current);
    }}
    onPaste={event => {
      if (!editing) return;
      event.preventDefault();
      document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
    }}
    onDrop={event => { if (editing) event.preventDefault(); }}
    onKeyDown={event => {
      if (!editing || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && (key === 'b' || key === 'i')) {
        event.preventDefault();
        onFormat(key === 'b' ? 'bold' : 'italic');
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.blur();
      }
    }} />;
}
