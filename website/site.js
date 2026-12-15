const get = id => document.getElementById(id);
const sample = document.querySelector('.canvas');
const handle = get('drag');
const swatches = [...document.querySelectorAll('[data-color]')];
let drag;

function position(value) {
  const percent = Math.round(Math.max(0, Math.min(100, value)));
  const left = 10 + 0.95 * percent;
  get('title-text').setAttribute('x', left + 10);
  handle.style.left = left / 510 * 100 + '%';
  handle.setAttribute('aria-valuenow', percent);
  handle.classList.toggle('moved', percent !== 10);
}
function chooseColor(button) {
  sample.style.setProperty('--field', button.dataset.color);
  swatches.forEach(item => item.setAttribute('aria-pressed', item === button));
}
handle.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  handle.setPointerCapture(event.pointerId);
  drag = { x: event.clientX, value: Number(handle.getAttribute('aria-valuenow')) };
});
handle.addEventListener('pointermove', event => {
  if (!drag || !handle.hasPointerCapture(event.pointerId)) return;
  const range = handle.parentElement.getBoundingClientRect().width * 95 / 510;
  position(drag.value + (event.clientX - drag.x) / range * 100);
});
handle.addEventListener('lostpointercapture', () => { drag = null; });
handle.addEventListener('keydown', event => {
  const value = Number(handle.getAttribute('aria-valuenow'));
  const next = { ArrowLeft: value - 5, ArrowRight: value + 5, Home: 0, End: 100 }[event.key];
  if (typeof next !== 'number') return;
  event.preventDefault();
  position(next);
});
swatches.forEach(button => button.addEventListener('click', () => chooseColor(button)));
get('reset').addEventListener('click', () => {
  position(10);
  chooseColor(swatches[0]);
});

const modal = get('demo');
const video = modal.querySelector('video');
document.querySelector('.watch').addEventListener('click', () => {
  modal.showModal();
  video.play().catch(() => { /* Native controls remain available. */ });
});
get('close').addEventListener('click', () => modal.close());
modal.addEventListener('close', () => video.pause());
modal.addEventListener('click', event => {
  if (event.target !== modal) return;
  const box = modal.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom) modal.close();
});

const tabs = [...document.querySelectorAll('[role="tab"]')];
const statusText = get('status');
function showTab(target) {
  statusText.textContent = '';
  for (const tab of tabs) {
    tab.setAttribute('aria-selected', tab === target);
    tab.tabIndex = tab === target ? 0 : -1;
    get(tab.getAttribute('aria-controls')).hidden = tab !== target;
  }
  target.focus();
}
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => showTab(tab));
  tab.addEventListener('keydown', event => {
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (typeof next !== 'number') return;
    event.preventDefault();
    showTab(tabs[(next + tabs.length) % tabs.length]);
  });
});
document.querySelectorAll('[data-copy]').forEach(button => {
  button.addEventListener('click', async () => {
    const text = get(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(text.textContent);
      statusText.textContent = 'Copied.';
    } catch {
      const range = new Range();
      range.selectNodeContents(text);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      statusText.textContent = 'Text selected. Use Copy.';
      try {
        if (document.execCommand?.('copy')) statusText.textContent = 'Copied.';
      } catch { /* The text stays selected for a manual copy. */ }
    }
  });
});
