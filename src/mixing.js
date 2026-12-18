import { mixingComparisons } from './color.js';
import './mixing.css';

const icon = path => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const corners = ['bottom-right', 'bottom-left', 'top-left', 'top-right'];

function comparisonMarkup(sample) {
  const rows = mixingComparisons(sample);
  return rows.map(({ name, left, right, colors }) => `
    <div class="mix-row">
      <div class="mix-labels"><span>${left}</span><strong>${name}</strong><span>${right}</span></div>
      <div class="mix-strip">${colors.map((hex, i) => hex
        ? `<span style="background:${hex}" role="img" aria-label="${[left, 'Target', right][i]} ${hex}"></span>`
        : '<span>At limit</span>').join('')}</div>
    </div>`).join('') + (rows.length === 1
    ? '<p>Neutral sample. Only value varies.</p>'
    : '<p>Target in the center. Screen limits can mute the colors on either side.</p>');
}

export function setupMixing(getSample, compare) {
  const $ = id => document.getElementById(id);
  const pair = document.querySelector('.comparison-pair');
  $('painting-toolbar').insertAdjacentHTML('afterbegin', `
    <div id="mix-tools" hidden>
      <button id="mix-back" class="button">${icon('M15 5l-7 7 7 7')}<span>Pick another</span></button>
      <span id="mix-origin" role="status">${icon('M6 10h12v10H6z M8 10V7a4 4 0 018 0v3')}<span></span></span>
      <button id="mix-light" class="button" aria-label="Check brightness" title="Check brightness">${icon('M16 12a4 4 0 11-8 0 4 4 0 018 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5')}<span>Check brightness</span></button>
    </div>`);
  pair.insertAdjacentHTML('beforeend', `
    <section id="mixing" aria-label="Mixing view" hidden>
      <div id="mix-dock">
        <button id="mix-target" aria-label="Compare pinned color" aria-describedby="mix-help" aria-controls="mix-rows" aria-expanded="false"></button>
        <span class="visually-hidden" id="mix-help">Tap to compare, double-tap to isolate, or drag to a corner.</span>
        <div class="mix-actions">
          <button id="mix-move" title="Move to next corner" aria-label="Move to next corner">${icon('M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3')}</button>
          <button id="mix-compare" aria-controls="mix-rows" aria-expanded="false">Compare</button>
          <button id="mix-expand" title="Isolate color" aria-label="Isolate color">${icon('M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5')}</button>
        </div>
      </div>
      <div id="mix-rows" hidden></div>
      <button id="mix-isolated" hidden><span></span>Hold to see original</button>
      <div id="mix-paper" hidden>
        <div></div>
        <p>Hold white paper beside the screen under your painting light. Adjust your device brightness until the whites look about as bright. This is a visual guide. Lighting and screens affect color.</p>
      </div>
    </section>`);

  const panel = $('mixing'), dock = $('mix-dock'), target = $('mix-target'), isolated = $('mix-isolated');
  let corner = 0, lastTap = 0, drag = null;

  function setCorner(index) {
    corner = index;
    panel.dataset.corner = corners[index];
    $('mix-move').setAttribute('aria-label', `Move to next corner. Currently ${corners[index].replace('-', ' ')}`);
  }
  function showRows(show) {
    $('mix-rows').hidden = !show;
    target.setAttribute('aria-expanded', show);
    $('mix-compare').setAttribute('aria-expanded', show);
    $('mix-compare').textContent = show ? 'Hide' : 'Compare';
  }
  function hold(active) {
    if (active && isolated.hidden) return;
    if (panel.classList.contains('holding') === active) return;
    panel.classList.toggle('holding', active);
    compare(active);
  }
  function view(mode) {
    lastTap = 0;
    const docked = mode === 'dock';
    panel.dataset.view = mode;
    dock.hidden = !docked;
    $('mix-light').hidden = !docked;
    $('mix-back').querySelector('span').textContent = docked ? 'Pick another' : 'Back to swatch';
    isolated.hidden = mode !== 'isolate';
    $('mix-paper').hidden = mode !== 'paper';
    showRows(false);
    (docked ? target : mode === 'isolate' ? isolated : $('mix-back')).focus({ preventScroll: true });
  }
  function setActive(active) {
    document.body.classList.toggle('mixing', active);
    panel.hidden = $('mix-tools').hidden = !active;
    $('dropzone').inert = $('companion').inert = active;
  }
  function close() {
    if (panel.hidden) return;
    hold(false);
    cancelDrag();
    setActive(false);
  }
  function back() {
    if (panel.hidden) return false;
    if (panel.dataset.view !== 'dock') {
      hold(false);
      view('dock');
    } else {
      close();
      $('preview').focus({ preventScroll: true });
    }
    return true;
  }
  $('mix-open').onclick = () => {
    const sample = getSample();
    if (!sample) return;
    panel.style.setProperty('--target', sample.hex);
    $('mix-origin').dataset.source = sample.origin;
    $('mix-origin').querySelector('span').textContent = `Pinned · ${sample.origin === 'Original' ? 'Original photo' : 'Processed study'}`;
    $('mix-rows').innerHTML = comparisonMarkup(sample);
    setCorner(corner);
    setActive(true);
    view('dock');
  };
  $('mix-back').onclick = back;
  $('mix-move').onclick = () => setCorner((corner + 1) % corners.length);
  $('mix-light').onclick = () => view('paper');
  $('mix-expand').onclick = () => view('isolate');
  $('mix-compare').onclick = () => showRows($('mix-rows').hidden);

  target.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    target.setPointerCapture(event.pointerId);
  };
  function cancelDrag() {
    drag = null;
    dock.style.transform = '';
  }
  target.onpointercancel = cancelDrag;
  target.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) > 10) drag.moved = true;
    if (drag.moved) dock.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  target.onpointerup = event => {
    if (drag?.id !== event.pointerId) return;
    dock.style.transform = '';
    if (!drag.moved) { drag = null; return; }
    drag.id = null;
    const rect = panel.getBoundingClientRect();
    const top = event.clientY < rect.top + rect.height / 2;
    const left = event.clientX < rect.left + rect.width / 2;
    setCorner(top ? (left ? 2 : 3) : (left ? 1 : 0));
    lastTap = 0;
  };
  target.onclick = event => {
    if (event.detail && drag?.moved) return;
    if (event.detail && lastTap && event.timeStamp - lastTap < 350) {
      view('isolate');
      return;
    }
    lastTap = event.detail ? event.timeStamp : 0;
    showRows($('mix-rows').hidden);
  };
  isolated.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    isolated.setPointerCapture(event.pointerId);
    hold(true);
  };
  isolated.onkeydown = event => {
    if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); hold(true); }
  };
  isolated.onkeyup = event => { if (event.key === ' ' || event.key === 'Enter') hold(false); };
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
    isolated.addEventListener(name, () => hold(false));
  }
  window.addEventListener('blur', () => { cancelDrag(); hold(false); });
  return { close, back };
}
