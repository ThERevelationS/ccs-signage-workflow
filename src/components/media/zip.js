// Bundles photos into one .zip in the browser. Photos are already compressed,
// so files are stored as they are, which keeps this fast on a phone.
const TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

export function crc32(bytes) {
  let value = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) value = TABLE[(value ^ bytes[i]) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

// `fields` is a list of [size in bytes, value].
function record(fields) {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)));
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return new Uint8Array(view.buffer);
}

export function uniqueNames(names) {
  const used = new Set();
  return names.map((name) => {
    const [, base, ext] = /^(.*?)(\.[^.]+)?$/.exec(name);
    let choice = name;
    for (let copy = 2; used.has(choice.toLowerCase()); copy += 1) choice = `${base} (${copy})${ext || ""}`;
    used.add(choice.toLowerCase());
    return choice;
  });
}

// files: [{ name, bytes: Uint8Array, date: Date }]
export function buildZip(files) {
  const body = [];
  const directory = [];
  let offset = 0;
  for (const { name, bytes, date } of files) {
    const label = new TextEncoder().encode(name);
    const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
    const day = (Math.max(0, date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    // Shared by the file header and the directory. 0x0800 marks the name as UTF-8.
    const common = [[2, 20], [2, 0x0800], [2, 0], [2, time], [2, day], [4, crc32(bytes)], [4, bytes.length], [4, bytes.length], [2, label.length], [2, 0]];
    const header = record([[4, 0x04034b50], ...common]);
    body.push(header, label, bytes);
    directory.push(record([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), label);
    offset += header.length + label.length + bytes.length;
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const end = record([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]]);
  return new Blob([...body, ...directory, end], { type: "application/zip" });
}