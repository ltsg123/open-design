import React, { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArtboardThumb } from '../../src/components/ArtboardThumb';
import { ElementScaleControl, ElementSelectionBounds } from '../../src/components/ElementScaleControl';

const artboard = `<body style="margin:0;padding:80px">
  <div id="root-content"><h1 id="target" style="width:200px;height:60px;margin:0">Scale me</h1>
  <h2 id="relative" style="position:relative;left:40px;top:20px;width:170px;height:48px;margin:0">Relative</h2>
  <h1 id="positioned" style="position:absolute;left:360px;top:210px;width:180px;height:55px;margin:0">Absolute</h1></div>
</body>`;
const zoom = 0.75;

function Fixture() {
  const commands = useRef(null);
  const [element, setElement] = useState(null);
  const direct = location.search === '?direct';
  const [changes, setChanges] = useState(0);
  const [selectionCount, setSelectionCount] = useState(0);
  const [menu, setMenu] = useState(false);
  return <div style={{ position: 'relative', width: 800, height: 500, transformOrigin: '0 0', transform: `scale(${zoom})` }}>
    <ArtboardThumb width={800} height={500} html={artboard} mode="inspect" actionsRef={commands}
      onDomTreeChange={() => { if (!direct) commands.current?.selectBySelector('#target'); }}
      onHtmlEdited={() => setChanges(n => n + 1)} onSelectInnerElement={next => { setElement(next); setSelectionCount(n => n + 1); }} />
    {direct && <output hidden data-changes={changes} data-element-menu={menu} data-selector={element?.selector} data-editing={element?.editingText} data-selection-count={selectionCount}>{JSON.stringify(element?.rect)}</output>}
    {direct && element && <ElementSelectionBounds rect={element.rect} zoom={zoom}
      onElementMenu={() => setMenu(true)} />}
    {!direct && element && <ElementScaleControl rect={element.rect} zoom={zoom}
      onScale={(pct, phase, offset) => commands.current.scaleSelected(pct, phase, offset)}
      onClose={() => setElement(null)} />}
  </div>;
}

createRoot(document.getElementById('root')).render(<Fixture />);
