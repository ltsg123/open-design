import React, { useState } from 'react';
import {
  AlignHorizontalJustifyStart, AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd,
  AlignVerticalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd,
  AlignHorizontalSpaceBetween, AlignVerticalSpaceBetween,
} from 'lucide-react';
import { t } from '../i18n';
import type { SelectionLayout } from './CanvasMultiSelection';
import { ScreenOverlay } from './ScreenOverlay';

type Axis = 'x' | 'y';
type Alignment = 0 | 0.5 | 1 | 'space';
type Changes = Map<string, { x?: number; y?: number }>;

// Treat a group as one object. If any member is locked, the group stays put.
function movableUnits(layout: SelectionLayout) {
  const groups = new Map<string, SelectionLayout['members']>();
  for (const item of layout.members) {
    const data = item.layer.data;
    const id = data.groupPath?.at(-1) ?? data.id;
    const members = groups.get(id) ?? [];
    members.push(item);
    groups.set(id, members);
  }
  return Array.from(groups.values()).filter(members => !members.some(m => m.layer.data.locked));
}

function arrange(units: ReturnType<typeof movableUnits>, axis: Axis, alignment: Alignment, gap?: number) {
  const start = axis === 'x' ? 'left' : 'top', size = axis === 'x' ? 'width' : 'height';
  const boxes = units.map(members => {
    const min = Math.min(...members.map(m => m.rect[start]));
    const max = Math.max(...members.map(m => m.rect[start] + m.rect[size]));
    return { members, min, max, size: max - min };
  }).sort((a, b) => a.min - b.min);
  const left = boxes[0].min;
  const span = Math.max(...boxes.map(box => box.max)) - left;
  const spacing = gap ?? (span - boxes.reduce((sum, box) => sum + box.size, 0)) / (boxes.length - 1);
  let next = left;
  const changes: Changes = new Map();
  for (const box of boxes) {
    const delta = (alignment === 'space' ? next : left + (span - box.size) * alignment) - box.min;
    next += box.size + spacing;
    if (Math.abs(delta) < .001) continue;
    for (const { layer } of box.members) {
      const value = layer.data[axis] + delta;
      changes.set(layer.data.id, { [axis]: Math.round(value * 1000) / 1000 });
    }
  }
  return changes;
}

export function SelectionArrangement({ layout, apply, rightInset }: { layout: SelectionLayout; rightInset?: number; apply: (changes: Changes) => void }) {
  const [gap, setGap] = useState('');
  const units = movableUnits(layout);
  if (units.length < 2) return null;
  const spacing = gap.trim() ? Number(gap) : undefined;
  const button = (axis: Axis, mode: Alignment, label: string, Icon: typeof AlignHorizontalJustifyStart) => (
    <button type="button" aria-label={label} title={label}
      disabled={mode === 'space' && (spacing === undefined ? units.length < 3 : !Number.isFinite(spacing) || spacing < 0)}
      className="h-7 w-7 inline-grid place-items-center rounded-md hover:bg-[#F3F2EC] disabled:opacity-35 enabled:cursor-pointer"
      onClick={() => {
        const changes = arrange(units, axis, mode, spacing);
        if (changes.size) apply(changes);
      }}><Icon size={15} strokeWidth={1.7} /></button>
  );
  return <ScreenOverlay anchorStyle={{}} placement="bottom" gap={6} rightInset={rightInset}
    className="overflow-auto studio-scroll bg-white text-[#353532] border border-black/10 rounded-xl shadow-md">
    <div role="toolbar" aria-label={t("Arrange selection")} className="flex flex-wrap items-center justify-center gap-1 p-1">
      <div className="flex flex-wrap justify-center">
        {button('x', 0, t("Align left"), AlignHorizontalJustifyStart)}
        {button('x', .5, t("Center horizontally"), AlignHorizontalJustifyCenter)}
        {button('x', 1, t("Align right"), AlignHorizontalJustifyEnd)}
        {button('y', 0, t("Align top"), AlignVerticalJustifyStart)}
        {button('y', .5, t("Center vertically"), AlignVerticalJustifyCenter)}
        {button('y', 1, t("Align bottom"), AlignVerticalJustifyEnd)}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-0.5 border-l border-black/10 pl-1">
        <input type="number" min="0" step="any" value={gap} title={t("Gap in pixels. Leave blank for equal spacing.")}
          aria-label={t("Selection gap (px)")} placeholder={t("Auto")} onChange={e => setGap(e.target.value)}
          className="w-14 h-6 rounded bg-[#F3F3F1] px-1.5 text-[11px] tabular-nums" />
        {button('x', 'space', t("Space horizontally"), AlignHorizontalSpaceBetween)}
        {button('y', 'space', t("Space vertically"), AlignVerticalSpaceBetween)}
      </div>
    </div>
  </ScreenOverlay>;
}
