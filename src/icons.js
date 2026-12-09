const shapes = {
  worlds: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
  cube: '<path d="m12 2.8 8.6 4.8v9l-8.6 4.7-8.6-4.7v-9L12 2.8Zm-8.3 5L12 12.5l8.3-4.7M12 12.5v8.7"/>',
  book: '<path d="M3 4.5h6a4 4 0 0 1 3 1.5 4 4 0 0 1 3-1.5h6v14h-6a4 4 0 0 0-3 1.5 4 4 0 0 0-3-1.5H3zM12 6v14"/>',
  keyboard:
    '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h1m2 0h1m2 0h1m2 0h1m2 0h1M5 12h1m2 0h1m2 0h1m2 0h1m2 0h1m-10 3h8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  play: '<path d="m7 4 13 8-13 8z" fill="currentColor" stroke="none"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  settings:
    '<path d="M3 6h6m5 0h7M3 12h12m5 0h1M3 18h2m5 0h11"/><circle cx="11.5" cy="6" r="2.5"/><circle cx="17.5" cy="12" r="2.5"/><circle cx="7.5" cy="18" r="2.5"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5m-18 4 9 5 9-5"/>',
  scan: '<path d="M8 4H4v4m12-4h4v4m0 8v4h-4M4 16v4h4m4-12v8m-4-4h8"/>',
  seed: '<path d="M6 19C1 7 12 4 20 4c0 10-5 17-14 15Zm0 0 9-10"/>',
  size: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5m3-8 4 4m6 6-4-4"/>',
  disk: '<ellipse cx="12" cy="5.5" rx="8" ry="3.5"/><path d="M4 5.5V12c0 4.5 16 4.5 16 0V5.5m-16 6V18c0 4.5 16 4.5 16 0v-6.5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  external: '<path d="M6 18 18 6M8 6h10v10"/>',
  shuffle:
    '<path d="M3 7h3c5 0 6 10 11 10h4m-4-4 4 4-4 4M3 17h3c1.8 0 3-1.3 4.4-3.3m3-4.5C14.7 7.6 15.8 7 18 7h3m-4-4 4 4-4 4"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="3"/>',
  expand: '<path d="M8 3H3v5m13-5h5v5m0 8v5h-5M3 16v5h5"/>',
};
export const icon = (name, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name] || ''}</svg>`;
