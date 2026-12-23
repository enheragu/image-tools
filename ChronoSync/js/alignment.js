/**
 * alignment.js — Where each photo falls on the reference photo. py/align.py finds it, in workers with Python (Pyodide),
 * on small copies: the photos themselves never enter them.
 */
window.ChronoSyncAlignment = (() => {
  'use strict';

  const WORKERS = 2;        // each one is a whole Python, with hundreds of MB
  const COPY_SIDE = 900;    // px, the longest side of every copy, so that photos of different cameras compare well

  let engine = null;
  let isLoaded = false;

  /** Load Python. It takes a while, so the page asks for it as soon as there is a photo. */
  function load() {
    if (!engine) {
      engine = start();
      engine.catch(() => { engine = null; });   // so that it can be tried again
    }
    return engine;
  }

  async function start() {
    const runtime = window.PyodideRuntime.create({
      packages: ['numpy', 'pillow', 'scikit-image'],
      pythonCode: await window.PyodideRuntime.read('py/align.py'),
      workers: WORKERS,
    });
    await runtime.ready();
    isLoaded = true;
    return runtime;
  }

  const scaleOf = (image) => COPY_SIDE / Math.max(image.width, image.height);

  /** Small copy of an image, as a JPEG in base64. */
  function copy(image) {
    const scale = scaleOf(image);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.9);
  }

  /**
   * Match some images with the reference, which can be one of them. As each one is ready it calls
   * onMatch(index, { matrix, points, allPoints, error }), with everything in pixels of the reference at its full size:
   *   matrix      — the warp of the image, in the order of ctx.transform()
   *   points      — what both images have in common (in the reference, all that it has to offer)
   *   allPoints   — everything found in the image
   *   error       — why it has no warp: then `matrix` leaves the image as it is
   */
  async function match(reference, images, onMatch) {
    const runtime = await load();
    const scale = scaleOf(reference);
    const enlarge = (points) => points.map(([x, y]) => [x / scale, y / scale]);
    const referenceCopy = copy(reference);

    await Promise.all(images.map(async (image, index) => {
      const payload = { ref_b64: referenceCopy };
      if (image !== reference) payload.img_b64 = copy(image);
      const result = JSON.parse(await runtime.call('align', JSON.stringify(payload)));
      const [[a, c, x], [b, d, y]] = result.matrix;
      const ratio = result.error ? 1 : scaleOf(image) / scale;
      console.debug('[ChronoSync]', index, result.error || 'aligned', result.debug || '');
      onMatch(index, {
        matrix: [a * ratio, b * ratio, c * ratio, d * ratio, x / scale, y / scale],
        points: enlarge(result.kp_ref),
        allPoints: enlarge(result.kp_all),
        error: result.error,
      });
    }));
  }

  return { load, isLoaded: () => isLoaded, match };
})();
