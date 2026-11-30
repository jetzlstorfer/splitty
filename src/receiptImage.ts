export interface ReceiptRegion {
  /** Paper bounds as fractions of the analysed image. */
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Finds the receipt paper in a small RGBA thumbnail. The paper colour is calibrated from the
 * centre of the photo, where people frame the receipt, so tinted light still counts as paper.
 * Returns undefined when the photo has no distinguishable background, so callers keep the
 * full image.
 */
export function findReceiptRegion(pixels: Uint8ClampedArray, width: number, height: number): ReceiptRegion | undefined {
  const size = width * height;
  if (!size || pixels.length < size * 4) return undefined;
  const luminance = new Uint8Array(size);
  const saturation = new Float32Array(size);
  for (let index = 0; index < size; index++) {
    const red = pixels[index * 4], green = pixels[index * 4 + 1], blue = pixels[index * 4 + 2];
    const max = Math.max(red, green, blue), min = Math.min(red, green, blue);
    luminance[index] = Math.round(0.299 * red + 0.587 * green + 0.114 * blue);
    saturation[index] = max ? (max - min) / max : 0;
  }

  // The brighter half of the central pixels is paper rather than printed text.
  const centre: number[] = [];
  for (let y = Math.floor(height * 0.35); y < Math.ceil(height * 0.65); y++) {
    for (let x = Math.floor(width * 0.35); x < Math.ceil(width * 0.65); x++) centre.push(y * width + x);
  }
  centre.sort((first, second) => luminance[first] - luminance[second]);
  const bright = centre.slice(Math.floor(centre.length / 2));
  if (!bright.length) return undefined;
  const paperLuminance = luminance[bright[Math.floor(bright.length / 2)]];
  const paperSaturation = bright.map((index) => saturation[index]).sort((first, second) => first - second)[Math.floor(bright.length / 2)];
  if (paperSaturation > 0.45 || paperLuminance < 90) return undefined;
  const maxSaturation = Math.max(0.12, paperSaturation + 0.12);
  const minLuminance = Math.max(60, paperLuminance * 0.65);
  let paper: Uint8Array = new Uint8Array(size);
  for (let index = 0; index < size; index++) {
    paper[index] = saturation[index] < maxSaturation && luminance[index] >= minLuminance ? 1 : 0;
  }
  // Opening drops background speckles that happen to match the paper colour.
  const opening = Math.max(1, Math.round(Math.max(width, height) / 200));
  paper = dilate(invert(dilate(invert(paper), width, height, opening)), width, height, opening);

  const labels = new Int32Array(size);
  const queue = new Int32Array(size);
  const areas = [0];
  for (let start = 0; start < size; start++) {
    if (!paper[start] || labels[start]) continue;
    areas.push(flood(start, areas.length, (index) => paper[index] === 1, labels, queue, width, height));
  }
  const largest = Math.max(...areas);
  if (!largest) return undefined;
  const kept = areas.map((area) => area >= largest * 0.25);

  // Spanning columns, then rows, fills printed text and bridges fold shadows across the receipt.
  const columnSpans = new Uint8Array(size);
  for (let x = 0; x < width; x++) {
    let first = -1, last = -1;
    for (let y = 0; y < height; y++) {
      if (!kept[labels[y * width + x]]) continue;
      if (first < 0) first = y;
      last = y;
    }
    for (let y = first; first >= 0 && y <= last; y++) columnSpans[y * width + x] = 1;
  }
  let area = 0, left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    let first = -1, last = -1;
    for (let x = 0; x < width; x++) {
      if (!columnSpans[y * width + x]) continue;
      if (first < 0) first = x;
      last = x;
    }
    if (first < 0) continue;
    area += last - first + 1;
    left = Math.min(left, first);
    right = Math.max(right, last);
    top = Math.min(top, y);
    bottom = y;
  }
  if (area < size * 0.05 || area > size * 0.9) return undefined;
  const pad = Math.max(width, height) * 0.01;
  return {
    left: Math.max(0, left - pad) / width,
    top: Math.max(0, top - pad) / height,
    right: Math.min(width, right + 1 + pad) / width,
    bottom: Math.min(height, bottom + 1 + pad) / height
  };
}

function flood(start: number, label: number, include: (index: number) => boolean, labels: Int32Array, queue: Int32Array,
  width: number, height: number): number {
  let head = 0, tail = 0;
  labels[start] = label;
  queue[tail++] = start;
  while (head < tail) {
    const index = queue[head++];
    const x = index % width;
    for (const next of [x > 0 ? index - 1 : -1, x < width - 1 ? index + 1 : -1, index >= width ? index - width : -1,
      index < (height - 1) * width ? index + width : -1]) {
      if (next >= 0 && !labels[next] && include(next)) {
        labels[next] = label;
        queue[tail++] = next;
      }
    }
  }
  return tail;
}

function invert(mask: Uint8Array): Uint8Array {
  return mask.map((value) => 1 - value);
}

function dilate(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const horizontal = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const nx = x + dx;
        if (nx >= 0 && nx < width && mask[y * width + nx]) { horizontal[y * width + x] = 1; break; }
      }
    }
  }
  const result = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let dy = -radius; dy <= radius; dy++) {
        const ny = y + dy;
        if (ny >= 0 && ny < height && horizontal[ny * width + x]) { result[y * width + x] = 1; break; }
      }
    }
  }
  return result;
}
