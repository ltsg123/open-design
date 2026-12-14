import type { CanvasShapeItem } from '../types/design';
import { lineDashes } from '../utils/freehand';
import { lineInkGeometry } from '../utils/lineGeometry';

export function LineStroke({ shape, ink }: { shape: CanvasShapeItem; ink: ReturnType<typeof lineInkGeometry> }) {
  return <>
    <line data-line-shaft="" x1={ink.start.x} y1={ink.start.y} x2={ink.end.x} y2={ink.end.y}
      stroke={shape.stroke} strokeWidth={shape.strokeWidth} strokeLinecap={ink.heads.length ? 'butt' : 'round'}
      strokeDasharray={lineDashes(shape.borderStyle, shape.strokeWidth)} />
    {ink.heads.map((head, index) => {
      const points = head.points.map(p => p.x + ',' + p.y).join(' ');
      return head.style === 'filled' ? <polygon key={index} points={points} fill={shape.stroke} />
        : <polyline key={index} points={points} fill="none" stroke={shape.stroke} strokeWidth={shape.strokeWidth}
            strokeLinejoin="round" strokeLinecap="round" />;
    })}
  </>;
}
