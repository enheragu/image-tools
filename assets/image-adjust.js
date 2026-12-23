/**
 * image-adjust.js — The adjustments of a picture (_includes/image/widget_adjustments.html), the same in every tool of
 * this site. Each one is 0 when it leaves the picture as it is. They go from −100 to 100, except sharpness and vignette,
 * which go from 0 to 100.
 */
window.ImageAdjust = (() => {
  /** The picture with its adjustments, as an ImageData. The one given is not changed. */
  function apply(image, adjustments) {
    if (Object.values(adjustments).every((value) => value === 0)) return image;
    const result = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
    adjustColors(result.data, adjustments);
    if (adjustments.sharpness) sharpen(result, adjustments.sharpness / 100);
    if (adjustments.vignette) darkenEdges(result, adjustments.vignette / 100);
    return result;
  }

  function adjustColors(data, { brightness = 0, contrast = 0, temperature = 0, tint = 0, saturation = 0, gamma = 0 }) {
    const light = brightness * 2.55;
    const contrastFactor = 1 + contrast / 100;
    const warm = temperature * 1.2;    // more red and less blue
    const green = tint * 1.2;          // more green and less of the other two
    const saturationFactor = 1 + saturation / 100;
    const exponent = gamma >= 0 ? 1 / (1 + gamma / 100) : 1 - gamma / 100;
    const withGamma = (value) => 255 * Math.pow(Math.max(0, Math.min(1, value / 255)), exponent);

    for (let i = 0; i < data.length; i += 4) {
      const r = (data[i] - 127.5) * contrastFactor + 127.5 + light + warm - green * 0.5;
      const g = (data[i + 1] - 127.5) * contrastFactor + 127.5 + light + green;
      const b = (data[i + 2] - 127.5) * contrastFactor + 127.5 + light - warm - green * 0.5;
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      const red = gray + (r - gray) * saturationFactor;
      const greenLevel = gray + (g - gray) * saturationFactor;
      const blue = gray + (b - gray) * saturationFactor;
      // The array itself keeps the values from 0 to 255.
      data[i] = Math.round(gamma ? withGamma(red) : red);
      data[i + 1] = Math.round(gamma ? withGamma(greenLevel) : greenLevel);
      data[i + 2] = Math.round(gamma ? withGamma(blue) : blue);
    }
  }

  /** Each pixel against the four around it. The border of the picture stays as it is. */
  function sharpen({ data, width, height }, amount) {
    const before = new Uint8ClampedArray(data);
    const row = width * 4;
    for (let y = 1; y < height - 1; y += 1) {
      for (let i = y * row + 4; i < (y + 1) * row - 4; i += 1) {
        if (i % 4 === 3) continue;
        const edges = 5 * before[i] - before[i - row] - before[i + row] - before[i - 4] - before[i + 4];
        data[i] = Math.round(before[i] * (1 - amount) + edges * amount);
      }
    }
  }

  function darkenEdges({ data, width, height }, amount) {
    for (let y = 0, i = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1, i += 4) {
        const dx = (x - width / 2) / (width / 2);
        const dy = (y - height / 2) / (height / 2);
        const light = Math.max(0, 1 - amount * (dx * dx + dy * dy));
        data[i] = Math.round(data[i] * light);
        data[i + 1] = Math.round(data[i + 1] * light);
        data[i + 2] = Math.round(data[i + 2] * light);
      }
    }
  }

  return { apply };
})();
