// Reads the capture date, location and orientation a camera wrote into a photo.
// Works for JPEG and HEIC, which both store the same block. Anything missing
// stays missing: nothing here is ever guessed.
const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

function findBlock(bytes) {
  for (let i = 0; i < bytes.length - 14; i += 1) {
    if (bytes[i] !== 0x45 || bytes[i + 1] !== 0x78 || bytes[i + 2] !== 0x69 || bytes[i + 3] !== 0x66) continue;
    if (bytes[i + 4] !== 0 || bytes[i + 5] !== 0) continue;
    const mark = bytes[i + 6];
    if (mark === bytes[i + 7] && (mark === 0x49 || mark === 0x4d)) return i + 6;
  }
  return -1;
}

function readTags(view, offset, little) {
  const tags = {};
  const total = view.getUint16(offset, little);
  for (let i = 0; i < total; i += 1) {
    const at = offset + 2 + i * 12;
    const type = view.getUint16(at + 2, little);
    const count = view.getUint32(at + 4, little);
    const size = (TYPE_SIZE[type] || 0) * count;
    if (!size || size > 4096) continue;
    const from = size > 4 ? view.getUint32(at + 8, little) : at + 8;
    const read = (index) => {
      if (type === 3) return view.getUint16(from + index * 2, little);
      if (type === 4) return view.getUint32(from + index * 4, little);
      if (type === 5) return view.getUint32(from + index * 8, little) / view.getUint32(from + index * 8 + 4, little);
      return view.getUint8(from + index);
    };
    const values = Array.from({ length: count }, (_, index) => read(index));
    tags[view.getUint16(at, little)] = type === 2 ? String.fromCharCode(...values).replace(/\0.*$/, "").trim() : values;
  }
  return tags;
}

function captureTime(stamp, zone) {
  const match = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(stamp || "");
  if (!match || match[1] === "0000") return {};
  const [, year, month, day, hour, minute, second] = match;
  // Cameras record local wall-clock time. Without a zone, this device's is used.
  const local = `${year}-${month}-${day}T${hour}:${minute}:${second}`;
  const instant = /^[+-]\d{2}:\d{2}$/.test(zone || "") ? new Date(local + zone) : new Date(local);
  if (Number.isNaN(instant.getTime())) return {};
  return { captured_at: instant.toISOString(), captured_day: `${year}-${month}-${day}`, captured_time: `${hour}:${minute}` };
}

function coordinate(parts, ref) {
  if (!Array.isArray(parts) || parts.length < 3 || !parts.every(Number.isFinite)) return null;
  const degrees = parts[0] + parts[1] / 60 + parts[2] / 3600;
  return /^[SW]/i.test(ref || "") ? -degrees : degrees;
}

export function parseExif(buffer) {
  const start = findBlock(new Uint8Array(buffer));
  if (start < 0) return {};
  // A damaged or cut-off block reads past the end; treat it as having no details.
  try {
    const view = new DataView(buffer, start);
    const little = view.getUint16(0) === 0x4949;
    const main = readTags(view, view.getUint32(4, little), little);
    const camera = main[0x8769] ? readTags(view, main[0x8769][0], little) : {};
    const place = main[0x8825] ? readTags(view, main[0x8825][0], little) : {};
    const lat = coordinate(place[2], place[1]);
    const lng = coordinate(place[4], place[3]);
    const accuracy = place[0x1f]?.[0];
    return {
      ...captureTime(camera[0x9003] || main[0x0132], camera[0x9011]),
      orientation: main[0x0112]?.[0],
      ...(lat !== null && lng !== null && (lat || lng)
        ? { gps: { lat, lng, source: "exif", ...(Number.isFinite(accuracy) && accuracy > 0 ? { accuracy } : {}) } }
        : {}),
    };
  } catch {
    return {};
  }
}