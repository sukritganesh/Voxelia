// Small pixel silhouettes for the wildlife palette, inside the shared 32px icon.
const portraits = {
  donkey: [
    ['#978a7c', 'M5 1h3l4 11h8l4-11h3l-1 12-3 4v8l-4 5h-8l-3-5v-9l-3-4z'],
    ['#534b43', 'M6 3h1l3 8-2-1zm19 0h1l-1 7-3 2zM13 8h6v7h-6z'],
    ['#dbd0bd', 'M9 21h14v6l-4 3h-6l-4-3z'],
    ['#423a32', 'M9 16h3v2H9zm11 0h3v2h-3zM12 24h2v2h-2zm7 0h2v2h-2z'],
  ],
  coyote: [
    ['#b8966f', 'M3 2l9 7h8l9-7-1 14-5 6-5 7h-4l-5-7-5-5z'],
    ['#655448', 'M5 5l6 5-5 2zm22 0-1 7-5-2zM8 15h5v2H9zm11 0h5l-1 2h-4z'],
    ['#e3ceab', 'M5 17l9 3h4l9-3-7 8-4 4-4-4z'],
    ['#463b31', 'M12 22h8l-2 4h-4z'],
  ],
  cheetah: [
    ['#d1aa65', 'M4 5l6-2 3 4h7l4-4 5 3v7l-3 2v8l-6 6h-8l-6-6v-9l-3-4z'],
    [
      '#493c32',
      'M5 5h4v3H5zm18 0h4v3h-4zm-9 5h2v2h-2zm6 1h2v2h-2zm-9 2h2v2h-2zM9 16h5v2h-2v5H9zm9 0h5v7h-3v-5h-2z',
    ],
    ['#eddaac', 'M11 22h10l2 3-5 4h-4l-5-4z'],
    ['#47382c', 'M14 22h5l-2 3h-2z'],
  ],
  ocelot: [
    ['#c39964', 'M5 4h5l3 5h7l3-5h5v10l-3 5v6l-7 4h-6l-7-5v-7l-2-4z'],
    [
      '#503a2d',
      'M5 4h5v4H5zm18 0h5v4h-5zM12 10l4 1-2 4-2-1zm6 1h3l-2 4h-2zM6 15l6 2-2 2-4-2zm15 2 5-3v3l-4 3zM6 20l5 2-1 2-4-2zm16 1 4-2v3l-5 2z',
    ],
    ['#ead8bb', 'M11 21h10l1 4-5 3h-3l-4-3z'],
    ['#503b30', 'M14 21h4v2l-2 1z'],
  ],
  buffalo: [
    ['#cdc0a1', 'M2 3h3v6l4 1v5l-5-2-2-4zm26 0h3v7l-3 4-5 1v-5l5-2z'],
    ['#5c4637', 'M6 10l3-5h14l4 5v9l-4 4-2 5-3-1-2 4-3-3-3 1-3-6-3-3z'],
    ['#765744', 'M10 16l7-2 7 3-1 6-6 3-7-3z'],
    ['#352c27', 'M8 14h4v3H8zm13 0h4v3h-4zm-9 6h9v3h-9z'],
  ],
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
