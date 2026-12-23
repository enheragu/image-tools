/**
 * collage.js — The photos in one image, once it is known where each one falls on the reference photo.
 *
 * A photo is { image, match: { reference, matrix, points, allPoints }, edits, label: { isShown, text, color, position } },
 * and the reference is one of them. The collage is worked out in pixels of the reference at its full size, and made at the size
 * asked for: small on the page, and whole in the file.
 */
window.ChronoSyncCollage = (() => {
  'use strict';

  const REFERENCE_COLOR = '88 166 255';
  const MATCH_COLOR = '63 185 80';
  const LINE_COLOR = '255 200 50';
  const MAX_LINES = 40;            // more of them hide the photos
  const SEARCH_COLUMNS = 240;      // grid to look for the area that every photo covers
  const MIN_AREA_SIDE = 16;

  function newContext(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext('2d', { willReadFrequently: true });
  }

  function adjust(ctx, edits) {
    if (Object.values(edits).every((value) => value === 0)) return;
    const { width, height } = ctx.canvas;
    ctx.putImageData(window.ImageAdjust.apply(ctx.getImageData(0, 0, width, height), edits), 0, 0);
  }

  // ── Part of the reference photo that goes into the collage ────

  function wholeArea({ image: { width, height } }) {
    return { left: 0, top: 0, width, height };
  }

  /**
   * The largest rectangle that every photo covers, for a collage without black. A warped photo covers a quadrilateral,
   * and the box around it still has black corners: so this looks at the pixels that each photo covers, in a small grid.
   */
  function commonArea(photos, reference) {
    const { width, height } = reference.image;
    const columns = SEARCH_COLUMNS;
    const rows = Math.max(1, Math.round(columns * height / width));
    const columnWidth = width / columns;
    const rowHeight = height / rows;
    const ctx = newContext(columns, rows);
    const isCovered = new Uint8Array(columns * rows).fill(1);

    photos.forEach(({ image, match }) => {
      ctx.resetTransform();
      ctx.clearRect(0, 0, columns, rows);
      ctx.scale(columns / width, rows / height);
      ctx.transform(...match.matrix);
      ctx.drawImage(image, 0, 0);
      const { data } = ctx.getImageData(0, 0, columns, rows);
      for (let i = 0; i < isCovered.length; i += 1) if (data[i * 4 + 3] === 0) isCovered[i] = 0;
    });

    const cells = largestRectangle(isCovered, columns, rows);
    const left = Math.ceil(cells.left * columnWidth);
    const top = Math.ceil(cells.top * rowHeight);
    const area = {
      left,
      top,
      width: Math.floor(cells.right * columnWidth) - left,
      height: Math.floor(cells.bottom * rowHeight) - top,
    };
    return area.width > MIN_AREA_SIDE && area.height > MIN_AREA_SIDE ? area : wholeArea(reference);
  }

  /** The largest rectangle of ones in a grid: the classic method, with the heights of its columns and a stack. */
  function largestRectangle(cells, columns, rows) {
    const heights = new Int32Array(columns);
    let best = { size: 0, left: 0, top: 0, right: columns, bottom: rows };
    for (let row = 0; row < rows; row += 1) {
      for (let x = 0; x < columns; x += 1) heights[x] = cells[row * columns + x] ? heights[x] + 1 : 0;
      const stack = [];
      let x = 0;
      while (x <= columns) {
        const height = x < columns ? heights[x] : 0;
        if (!stack.length || height >= heights[stack.at(-1)]) {
          stack.push(x);
          x += 1;
        } else {
          const lowest = heights[stack.pop()];
          const left = stack.length ? stack.at(-1) + 1 : 0;
          const size = lowest * (x - left);
          if (size > best.size) best = { size, left, top: row - lowest + 1, right: x, bottom: row + 1 };
        }
      }
    }
    return best;
  }

  // ── The photos, one beside the other or mixed ─────────────────

  /** The area of a photo that goes into the collage, warped to the reference and with the adjustments of the photo. */
  function drawTile({ image, match, edits }, area, width, height) {
    const ctx = newContext(width, height);
    const scaleX = width / area.width;
    const scaleY = height / area.height;
    if (scaleX < 1) ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(scaleX, 0, 0, scaleY, -area.left * scaleX, -area.top * scaleY);
    ctx.transform(...match.matrix);
    ctx.drawImage(image, 0, 0);
    ctx.resetTransform();
    adjust(ctx, edits);
    return ctx.canvas;
  }

  function countColumns(photos, { layout, orientation, columns }) {
    if (layout === 'composite') return 1;
    if (layout === 'grid') return Math.min(photos.length, columns);
    const isUpright = photos[0].image.height >= photos[0].image.width;
    const isSideBySide = orientation === 'sidebyside' || (orientation === 'auto' && isUpright);
    return isSideBySide ? photos.length : 1;
  }

  /**
   * The collage without its adjustments, labels, and guides, which `paint` adds: so they can change without doing it
   * again. Its longest side has `maxSide` pixels at most.
   *   options — layout: 'cascade' (orientation: 'auto', 'sidebyside', or 'stacked'), 'grid' (columns), or 'composite'
   *             (the options of `shareOut`, and fillGaps)
   */
  function arrange(photos, area, options, maxSide = Infinity) {
    const columns = countColumns(photos, options);
    const rows = options.layout === 'composite' ? 1 : Math.ceil(photos.length / columns);
    const scale = Math.min(1, maxSide / Math.max(area.width * columns, area.height * rows));
    const width = Math.max(1, Math.round(area.width * scale));
    const height = Math.max(1, Math.round(area.height * scale));
    const drawPhotoTile = (photo) => drawTile(photo, area, width, height);

    if (options.layout === 'composite') {
      const owners = shareOut(options, width, height, photos.length);
      return { photos, width, height, owners, image: mix(photos.map(drawPhotoTile), owners, options.fillGaps) };
    }

    const ctx = newContext(width * columns, height * rows);
    const cells = photos.map((photo, index) => {
      const x = (index % columns) * width;
      const y = Math.floor(index / columns) * height;
      ctx.drawImage(drawPhotoTile(photo), x, y);
      return { photo, x, y };
    });
    return { area, width, height, cells, image: ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height) };
  }

  /**
   * Which photo each pixel of a composite comes from, by its index.
   *   options — pattern: 'stripes' (bands of each photo, and angle in degrees), 'blocks' (blocksAcross, blocksDown), or
   *             'radial' (sectors)
   */
  function shareOut(options, width, height, count) {
    const owners = new Uint8Array(width * height);
    const fill = (ownerAt) => {
      for (let y = 0, i = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1, i += 1) owners[i] = ownerAt(x, y) % count;
      }
    };

    if (options.pattern === 'blocks') {
      const blockWidth = width / options.blocksAcross;
      const blockHeight = height / options.blocksDown;
      fill((x, y) => Math.floor(x / blockWidth) + Math.floor(y / blockHeight));
    } else if (options.pattern === 'radial') {
      const { sectors } = options;
      fill((x, y) => {
        const turn = (Math.atan2(y - height / 2, x - width / 2) + Math.PI) / (2 * Math.PI);
        return Math.floor(turn * sectors);
      });
    } else {
      const angle = options.angle * Math.PI / 180;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const corners = [0, width * cos, height * sin, width * cos + height * sin];
      const start = Math.min(...corners);
      const bands = options.bands * count;
      const bandWidth = (Math.max(...corners) - start) / bands || 1;
      fill((x, y) => Math.max(0, Math.min(bands - 1, Math.floor((x * cos + y * sin - start) / bandWidth))));
    }
    return owners;
  }

  /** One image with each pixel of its photo. With `fillGaps`, where that photo has nothing, of the first one that has. */
  function mix(tiles, owners, fillGaps) {
    const { width, height } = tiles[0];
    const layers = tiles.map((tile) => tile.getContext('2d').getImageData(0, 0, width, height).data);
    const image = new ImageData(width, height);
    owners.forEach((owner, pixel) => {
      const i = pixel * 4;
      let layer = layers[owner];
      if (fillGaps && layer[i + 3] === 0) layer = layers.find((one) => one[i + 3] > 0) || layer;
      for (let channel = i; channel < i + 4; channel += 1) image.data[channel] = layer[channel];
    });
    return image;
  }

  // ── What goes over the photos ─────────────────────────────────

  /**
   * Paint a collage in a canvas.
   *   edits    — adjustments of the whole collage
   *   labels   — how to write the labels (see `drawLabel`), with `margin` in % of the longest side of a photo
   *   guides   — { keypoints, grid, edges }: which ones to draw. They are for the page, and not for the file
   */
  function paint(canvas, collage, { edits, labels, guides = {} }) {
    const { image, photos, cells, owners, width, height } = collage;
    const side = Math.max(width, height);
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.putImageData(window.ImageAdjust.apply(image, edits), 0, 0);

    if (owners) {
      if (guides.edges) drawEdges(ctx, collage);
      photos.forEach((photo, index) => {
        if (!hasLabel(photo)) return;
        const middle = middleOfPiece(owners, width, height, index);
        if (middle) drawLabel(ctx, photo, side, labels, (text) => [middle.x - text.width / 2, middle.y]);
      });
      return;
    }

    const margin = Math.round(side * labels.margin / 100);
    cells.forEach(({ photo, x, y }) => {
      if (hasLabel(photo)) drawLabel(ctx, photo, side, labels, inCorner(x, y, width, height, margin));
    });
    if (guides.grid) drawGrid(ctx, collage);
    if (guides.keypoints) drawKeypoints(ctx, collage);
  }

  /** One photo by itself, with its adjustments and, with `labels`, its label. */
  function paintPhoto(canvas, photo, maxSide, labels) {
    const { image, edits } = photo;
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const { width, height } = canvas;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, width, height);
    adjust(ctx, edits);
    if (!labels || !hasLabel(photo)) return;
    const side = Math.max(width, height);
    drawLabel(ctx, photo, side, labels, inCorner(0, 0, width, height, Math.round(side * labels.margin / 100)));
  }

  function hasLabel({ label }) {
    return label.isShown && label.text !== '';
  }

  function withOpacity(color, opacity) {
    return `rgb(${window.SharedColorPicker.hexToRgb(color).join(' ')} / ${opacity}%)`;
  }

  /**
   * Write the label of a photo.
   *   style   — { font, isBold, isItalic, size (‰ of `side`), color, opacity, background, backgroundOpacity, position }
   *   place   — from the size of the text and its position, the left end of the text and its middle height
   */
  function drawLabel(ctx, { label }, side, style, place) {
    const height = Math.round(side * style.size / 1000);
    ctx.save();
    ctx.font = `${style.isItalic ? 'italic ' : ''}${style.isBold ? 'bold ' : ''}${height}px ${style.font}`;
    ctx.textBaseline = 'middle';
    const { width } = ctx.measureText(label.text);
    const [x, y] = place({ width, height }, label.position || style.position);
    if (style.backgroundOpacity > 0) {
      const padding = Math.round(height * 0.3);
      ctx.fillStyle = withOpacity(style.background, style.backgroundOpacity);
      ctx.fillRect(x - padding, y - height * 0.65, width + padding * 2, height * 1.3);
    }
    ctx.fillStyle = withOpacity(label.color || style.color, style.opacity);
    ctx.fillText(label.text, x, y);
    ctx.restore();
  }

  function inCorner(left, top, width, height, margin) {
    return (text, position) => [
      position.endsWith('right') ? left + width - margin - text.width : left + margin,
      position.startsWith('top') ? top + margin + text.height / 2 : top + height - margin - text.height / 2,
    ];
  }

  /**
   * The middle of the largest piece of a photo in a composite, for its label. The middle of all its pieces would not do:
   * with blocks and sectors it is the middle of the image, for every photo. It looks at a small copy of `owners`.
   */
  function middleOfPiece(owners, width, height, index) {
    const columns = Math.min(160, width);
    const rows = Math.min(160, height);
    const cellWidth = width / columns;
    const cellHeight = height / rows;
    const isPending = new Uint8Array(columns * rows);
    for (let row = 0; row < rows; row += 1) {
      const y = Math.min(height - 1, Math.floor((row + 0.5) * cellHeight));
      for (let column = 0; column < columns; column += 1) {
        const x = Math.min(width - 1, Math.floor((column + 0.5) * cellWidth));
        if (owners[y * width + x] === index) isPending[row * columns + column] = 1;
      }
    }

    let largest = null;
    const stack = [];
    const visit = (cell) => {
      if (!isPending[cell]) return;
      isPending[cell] = 0;
      stack.push(cell);
    };
    for (let first = 0; first < isPending.length; first += 1) {
      const piece = { cells: 0, columns: 0, rows: 0 };
      visit(first);
      while (stack.length) {
        const cell = stack.pop();
        const column = cell % columns;
        const row = Math.floor(cell / columns);
        piece.cells += 1;
        piece.columns += column;
        piece.rows += row;
        if (column > 0) visit(cell - 1);
        if (column < columns - 1) visit(cell + 1);
        if (row > 0) visit(cell - columns);
        if (row < rows - 1) visit(cell + columns);
      }
      if (piece.cells > (largest ? largest.cells : 0)) largest = piece;
    }
    return largest && {
      x: (largest.columns / largest.cells + 0.5) * cellWidth,
      y: (largest.rows / largest.cells + 0.5) * cellHeight,
    };
  }

  // ── Guides ────────────────────────────────────────────────────

  /** A white line where a piece of a composite ends. */
  function drawEdges(ctx, { owners, width, height }) {
    const image = ctx.getImageData(0, 0, width, height);
    for (let y = 0, i = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1, i += 1) {
        const isEdge = (x + 1 < width && owners[i] !== owners[i + 1])
          || (y + 1 < height && owners[i] !== owners[i + width]);
        if (!isEdge) continue;
        for (let channel = i * 4; channel < i * 4 + 3; channel += 1) {
          image.data[channel] = image.data[channel] * 0.15 + 255 * 0.85;
        }
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  /** Pixels of a canvas in one of the screen. */
  function pixelSize({ canvas }) {
    return canvas.clientWidth ? Math.max(1, canvas.width / canvas.clientWidth) : 1;
  }

  /** Lines at the thirds of each photo, and fainter ones at the ninths. */
  function drawGrid(ctx, { cells, width, height }) {
    const pixel = pixelSize(ctx);
    const drawLines = (parts, isDrawn, lineWidth, opacity) => {
      ctx.beginPath();
      cells.forEach(({ x, y }) => {
        for (let part = 1; part < parts; part += 1) {
          if (!isDrawn(part)) continue;
          ctx.moveTo(x + part * width / parts, y);
          ctx.lineTo(x + part * width / parts, y + height);
          ctx.moveTo(x, y + part * height / parts);
          ctx.lineTo(x + width, y + part * height / parts);
        }
      });
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = `rgb(255 255 255 / ${opacity}%)`;
      ctx.stroke();
    };
    drawLines(3, () => true, pixel, 65);
    drawLines(9, (part) => part % 3 !== 0, pixel * 0.55, 28);
  }

  /**
   * What the alignment is based on: the points that each photo has in common with the reference, some lines between them,
   * and, fainter, everything else found in the photo.
   */
  function drawKeypoints(ctx, { cells, area, width, height }) {
    const pixel = pixelSize(ctx);
    const radius = 4 * pixel;
    const place = ({ x: left, y: top }, points) => points
      .map(([x, y]) => [(x - area.left) * width / area.width, (y - area.top) * height / area.height])
      .map(([x, y]) => (x >= 0 && y >= 0 && x <= width && y <= height ? [left + x, top + y] : null));
    const dots = (points, size) => {
      ctx.beginPath();
      points.filter(Boolean).forEach(([x, y]) => {
        ctx.moveTo(x + size, y);
        ctx.arc(x, y, size, 0, Math.PI * 2);
      });
    };
    const referenceCell = cells.find(({ photo }) => photo.match.reference === photo);

    ctx.save();
    cells.forEach((cell) => {
      const { match } = cell.photo;
      const isReference = cell === referenceCell;
      const color = isReference ? REFERENCE_COLOR : MATCH_COLOR;
      const points = place(cell, match.points);

      dots(place(cell, match.allPoints), radius - pixel);
      ctx.fillStyle = `rgb(${MATCH_COLOR} / 18%)`;
      ctx.fill();

      if (!isReference) {
        const ends = place(referenceCell, match.points);
        const step = Math.ceil(points.length / MAX_LINES);
        ctx.beginPath();
        points.forEach((point, index) => {
          if (index % step || !point) return;
          ctx.moveTo(...ends[index]);
          ctx.lineTo(...point);
        });
        ctx.lineWidth = 1.5 * pixel;
        ctx.strokeStyle = `rgb(${LINE_COLOR} / 55%)`;
        ctx.stroke();
      }

      dots(points, radius);
      ctx.fillStyle = `rgb(${color} / 35%)`;
      ctx.fill();
      ctx.lineWidth = 1.5 * pixel;
      ctx.strokeStyle = `rgb(${color})`;
      ctx.stroke();
    });
    ctx.restore();
  }

  return { wholeArea, commonArea, arrange, paint, paintPhoto };
})();
