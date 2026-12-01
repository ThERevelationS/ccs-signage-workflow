import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const theme = readFileSync('desktop/CcsPermitServer/App/Theme.xaml', 'utf8');
const color = (key) => {
  const match = theme.match(new RegExp(`x:Key="${key}" Color="#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{8})"`));
  assert.ok(match, `missing palette token ${key}`);
  const hex = match[1];
  if (hex.length === 6) return [255, ...[0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16))];
  return [0, 2, 4, 6].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
};
const blend = (front, back) => {
  const alpha = front[0] / 255;
  return [1, 2, 3].map((_, index) => Math.round(front[index + 1] * alpha + back[index] * (1 - alpha)));
};
const luminance = (rgb) => {
  const channels = rgb.map((value) => {
    const s = value / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
};
const ratio = (a, b) => {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
};
const base = color('WindowBrush').slice(1);
const surfaces = ['PanelBrush', 'PanelRaisedBrush'].map((key) => blend(color(key), base));
const texts = ['TextBrush', 'SecondaryBrush', 'DimBrush'];
for (const text of texts) {
  const foreground = color(text).slice(1);
  for (const surface of surfaces) assert.ok(ratio(foreground, surface) >= 4.5, `${text} contrast below WCAG AA`);
}
console.log('PASS contrast');
