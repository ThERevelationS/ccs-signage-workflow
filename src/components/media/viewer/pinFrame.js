// A pin is kept as a spot on the original photo (shares of its width and
// height), so it stays on the same thing when the marked-up copy is turned,
// flipped or cropped. `frame` is how that copy was made; without one, the photo
// is shown as it was taken.
function turnOf({ rotation, width, height }) {
  const angle = (rotation * Math.PI) / 180;
  const [w, h] = rotation % 180 ? [height, width] : [width, height];
  return { cos: Math.round(Math.cos(angle)), sin: Math.round(Math.sin(angle)), w, h };
}
const boxOf = (frame) => frame.crop || { x: 0, y: 0, w: frame.width, h: frame.height };

// Where a pin sits on the picture being shown. Null when it was cropped away.
export function toShown(pin, frame) {
  if (!frame) return pin;
  const { cos, sin, w, h } = turnOf(frame);
  const x = (pin.x - 0.5) * w * (frame.flipped ? -1 : 1);
  const y = (pin.y - 0.5) * h;
  const box = boxOf(frame);
  const spot = {
    x: (x * cos - y * sin + frame.width / 2 - box.x) / box.w,
    y: (x * sin + y * cos + frame.height / 2 - box.y) / box.h,
  };
  return spot.x >= 0 && spot.x <= 1 && spot.y >= 0 && spot.y <= 1 ? spot : null;
}

// A point of the markup, in pixels of the turned photo, as a spot on the original.
export function fromMarkup([px, py], frame) {
  const { cos, sin, w, h } = turnOf(frame);
  const [x, y] = [px - frame.width / 2, py - frame.height / 2];
  return { x: ((x * cos + y * sin) * (frame.flipped ? -1 : 1)) / w + 0.5, y: (y * cos - x * sin) / h + 0.5 };
}

export function toOriginal(spot, frame) {
  if (!frame) return spot;
  const box = boxOf(frame);
  return fromMarkup([box.x + spot.x * box.w, box.y + spot.y * box.h], frame);
}