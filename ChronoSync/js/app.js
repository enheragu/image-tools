/**
 * app.js — ChronoSync: photos of the same place taken at different times, aligned to one of them and put together.
 * alignment.js finds where each photo falls, and collage.js draws the result. On the page the collage is made at a reduced
 * size. Only the file has the size of the photos.
 */
(() => {
  'use strict';

  const I18n = window.ChronoSyncI18n;
  const Ui = window.SharedUiCore;
  const Alignment = window.ChronoSyncAlignment;
  const Collage = window.ChronoSyncCollage;
  const $ = (id) => document.getElementById(id);

  const EXIF_READER = 'https://cdn.jsdelivr.net/npm/exifr@7/dist/full.umd.js';
  // Longest side of each picture of the page, in pixels.
  const THUMBNAIL_SIDE = 480;
  const EDITOR_SIDE = 1000;
  const CARD_SIDE = 1600;
  const VIEWER_SIDE = 2600;

  let photos = [];          // in the order of the collage
  let reference = null;     // the one that the others are aligned to
  let area = null;          // the part of the reference that every photo covers, once they are aligned
  let edited = null;        // the one in the editor
  let dragged = null;
  let isAligning = false;

  const redraw = Ui.createRafScheduler(() => card.redraw()).schedule;
  const layout = Ui.bindSegmented('layout', changeLayout);
  const orientation = Ui.bindSegmented('orientation', changeLayout);
  const pattern = Ui.bindSegmented('pattern', changeLayout);
  const stripes = Ui.bindRangeSet('stripes', Ui.createRafScheduler(changeLayout).schedule);
  const edits = Ui.bindRangeSet('output-edits', redraw);
  const labelSizes = Ui.bindRangeSet('label-options', redraw);
  const photoEdits = Ui.bindRangeSet('photo-edits', changePhotoEdits);
  const viewer = window.SharedLightbox.create('viewer');
  const status = window.SharedSimStatus.create('status', (key, vars) => I18n.t(key, vars));
  const saveStatus = window.SharedSimStatus.create('save-status', (key, vars) => I18n.t(key, vars));

  const labelColor = window.SharedColorPicker.bindButton('label-color', {
    color: '#FFD700',
    opacity: 100,
    onChange: () => {
      photos.forEach((photo) => { photo.label.color = null; });
      redraw();
    },
  });
  const labelBackground = window.SharedColorPicker.bindButton('label-background', {
    color: '#000000',
    opacity: 0,
    onChange: redraw,
  });
  const editorLabelColor = window.SharedColorPicker.bindButton('editor-label-color', {
    color: '#FFD700',
    onChange: (color) => changeLabel(edited, { color }),
  });

  const card = window.SharedImageCard.create({
    canvasId: 'collage',
    draw: (canvas, collage) => Collage.paint(canvas, collage, look()),
    onExpand: () => viewer.open({
      draw: (canvas) => Collage.paint(canvas, compose(VIEWER_SIDE), look()),
      alt: $('collage-title').textContent,
    }),
  });

  // ── Photos ────────────────────────────────────────────────────

  async function addPhotos(files) {
    const unread = [];
    for (const file of files) {
      if (!isAligning) status.show('statusReading', { name: file.name }, { busy: 'background' });
      try {
        photos.push(createPhoto(file.name.replace(/\.[^.]+$/, ''), await readImage(file), await readDate(file)));
      } catch (error) {
        console.warn('[ChronoSync]', file.name, error);
        unread.push(file.name);
      }
    }
    if (photos.length) Alignment.load().catch(() => {});   // aligning tries again, and says what is wrong
    changePhotos();
    if (unread.length) status.show('statusLoadError', { names: unread.join(', ') }, { type: 'error' });
  }

  async function readImage(file) {
    const url = URL.createObjectURL(await window.SharedHeicLoader.toBlob(file));
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } finally {
      URL.revokeObjectURL(url);
    }
    return image;
  }

  /** Day when a photo was taken, as 2026-12-23, or an empty text if the file does not say it. */
  async function readDate(file) {
    try {
      await Ui.loadScript(EXIF_READER);
      const tags = await window.exifr.parse(file, ['DateTimeOriginal', 'CreateDate', 'DateTime']);
      const date = tags.DateTimeOriginal || tags.CreateDate || tags.DateTime;
      return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
        .map((part) => String(part).padStart(2, '0'))
        .join('-');
    } catch {
      return '';
    }
  }

  function createPhoto(name, image, date) {
    const photo = {
      name,
      image,
      match: null,    // where it falls on `match.reference`, from alignment.js
      edits: {},      // adjustments, from the editor
      label: { isShown: date !== '', text: date, color: null, position: null },   // null: as in the label settings
    };
    photo.card = createCard(photo);
    showPhoto(photo);
    showLabel(photo);
    return photo;
  }

  function createCard(photo) {
    const element = $('photo-template').content.firstElementChild.cloneNode(true);
    const find = (selector) => element.querySelector(selector);
    window.SharedI18nCore.applyToDom(I18n.getCopy(), element);
    element.setAttribute('aria-label', photo.name);
    find('.photo-name').textContent = photo.name;
    find('.photo-name').title = photo.name;

    find('canvas').addEventListener('click', () => openEditor(photo));
    find('.photo-edit').addEventListener('click', () => openEditor(photo));
    find('.photo-remove').addEventListener('click', () => removePhoto(photo));
    find('.photo-earlier').addEventListener('click', () => movePhoto(photo, photos.indexOf(photo) - 1));
    find('.photo-later').addEventListener('click', () => movePhoto(photo, photos.indexOf(photo) + 1));
    find('.photo-reference').addEventListener('change', () => {
      reference = photo;
      changePhotos();
    });
    find('.photo-label-switch input').addEventListener('change', (event) => {
      changeLabel(photo, { isShown: event.target.checked });
    });
    find('.photo-label-text').addEventListener('input', (event) => changeLabel(photo, { text: event.target.value }));

    find('.photo-picture').addEventListener('dragstart', (event) => {
      dragged = photo;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', photo.name);
      event.dataTransfer.setDragImage(element, element.offsetWidth / 2, 20);
      element.classList.add('is-dragged');
    });
    find('.photo-picture').addEventListener('dragend', () => {
      dragged = null;
      element.classList.remove('is-dragged');
    });
    element.addEventListener('dragover', (event) => {
      if (!dragged || dragged === photo) return;
      event.preventDefault();
      element.classList.add('is-target');
    });
    element.addEventListener('dragleave', (event) => {
      if (!element.contains(event.relatedTarget)) element.classList.remove('is-target');
    });
    element.addEventListener('drop', (event) => {
      element.classList.remove('is-target');
      if (!dragged) return;
      event.preventDefault();
      movePhoto(dragged, photos.indexOf(photo));
    });
    return element;
  }

  function removePhoto(photo) {
    photo.card.remove();
    photos = photos.filter((one) => one !== photo);
    changePhotos();
  }

  /** Photos keep their alignment when they change places: only the collage is made again. */
  function movePhoto(photo, index) {
    const button = document.activeElement;
    photos.splice(photos.indexOf(photo), 1);
    photos.splice(index, 0, photo);
    changePhotos();
    if (button.disabled) photo.card.querySelector('.photo-head button:enabled').focus();
    else button.focus();
  }

  function isAligned(photo) {
    return photo.match !== null && photo.match.reference === reference;
  }

  /** There are more or fewer photos, or in another order, or with another reference, or they are now aligned. */
  function changePhotos() {
    if (!photos.includes(reference)) reference = photos[0] || null;
    $('photo-grid').prepend(...photos.map((photo) => photo.card));
    photos.forEach((photo, index) => {
      photo.card.querySelector('.photo-reference').checked = photo === reference;
      photo.card.querySelector('.photo-earlier').disabled = index === 0;
      photo.card.querySelector('.photo-later').disabled = index === photos.length - 1;
    });
    $('btn-clear').disabled = photos.length === 0;
    $('btn-align').disabled = photos.length < 2 || isAligning;

    const isReady = photos.length > 1 && photos.every(isAligned);
    $('collage-panel').classList.toggle('hidden', !isReady);
    area = isReady ? Collage.commonArea(photos, reference) : null;
    changeLayout();
    saveStatus.clear();
    showStatus();
  }

  function showStatus() {
    if (isAligning) return;
    if (photos.length < 2) {
      status.show(photos.length ? 'statusOne' : 'statusEmpty');
    } else if (!photos.every(isAligned)) {
      status.show('statusReady', { count: photos.length });
    } else {
      const unmatched = photos.filter((photo) => photo.match.error);
      status.show(unmatched.length ? 'statusSome' : 'statusAligned', {
        count: photos.length,
        total: photos.length,
        done: photos.length - unmatched.length,
        names: unmatched.map((photo) => photo.name).join(', '),
      }, { type: unmatched.length ? 'warn' : 'ok' });
    }
  }

  // ── Alignment ─────────────────────────────────────────────────

  /** Align the photos that are not aligned to the reference: new ones, or without a match in the last try. If they all
      are, align them again. The search has some randomness, and another try can give another result. */
  async function align() {
    const pending = photos.filter((photo) => !isAligned(photo) || photo.match.error);
    const targets = pending.length ? pending : photos;
    const target = reference;
    let done = 0;
    const showProgress = () => {
      const isLoaded = done > 0 || Alignment.isLoaded();
      status.show(isLoaded ? 'statusAligning' : 'statusLoading', { done, total: targets.length }, {
        busy: 'background',
        progress: done / targets.length,
      });
    };

    isAligning = true;
    $('btn-align').disabled = true;
    showProgress();
    let failure = null;
    try {
      await Alignment.load();
      showProgress();
      await Alignment.match(target.image, targets.map((photo) => photo.image), (index, match) => {
        targets[index].match = { ...match, reference: target };
        done += 1;
        showProgress();
      });
    } catch (error) {
      console.error('[ChronoSync]', error);
      failure = error;
    }
    isAligning = false;
    changePhotos();
    if (failure) {
      const message = failure.message.trim().split('\n').pop();   // Python ends with what went wrong
      status.show('statusError', { message }, { type: 'error' });
    }
  }

  // ── Collage ───────────────────────────────────────────────────

  function layoutOptions() {
    const number = (id) => Number($(id).value);
    return {
      layout: layout.get(),
      orientation: orientation.get(),
      columns: number('columns'),
      pattern: pattern.get(),
      bands: number('bands'),
      angle: stripes.get().angle,
      blocksAcross: number('blocks-across'),
      blocksDown: number('blocks-down'),
      sectors: number('sectors'),
      fillGaps: $('fill-gaps').checked,
    };
  }

  function compose(maxSide) {
    return Collage.arrange(photos, $('trim').checked ? area : Collage.wholeArea(reference), layoutOptions(), maxSide);
  }

  function changeLayout() {
    showOptionsInUse();
    if (area) card.setImage(compose(CARD_SIDE));
  }

  /** `data-for` says with which layouts or patterns an option does something. */
  function showOptionsInUse() {
    const inUse = [layout.get()];
    if (layout.get() === 'composite') {
      inUse.push(pattern.get());
      if (!$('trim').checked) inUse.push('gaps');
    }
    document.querySelectorAll('[data-for]').forEach((option) => {
      option.classList.toggle('hidden', !option.dataset.for.split(' ').some((name) => inUse.includes(name)));
    });
  }

  function isPressed(id) {
    return $(id).getAttribute('aria-pressed') === 'true';
  }

  function labelStyle() {
    const text = labelColor.get();
    const background = labelBackground.get();
    return {
      ...labelSizes.get(),
      font: $('label-font').value,
      isBold: isPressed('label-bold'),
      isItalic: isPressed('label-italic'),
      color: text.color,
      opacity: text.opacity,
      background: background.color,
      backgroundOpacity: background.opacity,
      position: $('label-position').value,
    };
  }

  /** What goes over the photos on the page. */
  function look() {
    return {
      edits: edits.get(),
      labels: labelStyle(),
      guides: {
        keypoints: $('guide-keypoints').checked,
        grid: $('guide-grid').checked,
        edges: $('guide-edges').checked,
      },
    };
  }

  function download() {
    saveStatus.show('statusSaving', null, { busy: true });
    Ui.afterPaint(async () => {
      try {
        const canvas = document.createElement('canvas');
        Collage.paint(canvas, compose(Infinity), { ...look(), guides: {} });
        await Ui.downloadCanvas(canvas, 'chronosync-collage.png');
        saveStatus.show('statusSaved', { width: canvas.width, height: canvas.height }, { type: 'ok' });
      } catch (error) {
        console.error('[ChronoSync]', error);
        saveStatus.show('statusSaveError', null, { type: 'error' });
      }
    });
  }

  // ── One photo ─────────────────────────────────────────────────

  function showPhoto(photo) {
    Collage.paintPhoto(photo.card.querySelector('canvas'), photo, THUMBNAIL_SIDE);
  }

  const drawEditor = Ui.createRafScheduler(() => {
    if (edited) Collage.paintPhoto($('editor-canvas'), edited, EDITOR_SIDE, labelStyle());
  }).schedule;

  function openEditor(photo) {
    edited = photo;
    photoEdits.reset();
    photoEdits.set(photo.edits);
    $('editor-title').textContent = photo.name;
    $('editor-previous').disabled = photo === photos[0];
    $('editor-next').disabled = photo === photos.at(-1);
    showLabel(photo);
    drawEditor();
    $('editor').classList.remove('hidden');
  }

  /** The photo goes back to its card, and to the collage, as it has been left in the editor. */
  function leavePhoto() {
    showPhoto(edited);
    changeLayout();
  }

  function editNeighbour(step) {
    leavePhoto();
    openEditor(photos[photos.indexOf(edited) + step]);
  }

  function closeEditor() {
    leavePhoto();
    edited = null;
    $('editor').classList.add('hidden');
  }

  function changePhotoEdits() {
    edited.edits = photoEdits.get();
    drawEditor();
  }

  function changeLabel(photo, changes) {
    Object.assign(photo.label, changes);
    showLabel(photo);
    drawEditor();
    redraw();
  }

  /** The label of a photo can be changed in its card and in the editor. */
  function showLabel(photo) {
    const { isShown, text, color, position } = photo.label;
    photo.card.querySelector('.photo-label-switch input').checked = isShown;
    photo.card.querySelector('.photo-label-text').value = text;
    photo.card.querySelector('.photo-label-text').classList.toggle('hidden', !isShown);
    if (photo !== edited) return;
    $('editor-label-on').checked = isShown;
    $('editor-label-text').value = text;
    $('editor-label-position').value = position || $('label-position').value;
    editorLabelColor.set(color || labelColor.get().color);
  }

  // ── Start ─────────────────────────────────────────────────────

  window.SharedDropZone.bind('photo-drop', addPhotos);
  $('btn-align').addEventListener('click', align);
  $('btn-clear').addEventListener('click', () => {
    photos.forEach((photo) => photo.card.remove());
    photos = [];
    changePhotos();
  });

  ['columns', 'bands', 'blocks-across', 'blocks-down', 'sectors', 'trim', 'fill-gaps'].forEach((id) => {
    $(id).addEventListener('change', changeLayout);
  });
  ['guide-keypoints', 'guide-grid', 'guide-edges', 'label-font'].forEach((id) => {
    $(id).addEventListener('change', redraw);
  });
  ['label-bold', 'label-italic'].forEach((id) => {
    $(id).addEventListener('click', () => {
      $(id).setAttribute('aria-pressed', String(!isPressed(id)));
      redraw();
    });
  });
  $('label-position').addEventListener('change', () => {
    photos.forEach((photo) => { photo.label.position = null; });
    redraw();
  });
  $('btn-reset').addEventListener('click', () => {
    edits.reset();
    redraw();
  });
  $('btn-download').addEventListener('click', download);

  $('editor-close').addEventListener('click', closeEditor);
  $('editor-previous').addEventListener('click', () => editNeighbour(-1));
  $('editor-next').addEventListener('click', () => editNeighbour(1));
  $('editor-reset').addEventListener('click', () => {
    photoEdits.reset();
    changePhotoEdits();
  });
  $('editor-label-on').addEventListener('change', (event) => changeLabel(edited, { isShown: event.target.checked }));
  $('editor-label-text').addEventListener('input', (event) => changeLabel(edited, { text: event.target.value }));
  $('editor-label-position').addEventListener('change', (event) => changeLabel(edited, { position: event.target.value }));

  window.SharedToolPageShell.initToolPage({ toolId: 'ChronoSync', i18nApi: I18n });
  changePhotos();
})();
