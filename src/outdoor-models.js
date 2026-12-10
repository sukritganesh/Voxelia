// Bounds are in sixteenths of a block. Wall models touch +Z before rotation.
export function addOutdoorModels(model) {
  model('torch', (b) => {
    b('WOOD', 7, 0, 7, 2, 8, 2);
    b('COPPER', 6.5, 7, 6.5, 3, 1.5, 3);
    b('FLAME_AMBER', 6.5, 8.5, 6.5, 3, 3, 3);
    b('FLAME_CORE', 7.1, 9, 6.2, 1.6, 2, 1);
    b('FLAME_AMBER', 7.4, 11.5, 7, 1.3, 1.7, 1.6);
  });
  model('wallTorch', (b) => {
    b('STEEL', 6, 3, 15, 4, 4, 1);
    b('WOOD', 7, 4, 12, 2, 3, 3.2);
    b('WOOD', 7, 6.8, 10.4, 2, 3, 2.7);
    b('COPPER', 6.5, 9, 9.2, 3, 1.5, 3);
    b('FLAME_AMBER', 6.5, 10.5, 8.6, 3, 3, 3);
    b('FLAME_CORE', 7.2, 10.8, 8.4, 1.6, 1.9, 1.2);
    b('FLAME_AMBER', 7.4, 13.5, 9, 1.4, 1.5, 1.6);
  });
  model('campfire', (b) => {
    for (const [x, z, w, d] of [
      [2, 3, 3, 3],
      [5, 1.5, 5, 2.5],
      [10, 2.2, 3, 3],
      [12.1, 5.5, 2.5, 5],
      [10.5, 10, 3, 3],
      [6, 12, 5, 2.5],
      [2.5, 10, 3.5, 3],
      [1, 6, 2.5, 4],
    ])
      b('GRAVEL', x, 0, z, w, 2.2, d);
    for (const z of [5, 8.8]) b('WOOD', 3.8, 0.7, z, 8.5, 2.4, 2.2);
    for (const x of [5.3, 9]) b('WALNUT_PLANKS', x, 2.6, 4.3, 2, 2, 7.8);
    b('FLAME_AMBER', 5.1, 3.2, 5.8, 5.5, 3, 4.3);
    b('FLAME_AMBER', 5, 6.2, 6.1, 1.8, 2.3, 2);
    b('FLAME_AMBER', 7.4, 6.2, 7.2, 2.5, 4.4, 2);
    b('FLAME_CORE', 6.5, 4, 5.4, 2, 3.5, 1.6);
    b('FLAME_CORE', 8.9, 4.4, 7.2, 2, 2.6, 2);
  });
  model('oilLamp', (b) => {
    b('WALNUT_PLANKS', 5.5, 3, 14.8, 5, 10.5, 1.2);
    b('STEEL', 7.2, 11.5, 7.2, 1.6, 1.5, 8);
    b('STEEL', 7.3, 9.8, 7.3, 1.4, 2, 1.4);
    b('COPPER', 4.8, 3, 4.8, 6.4, 2, 6.4);
    b('BASALT', 5.2, 5, 5.2, 5.6, 0.8, 5.6);
    b('FLAME_CORE', 5.8, 5.8, 5.8, 4.4, 4.2, 4.4);
    for (const x of [5.4, 9.8]) for (const z of [5.4, 9.8]) b('STEEL', x, 5.8, z, 0.8, 4.2, 0.8);
    b('COPPER', 4.7, 10, 4.7, 6.6, 1, 6.6);
  });

  model('lupine', (b) => {
    b('WILLOW_FOLIAGE', 7.5, 0, 7.5, 1, 13.5, 1);
    b('WILLOW_FOLIAGE', 5, 0, 9, 0.8, 8.5, 0.8);
    for (const [x, y, z, w, d] of [
      [4, 3, 7, 4, 1.6],
      [8, 4, 6.6, 3.2, 1.5],
      [7, 2, 8, 1.3, 3.5],
    ])
      b('WILLOW_FOLIAGE', x, y, z, w, 0.75, d);
    for (const [x, y, z, w, h, d] of [
      [6, 8, 6.5, 3.8, 1.3, 3.3],
      [6.1, 10, 7, 3.7, 1.4, 2.6],
      [6.5, 12, 6.9, 2.9, 1.5, 2.6],
      [7.2, 13.5, 7.2, 1.5, 1.6, 1.5],
      [4.1, 5.5, 8, 2.5, 1.3, 2.5],
      [4.4, 7.5, 8.4, 2, 1.8, 1.7],
    ])
      b('LUPINE_PETAL', x, y, z, w, h, d);
  });
  model('poppy', (b) => {
    for (const [x, z, height] of [
      [5.3, 6.3, 7.5],
      [9.7, 9.4, 10],
    ]) {
      b('WILLOW_FOLIAGE', x, 0, z, 0.8, height, 0.8);
      b('WILLOW_FOLIAGE', x - 1.8, 3, z, 2.4, 0.8, 1.1);
      b('WILLOW_FOLIAGE', x + 0.5, 4.5, z - 0.4, 2.1, 0.8, 1.1);
      b('POPPY_PETAL', x - 1, height, z - 1, 2.7, 1.2, 2.7);
      b('POPPY_PETAL', x - 1.8, height + 0.8, z - 0.9, 1.1, 1.7, 2.5);
      b('POPPY_PETAL', x + 1.4, height + 0.8, z - 0.9, 1.1, 1.7, 2.5);
      b('POPPY_PETAL', x - 0.9, height + 0.8, z - 1.6, 2.5, 1.3, 1);
      b('POPPY_PETAL', x - 0.9, height + 0.8, z + 1.4, 2.5, 1.5, 1);
      b('SANDSTONE', x - 0.2, height + 1.2, z - 0.2, 1.3, 0.8, 1.3);
    }
  });
  model('cattails', (b) => {
    for (const [x, z, height] of [
      [5, 6.5, 13],
      [9.4, 7.8, 15.5],
      [8.2, 10.5, 10.5],
    ]) {
      b('WILLOW_FOLIAGE', x, 0, z, 0.65, height, 0.65);
      b('WALNUT_PLANKS', x - 0.4, height - 4.4, z - 0.4, 1.45, 3.5, 1.45);
    }
    for (const [x, z, h] of [
      [3.7, 8, 5],
      [6.4, 10, 7],
      [11.2, 7, 6.5],
      [7, 5, 5.5],
    ]) {
      b('WILLOW_FOLIAGE', x, 0, z, 1.2, h, 0.6);
      b('MEADOW_TURF', x, h, z, 0.65, 1.8, 0.6);
    }
  });
  model('pineSapling', (b) => {
    b('WOOD', 7.2, 0, 7.2, 1.6, 12.5, 1.6);
    for (const [y, width] of [
      [2.5, 9],
      [5.8, 7],
      [8.7, 5.2],
      [11, 3.1],
    ]) {
      b('LEAVES', 8 - width / 2, y, 7, width, 1.5, 2);
      b('LEAVES', 7, y + 0.2, 8 - width / 2, 2, 1.4, width);
      b(
        'WILLOW_FOLIAGE',
        8 - width / 3,
        y + 1.1,
        8 - width / 3,
        (width * 2) / 3,
        1.2,
        (width * 2) / 3,
      );
    }
    b('WILLOW_FOLIAGE', 7.4, 13.2, 7.4, 1.2, 1.8, 1.2);
  });
}
