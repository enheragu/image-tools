/**
 * app.js — HarrisShutter: the light of three photos, each in one colour, added up in one image.
 * On the screen everything is made at a reduced size. Only the file to download has the size of the photos.
 */
(() => {
  'use strict';

  const I18n = window.HarrisShutterI18n;
  const Ui = window.SharedUiCore;
  const $ = (id) => document.getElementById(id);

  /** What each channel gives to red, green, and blue. */
  const CHANNELS = {
    RGB: { R: [1, 0, 0], G: [0, 1, 0], B: [0, 0, 1] },
    CYM: { C: [0, 1, 1], Y: [1, 1, 0], M: [1, 0, 1] },
  };
  /** Example photos of each mode, in media/. */
  const SAMPLES = { RGB: 'RGB', CYM: 'CYM', CUSTOM: 'RGB' };
  const FIRST_COLORS = ['#FF4D4D', '#A66B2F', '#40B56A'];
  const PRESETS = {
    autumn: ['#C65D2E', '#E0A458', '#4B7A52'],
    neon: ['#FF2E93', '#33FFD1', '#8B5CFF'],
    earth: ['#7B5E3B', '#B08E5A', '#4D7A4A'],
  };
  const CARD_WIDTH = 960;
  const VIEWER_WIDTH = 1800;

  const mode = Ui.bindSegmented('mode', setMode);
  const presets = Ui.bindSegmented('presets', usePreset);
  const view = Ui.bindSegmented('view', setView);
  const viewerView = Ui.bindSegmented('viewer-view', setView);
  const edits = Ui.bindRangeSet('output-edits', Ui.createRafScheduler(redrawOutput).schedule);
  const viewer = window.SharedLightbox.create('viewer');
  const status = window.SharedSimStatus.create('status', (key, vars) => I18n.t(key, { ...vars, mode: modeName() }));
  const photos = FIRST_COLORS.map(createPhoto);
  const output = window.SharedImageCard.create({
    canvasId: 'output',
    draw: (canvas, fusion) => put(canvas, ImageAdjust.apply(fusion, edits.get())),
    onExpand: () => openViewer(output),
  });

  // ── Photos ────────────────────────────────────────────────────

  function createPhoto(firstColor, index) {
    const number = index + 1;
    const photo = {
      title: $(`photo-title-${number}`),
      channel: $(`photo-channel-${number}`),
      colorButton: $(`photo-color-${number}`),
      isSample: true,
    };

    photo.color = window.SharedColorPicker.bindButton(photo.colorButton.id, {
      color: firstColor,
      onChange: () => {
        presets.set(null);
        changePhotos();
      },
    });

    photo.card = window.SharedImageCard.create({
      canvasId: `photo-${number}`,
      fileNameId: `photo-name-${number}`,
      dragTarget: $(`photo-card-${number}`),
      draw: (canvas, picture) => drawPhoto(canvas, photo, picture, CARD_WIDTH),
      onLoad: (_picture, _name, origin) => {
        photo.isSample = origin === 'url';
        dropOutput();
      },
      onClear: () => {
        photo.isSample = false;
        dropOutput();
      },
      onExpand: () => openViewer(photo.card),
      onError: (name) => status.show('statusLoadError', { name }, { type: 'error' }),
    });

    photo.channel.addEventListener('change', () => {
      // No two photos in the same channel: the one that had it takes the one that this photo leaves.
      const other = photos.find((one) => one !== photo && one.channel.value === photo.channel.value);
      if (other) setChannel(other, photo.channel.dataset.channel);
      setChannel(photo, photo.channel.value);
      changePhotos();
    });

    return photo;
  }

  function setChannel(photo, channel) {
    photo.channel.value = channel;
    photo.channel.dataset.channel = channel;
  }

  /** What a photo gives to red, green, and blue, from 0 to 1. */
  function contribution(photo) {
    if (mode.get() !== 'CUSTOM') return CHANNELS[mode.get()][photo.channel.value];
    return window.SharedColorPicker.hexToRgb(photo.color.get().color).map((level) => level / 255);
  }

  function drawPhoto(canvas, photo, picture, maxWidth) {
    const { width, height } = fit(picture, maxWidth);
    if (view.get() === 'channel') {
      put(canvas, addUp([{ picture, light: contribution(photo) }], width, height));
      return;
    }
    canvas.width = width;
    canvas.height = height;
    drawAt(canvas.getContext('2d'), picture, width, height);
  }

  // ── Pixels ────────────────────────────────────────────────────

  /** Size of a picture no wider than asked for. */
  function fit({ width, height }, maxWidth) {
    const scale = Math.min(1, maxWidth / width);
    return { width: Math.round(width * scale), height: Math.max(1, Math.round(height * scale)) };
  }

  function drawAt(ctx, picture, width, height) {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(picture, 0, 0, width, height);
  }

  function put(canvas, image) {
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d').putImageData(image, 0, 0);
  }

  /** The luminance of each picture, in its colour, added up in an image of the given size. */
  function addUp(layers, width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const sum = new Float32Array(width * height * 3);

    layers.forEach(({ picture, light: [red, green, blue] }) => {
      ctx.clearRect(0, 0, width, height);
      drawAt(ctx, picture, width, height);
      const pixels = ctx.getImageData(0, 0, width, height).data;
      for (let i = 0, p = 0; i < pixels.length; i += 4, p += 3) {
        const luminance = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
        sum[p] += luminance * red;
        sum[p + 1] += luminance * green;
        sum[p + 2] += luminance * blue;
      }
    });

    const image = new ImageData(width, height);
    for (let i = 0, p = 0; p < sum.length; i += 4, p += 3) {
      image.data[i] = Math.round(sum[p]);
      image.data[i + 1] = Math.round(sum[p + 1]);
      image.data[i + 2] = Math.round(sum[p + 2]);
      image.data[i + 3] = 255;
    }
    return image;
  }

  // ── Output ────────────────────────────────────────────────────

  /** The largest width and height of the three photos: the others are stretched to it. */
  function fullSize() {
    const pictures = photos.map((photo) => photo.card.getBitmap());
    return {
      width: Math.max(...pictures.map((picture) => picture.width)),
      height: Math.max(...pictures.map((picture) => picture.height)),
    };
  }

  function fuse(maxWidth) {
    const { width, height } = fit(fullSize(), maxWidth);
    return addUp(photos.map((photo) => ({ picture: photo.card.getBitmap(), light: contribution(photo) })), width, height);
  }

  function generate() {
    if (!photos.every((photo) => photo.card.hasImage())) {
      status.show('statusNeedImages', null, { type: 'error' });
      return;
    }
    edits.reset();
    output.setImage(fuse(CARD_WIDTH), '');
    setOutputControls(true);
    status.show('statusDone', fullSize(), { type: 'ok' });
  }

  /** The photos, or what is done with them, have changed: the output is no longer theirs. */
  function dropOutput() {
    if (output.hasImage()) output.clear();
    setOutputControls(false);
    status.clear();
  }

  function setOutputControls(isEnabled) {
    edits.setDisabled(!isEnabled);
    $('btn-reset').disabled = !isEnabled;
    $('btn-download').disabled = !isEnabled;
  }

  function redrawOutput() {
    output.redraw();
  }

  function download() {
    status.show('statusSaving', null, { busy: true });
    Ui.afterPaint(async () => {
      try {
        const canvas = document.createElement('canvas');
        put(canvas, ImageAdjust.apply(fuse(Infinity), edits.get()));
        await Ui.downloadCanvas(canvas, `harris-shutter-${mode.get().toLowerCase()}.png`);
        status.show('statusDone', fullSize(), { type: 'ok' });
      } catch (error) {
        console.error('[HarrisShutter]', error);
        status.show('statusSaveError', null, { type: 'error' });
      }
    });
  }

  // ── Viewer ────────────────────────────────────────────────────

  function openViewer(card) {
    const slides = photos.filter((photo) => photo.card.hasImage()).map((photo) => ({
      card: photo.card,
      caption: `${photo.title.textContent} · ${photo.card.getFileName()}`,
      draw: (canvas) => {
        $('viewer-view').classList.remove('hidden');
        drawPhoto(canvas, photo, photo.card.getBitmap(), VIEWER_WIDTH);
      },
    }));
    if (output.hasImage()) {
      slides.push({
        card: output,
        caption: $('output-title').textContent,
        draw: (canvas) => {
          $('viewer-view').classList.add('hidden');
          put(canvas, ImageAdjust.apply(fuse(VIEWER_WIDTH), edits.get()));
        },
      });
    }
    viewer.open(slides, slides.findIndex((slide) => slide.card === card));
  }

  // ── Options ───────────────────────────────────────────────────

  function modeName() {
    return document.querySelector('#mode [aria-pressed="true"]').textContent;
  }

  function setMode() {
    const isCustom = mode.get() === 'CUSTOM';
    $('presets-field').classList.toggle('hidden', !isCustom);
    photos.forEach((photo, index) => {
      photo.channel.classList.toggle('hidden', isCustom);
      photo.colorButton.classList.toggle('hidden', !isCustom);
      if (!isCustom) {
        const names = Object.keys(CHANNELS[mode.get()]);
        photo.channel.replaceChildren(...names.map((name) => new Option(name)));
        setChannel(photo, names[index]);
      }
      const sample = `${SAMPLES[mode.get()][index]}.jpg`;
      if (photo.isSample && photo.card.getFileName() !== sample) photo.card.loadUrl(`media/${sample}`);
    });
    changePhotos();
  }

  function usePreset(name) {
    photos.forEach((photo, index) => photo.color.set(PRESETS[name][index]));
    changePhotos();
  }

  /** The colours of the photos have changed. */
  function changePhotos() {
    if (view.get() === 'channel') redrawPhotos();
    dropOutput();
  }

  function setView(value) {
    view.set(value);
    viewerView.set(value);
    redrawPhotos();
    viewer.redraw();
  }

  function redrawPhotos() {
    photos.forEach((photo) => photo.card.redraw());
  }

  // ── Start ─────────────────────────────────────────────────────

  $('btn-generate').addEventListener('click', generate);
  $('btn-download').addEventListener('click', download);
  $('btn-reset').addEventListener('click', () => {
    edits.reset();
    redrawOutput();
  });

  window.SharedToolPageShell.initToolPage({ toolId: 'HarrisShutter', i18nApi: I18n });
  setMode();
})();
