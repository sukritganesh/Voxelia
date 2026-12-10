// Small pixel silhouettes for the wildlife palette, inside the shared 32px icon.
const portraits = {
  giraffe: [
    ['#d1a65f', 'M8 2h3v7H8zm11 0h3v7h-3zM3 9h7v6H5zm18 0h8v4l-5 2zM9 8h14v14h-4v9H9z'],
    ['#7d5438', 'M7 1h5v3H7zm11 0h5v3h-5zM9 24h4v4H9zm5 4h5v3h-5z'],
    ['#ead1a0', 'M10 17h15v7H12z'],
    ['#38302a', 'M10 12h3v3h-3zm9 0h3v3h-3z'],
  ],
  gorilla: [
    ['#4d4744', 'M3 29v-8l4-5V9l5-6h9l5 6v7l4 5v8z'],
    ['#80766a', 'M7 21l6-4h7l5 4v6H7z'],
    ['#5f554d', 'M8 10h17v11l-5 4h-7l-5-4z'],
    ['#332f2c', 'M9 12h6v3H9zm9 0h6v3h-6zm-5 6h8v3h-8z'],
  ],
  pig: [
    ['#b77c75', 'M2 3h6l4 5-4 6H4zm18 5 5-5h5l-1 10-6 2z'],
    ['#e4aa9c', 'M4 10l5-3h14l5 3v13l-6 5H10l-6-5z'],
    ['#ca827e', 'M9 17h15v8H9z'],
    ['#624944', 'M8 13h3v3H8zm13 0h3v3h-3zm-9 7h2v3h-2zm6 0h2v3h-2z'],
  ],
  cow: [
    ['#d4bf94', 'M5 2h3v5h4v4H5zm15 5h4V2h3v9h-7z'],
    ['#4d4742', 'M1 10h8v6H4zm22 0h8l-3 6h-5z'],
    ['#e1dac5', 'M7 8h18v15l-4 6H11l-4-6z'],
    ['#554f47', 'M7 8h8v6h-3v4H7zm12 6h3v3h-3z'],
    ['#ce9f93', 'M8 21h16v7H8z'],
    ['#795e56', 'M10 23h3v2h-3zm9 0h3v2h-3z'],
  ],
  horse: [
    ['#8b593f', 'M6 1h4l2 7h8l3-7h3v11l-3 5-1 11-4 3h-7l-3-5-1-11-2-3z'],
    ['#49382e', 'M12 4h9v5h-4v7h-4zM10 26h12v3l-3 2h-7z'],
    ['#e2c09c', 'M14 16h4v9h-4z'],
    ['#3d332e', 'M8 14h3v3H8zm13 0h3v3h-3z'],
  ],
};

export function animalIcon(species) {
  return (
    portraits[species]?.map(([fill, d]) => '<path fill="' + fill + '" d="' + d + '"/>').join('') ??
    null
  );
}
