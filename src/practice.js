import './practice.css';
import { journalStore } from './storage.js';

const $ = id => document.getElementById(id);
const ownPhoto = {
  intention: 'Which two large shapes show where the light comes from?',
  tip: 'Squint. Separate light from shadow before you paint the small shapes.',
  teacher: 'Ben Fenske',
};

function guide(start) {
  const minute = Math.floor((Date.now() - start) / 60000);
  if (minute >= 30) return '30 minutes · Finish when ready';
  const phase = minute < 3 ? 'Look first' : minute < 13 ? 'Block in the big shapes' : minute < 27 ? 'Compare colors' : 'Step back';
  return `${phase} · ${30 - minute} min left`;
}

async function catalog(signal) {
  // Static deployments have no private collection. Do not probe a public host.
  if (location.port !== '4174' && !location.hostname.endsWith('.ts.net')) return [];
  const response = await fetch('./practice/available.json', { signal });
  if (!response.ok) throw new Error('Collection unavailable');
  return response.json();
}

// Keep a small comparison, not a full camera original or its location metadata.
function journalPhoto(image) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return jpeg(canvas);
}

function jpeg(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not save image')), 'image/jpeg', 0.9));
}

export function setupPractice(app) {
  const dialog = document.createElement('dialog');
  dialog.id = 'practice';
  dialog.setAttribute('aria-labelledby', 'practice-heading');
  dialog.innerHTML = `
    <div class="practice-row"><h2 id="practice-heading">Practice</h2><button class="button" id="practice-close">Close</button></div>
    <p id="practice-message" role="status"></p>
    <section id="practice-plan">
      <div class="practice-row"><span id="practice-progress"></span><button class="text-button" id="show-journal">Journal</button></div>
      <div class="practice-layout">
        <div class="practice-preview"><img id="card-image" hidden alt="Reference preview"><button class="button" id="pick-reference">Choose reference</button></div>
        <div class="practice-copy">
          <select id="card-list" aria-label="Reference" hidden></select>
          <input type="file" id="practice-files" hidden accept="image/*" multiple>
          <label for="intention">What will you study?</label>
          <textarea id="intention" rows="3" maxlength="240"></textarea>
          <p id="practice-tip"></p><p id="last-lesson" hidden></p>
          <button class="button primary" id="practice-start" disabled>Start 30 min · 5 × 7</button>
        </div>
      </div>
    </section>
    <section id="practice-review" hidden>
      <p id="review-intention"></p>
      <div class="practice-pair"><canvas id="review-reference" aria-label="Framed reference"></canvas><img id="review-photo" alt="Your painting" hidden></div>
      <div class="practice-row"><button class="button" id="pick-painting">Add painting photo</button><button class="text-button" id="remove-painting" hidden>Remove photo</button></div>
      <input id="painting-file" type="file" accept="image/*" hidden>
      <label for="lesson">What will you remember next time?</label><textarea id="lesson" maxlength="500" rows="2"></textarea>
      <p>Save the framed reference, your note and any painting photo in this browser only.</p>
      <div class="practice-row"><button class="text-button" id="discard-practice">End without saving</button><button class="button primary" id="save-practice">Save to journal</button></div>
    </section>
    <section id="practice-journal" hidden><button class="text-button" id="back-to-plan">Choose a study</button><div id="entries"></div></section>`;
  document.body.append(dialog);
  const bar = $('practice-guide');
  bar.innerHTML = `<div><span id="practice-time"></span><p id="practice-question"></p></div><button id="finish-practice" class="button primary">Finish</button>`;
  let session, timer, request, previewURL, photoURL;
  let cards = [], entries = [];
  const localCards = [], journalURLs = [];

  function clearImages() {
    if (previewURL) URL.revokeObjectURL(previewURL);
    previewURL = null;
    $('card-image').removeAttribute('src');
    $('entries').replaceChildren();
    for (const url of journalURLs) URL.revokeObjectURL(url);
    journalURLs.length = 0;
  }
  function clearPhoto() {
    if (photoURL) URL.revokeObjectURL(photoURL);
    photoURL = null;
    $('review-photo').removeAttribute('src');
    $('review-photo').hidden = $('remove-painting').hidden = true;
    $('save-practice').disabled = false;
  }
  function stop() {
    clearInterval(timer);
    session = null;
    bar.hidden = true;
    clearPhoto();
    $('lesson').value = '';
  }
  function show(view, heading) {
    for (const name of ['plan', 'review', 'journal']) $(`practice-${name}`).hidden = name !== view;
    $('practice-heading').textContent = heading;
    $('practice-message').textContent = '';
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  $('practice-close').onclick = () => dialog.close();
  dialog.onclose = () => {
    if (dialog.open) return;
    request?.abort();
    clearImages();
    cards = []; entries = [];
    $('review-reference').width = 0;
  };

  function studied(card) {
    return entries.some(entry => entry.title === card.title && entry.artist === card.artist);
  }
  function chooseCard(index) {
    clearImages();
    request?.abort();
    request = new AbortController();
    const { signal } = request;
    const card = cards[index];
    $('card-list').selectedIndex = index;
    $('card-list').hidden = !card;
    $('practice-start').disabled = true;
    $('card-image').hidden = true;
    $('intention').value = (card ?? ownPhoto).intention;
    const { tip, teacher, url } = card?.book && !studied(card) ? card.book : card ?? ownPhoto;
    const credit = document.createElement(url ? 'a' : 'span');
    credit.textContent = teacher;
    if (url) { credit.href = url; credit.target = '_blank'; credit.rel = 'noopener noreferrer'; }
    $('practice-tip').replaceChildren(credit, ` · ${tip}`);
    $('pick-reference').textContent = card ? 'Use another photo' : 'Choose reference';
    if (!card) return;
    $('practice-message').textContent = '';
    const image = $('card-image');
    async function preview() {
      if (!card.file) {
        const response = await fetch(`./practice/${card.index}`, { signal });
        if (!response.ok) throw new Error('Missing reference');
        const blob = await response.blob();
        card.file = new File([blob], card.title, { type: blob.type });
      }
      if (signal.aborted) return;
      previewURL = URL.createObjectURL(card.file);
      image.src = previewURL;
      await image.decode();
      if (signal.aborted) return;
      image.hidden = false;
      $('practice-start').disabled = false;
    }
    preview().catch(() => {
      if (!signal.aborted) $('practice-message').textContent = 'Still could not open this reference. Choose another image.';
    });
  }
  function options(index) {
    $('card-list').replaceChildren(...cards.map(card => new Option(card.artist ? `${card.artist} · ${card.title}` : card.title)));
    chooseCard(index);
  }
  function plan() {
    show('plan', 'Practice');
    const monday = new Date();
    monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    monday.setHours(0, 0, 0, 0);
    const count = entries.filter(entry => entry.created >= monday.getTime()).length;
    $('practice-progress').textContent = `${count} this week · ${entries.length} total`;
    const last = entries.find(entry => entry.note);
    $('last-lesson').hidden = !last;
    if (last) $('last-lesson').textContent = `Your reminder · ${last.note}`;
    const next = cards.findIndex(card => !studied(card));
    const previous = cards.findIndex(card => card.title === entries[0]?.title && card.artist === entries[0]?.artist);
    options(next < 0 && cards.length ? (previous + 1) % cards.length : Math.max(0, next));
  }
  async function openPractice() {
    if (session) return review();
    show('plan', 'Practice');
    $('practice-plan').hidden = true;
    $('practice-message').textContent = 'Opening practice…';
    request = new AbortController();
    const { signal } = request;
    const [library, journal] = await Promise.allSettled([catalog(signal), journalStore('list')]);
    if (signal.aborted) return;
    cards = (library.value ?? []).map((card, index) => ({ ...card, index })).concat(localCards);
    entries = (journal.value ?? []).sort((a, b) => b.created - a.created);
    const file = app.currentFile();
    if (file && !cards.some(card => card.title === file.name)) cards.push({ ...ownPhoto, file, title: file.name || 'Open photo' });
    plan();
    if (library.status === 'rejected') $('practice-message').textContent = 'The collection is offline. Choose a photo from this device.';
    if (journal.status === 'rejected') $('practice-message').textContent = 'This browser cannot open the journal. You can still paint.';
  }
  document.querySelectorAll('.practice-open').forEach(button => button.onclick = openPractice);
  $('card-list').onchange = event => chooseCard(event.target.selectedIndex);
  $('pick-reference').onclick = () => $('practice-files').click();
  $('practice-files').onchange = event => {
    const files = Array.from(event.target.files);
    if (!files.length) return;
    const first = cards.length;
    for (const file of files) {
      const card = { ...ownPhoto, file, title: file.name };
      cards.push(card); localCards.push(card);
    }
    event.target.value = '';
    options(first);
  };
  $('practice-start').onclick = async () => {
    const card = cards[$('card-list').selectedIndex];
    const intention = $('intention').value.trim() || card.intention;
    const { signal } = request;
    $('practice-start').disabled = true;
    if (!await app.load(card.file, signal)) {
      if (!signal.aborted) $('practice-message').textContent = 'Choose a different reference.';
      return;
    }
    session = { title: card.title, artist: card.artist, intention };
    const start = Date.now();
    const tick = () => { $('practice-time').textContent = guide(start); };
    tick(); timer = setInterval(tick, 60000);
    $('practice-question').textContent = intention;
    bar.hidden = false;
    dialog.close();
    window.scrollTo(0, 0);
  };

  function review() {
    const reference = app.reference();
    const canvas = $('review-reference');
    canvas.width = reference.width; canvas.height = reference.height;
    canvas.getContext('2d').putImageData(reference, 0, 0);
    $('review-intention').textContent = session.intention;
    show('review', 'Compare your study');
  }
  $('finish-practice').onclick = review;
  $('discard-practice').onclick = () => { stop(); dialog.close(); };
  $('pick-painting').onclick = () => $('painting-file').click();
  $('remove-painting').onclick = clearPhoto;
  $('painting-file').onchange = async event => {
    const file = event.target.files[0]; event.target.value = '';
    if (!file) return;
    clearPhoto();
    $('practice-message').textContent = '';
    const image = $('review-photo');
    const url = photoURL = URL.createObjectURL(file);
    image.src = url;
    $('save-practice').disabled = true;
    try {
      await image.decode();
      if (photoURL !== url) return;
      image.hidden = $('remove-painting').hidden = false;
      $('save-practice').disabled = false;
    } catch {
      if (photoURL !== url) return;
      clearPhoto();
      $('practice-message').textContent = 'Still could not open the painting photo. Try a JPG, PNG or WebP file.';
    }
  };
  $('save-practice').onclick = async () => {
    dialog.inert = true;
    dialog.oncancel = event => event.preventDefault();
    try {
      const [reference, photo] = await Promise.all([jpeg($('review-reference')), photoURL ? journalPhoto($('review-photo')) : null]);
      const entry = { ...session, reference, photo, note: $('lesson').value.trim(), id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, created: Date.now() };
      await journalStore('save', entry);
      stop();
      entries = [entry];
      showJournal('Saved to this browser');
      $('back-to-plan').textContent = 'Next study';
    } catch {
      $('practice-message').textContent = 'Still could not save this entry. Make sure this browser has space and allows local storage.';
    } finally { dialog.inert = false; dialog.oncancel = null; }
  };

  function showJournal(heading = 'Journal') {
    request?.abort();
    clearImages();
    show('journal', heading);
    $('back-to-plan').textContent = 'Choose a study';
    $('back-to-plan').onclick = openPractice;
    if (!entries.length) $('entries').textContent = 'Finish a study to save your first entry.';
    for (const entry of entries) {
      const row = document.createElement('article');
      row.innerHTML = '<div class="practice-row"><strong></strong><button class="text-button">Delete</button></div><p></p><div class="practice-pair"></div><p></p>';
      row.querySelector('strong').textContent = [new Date(entry.created).toLocaleDateString(), entry.artist, entry.title].filter(Boolean).join(' · ');
      row.querySelector('p').textContent = entry.intention;
      row.lastChild.textContent = entry.note;
      for (const blob of [entry.reference, entry.photo]) {
        if (!blob) continue;
        const image = new Image();
        image.alt = blob === entry.reference ? 'Reference' : 'Your painting';
        image.loading = 'lazy';
        image.src = URL.createObjectURL(blob);
        journalURLs.push(image.src);
        row.querySelector('.practice-pair').append(image);
      }
      row.querySelector('button').onclick = async () => {
        if (!confirm('Delete this study and its photos from the journal?')) return;
        try {
          await journalStore('delete', entry.id);
          if (!row.isConnected || !dialog.open) return;
          entries = entries.filter(item => item.id !== entry.id);
          showJournal();
        } catch { $('practice-message').textContent = 'Still could not delete this study.'; }
      };
      $('entries').append(row);
    }
  }
  $('show-journal').onclick = () => showJournal();
  return { stop };
}
