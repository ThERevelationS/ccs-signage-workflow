// A PDF only keeps the letters it uses, without the tables the font's own hints
// rely on. Hints left behind bend small letters out of shape in some viewers, so
// they are taken out of every letter first. The shapes stay as they are.
const [WORDS, SCALE, MORE, TWO_SCALES, FOUR_SCALES] = [0x1, 0x8, 0x20, 0x40, 0x80];

function withoutItsHints(letter) {
  const view = new DataView(letter.buffer, letter.byteOffset, letter.length);
  const outlines = view.getInt16(0);
  if (outlines >= 0) {
    const at = 10 + outlines * 2;
    const points = letter.subarray(at + 2 + view.getUint16(at));
    const shape = new Uint8Array(at + 2 + points.length);
    shape.set(letter.subarray(0, at));
    shape.set(points, at + 2);
    return shape;
  }
  // Built from other letters, such as an e and its accent.
  const shape = letter.slice();
  let at = 10;
  for (let flags = MORE; flags & MORE;) {
    flags = view.getUint16(at);
    shape[at] &= 0xfe;
    at += 4 + (flags & WORDS ? 4 : 2) + (flags & SCALE ? 2 : flags & TWO_SCALES ? 4 : flags & FOUR_SCALES ? 8 : 0);
  }
  return shape.subarray(0, at);
}

export function withoutHints(bytes) {
  const font = bytes.slice();
  const [from, to] = [bytes, font].map((one) => new DataView(one.buffer, one.byteOffset, one.length));
  const tables = {};
  for (let at = 12; at < 12 + from.getUint16(4) * 16; at += 16) tables[String.fromCharCode(...bytes.subarray(at, at + 4))] = from.getUint32(at + 8);
  const { loca, glyf } = tables;
  const long = from.getInt16(tables.head + 50) === 1;
  const startOf = (letter) => (long ? from.getUint32(loca + letter * 4) : from.getUint16(loca + letter * 2) * 2);
  let end = 0;
  const startHere = (letter) => (long ? to.setUint32(loca + letter * 4, end) : to.setUint16(loca + letter * 2, end / 2));
  const letters = from.getUint16(tables.maxp + 4);
  for (let letter = 0; letter < letters; letter += 1) {
    startHere(letter);
    const [first, last] = [startOf(letter), startOf(letter + 1)];
    if (last <= first) continue;
    const shape = withoutItsHints(bytes.subarray(glyf + first, glyf + last));
    font.set(shape, glyf + end);
    end += shape.length + (shape.length % 2);
  }
  startHere(letters);
  return font;
}