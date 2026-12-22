// Where a photo lands on the map at a given zoom, in map pixels.
export function mapPixel({ gps_lat, gps_lng }, zoom) {
  const world = 256 * 2 ** zoom;
  const sine = Math.sin((gps_lat * Math.PI) / 180);
  return [((gps_lng + 180) / 360) * world, (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * world];
}

// Puts photos whose markers would overlap at this zoom under one marker.
export function clusterPhotos(photos, zoom, reach = 48) {
  const groups = [];
  for (const photo of photos) {
    const [x, y] = mapPixel(photo, zoom);
    const near = groups.find((group) => Math.hypot(group.x - x, group.y - y) < reach);
    if (near) near.photos.push(photo);
    else groups.push({ x, y, photos: [photo] });
  }
  const average = (members, key) => members.reduce((sum, photo) => sum + photo[key], 0) / members.length;
  return groups.map(({ photos: members }) => ({ photos: members, lat: average(members, "gps_lat"), lng: average(members, "gps_lng") }));
}