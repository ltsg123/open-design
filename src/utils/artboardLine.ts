import type { CanvasShapeItem, ArtboardLineSelection } from '../types/design';
import { lineDashes } from './freehand';
import { lineInkGeometry, linePlacement } from './lineGeometry';

export function artboardLineGeometry(shape: CanvasShapeItem) {
  const { start, end, heads } = lineInkGeometry(shape);
  return { x: shape.x, y: shape.y, width: shape.width, height: shape.height, start, end, heads };
}

/** Shared by authored SVG insertion and the sandbox's live endpoint edits. Keep self-contained. */
export function setArtboardLineGeometry(svg: SVGSVGElement, line: ReturnType<typeof artboardLineGeometry>) {
  const ns = 'http://www.w3.org/2000/svg';
  svg.setAttribute('width', String(line.width));
  svg.setAttribute('height', String(line.height));
  svg.setAttribute('viewBox', `0 0 ${line.width} ${line.height}`);
  Object.assign(svg.style, { left: line.x + 'px', top: line.y + 'px', width: line.width + 'px', height: line.height + 'px' });
  const shaft = svg.querySelector<SVGPathElement>('path[data-line-shaft]')!;
  shaft.setAttribute('d', `M ${line.start.x} ${line.start.y} L ${line.end.x} ${line.end.y}`);
  shaft.setAttribute('stroke-linecap', line.heads.length ? 'butt' : 'round');
  svg.querySelectorAll('[data-line-cap]').forEach(cap => cap.remove());
  for (const head of line.heads) {
    const cap = document.createElementNS(ns, head.style === 'filled' ? 'polygon' : 'polyline');
    cap.setAttribute('data-line-cap', '');
    cap.setAttribute('points', head.points.map(p => `${p.x},${p.y}`).join(' '));
    if (head.style === 'filled') {
      cap.setAttribute('fill', svg.style.stroke);
      cap.setAttribute('stroke', 'none');
    } else cap.setAttribute('stroke-linecap', 'round');
    svg.append(cap);
  }
}

/** Insert the drawn SVG without reserializing the artboard's authored HTML or scripts. */
export function appendArtboardLine(html: string, shape: CanvasShapeItem): string {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.id = shape.id;
  svg.setAttribute('xmlns', ns);
  svg.setAttribute('data-dc-line', shape.kind);
  if (shape.startCap) svg.dataset.dcStartCap = shape.startCap;
  if (shape.endCap) svg.dataset.dcEndCap = shape.endCap;
  svg.setAttribute('preserveAspectRatio', 'none');
  Object.assign(svg.style, { position: 'absolute', overflow: 'visible', fill: 'none', stroke: shape.stroke,
    strokeWidth: String(shape.strokeWidth), strokeLinejoin: 'round', opacity: shape.opacity === undefined ? '' : String(shape.opacity) });
  const shaft = document.createElementNS(ns, 'path');
  shaft.setAttribute('data-line-shaft', '');
  const dash = lineDashes(shape.borderStyle, shape.strokeWidth);
  if (dash) shaft.setAttribute('stroke-dasharray', dash);
  svg.append(shaft);
  setArtboardLineGeometry(svg, artboardLineGeometry(shape));
  const closingTags = /(?:<\/body\s*>\s*)?(?:<\/html\s*>\s*)?$/i;
  return html.replace(closingTags, ending => svg.outerHTML + ending);
}

export function reshapeArtboardLine(line: ArtboardLineSelection, endpoint: 'start' | 'end', dx: number, dy: number) {
  const inverse = new DOMMatrix(line.matrix).inverse();
  const local = (point: { x: number; y: number }, move: boolean) => {
    const p = new DOMPoint(point.x + (move ? dx : 0), point.y + (move ? dy : 0)).matrixTransform(inverse);
    return { x: line.left + p.x * line.scaleX, y: line.top + p.y * line.scaleY };
  };
  const shape: CanvasShapeItem = { ...linePlacement(local(line.start, endpoint === 'start'), local(line.end, endpoint === 'end')),
    id: '', kind: line.kind, stroke: '', fill: '', strokeWidth: line.strokeWidth, startCap: line.startCap, endCap: line.endCap };
  return artboardLineGeometry(shape);
}
