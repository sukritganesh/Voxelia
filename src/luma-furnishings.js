// Detailed fixtures share the workshop's 1/16 m box grid. Their materials
// are rendered by the same shaders as the surrounding building.
export function addLumaModels(model) {
  for (const [part, head] of [
    ['bed', true],
    ['bedFoot', false],
  ]) {
    model(part, (box) => {
      const legZ = head ? 13 : 1;
      for (const x of [1, 13]) box('WALNUT_PLANKS', x, 0, legZ, 2, 4, 2);
      box('PLANKS', 0.5, 3, 0, 15, 2, 16);
      box('IVORY_STUCCO', 1, 5, 0, 14, 2.5, 16);
      if (head) {
        box('PLANKS', 0.5, 5, 14.5, 15, 7, 1.5);
        box('IVORY_STUCCO', 2, 7.5, 8, 12, 2, 5);
        box('MINT_STUCCO', 0.5, 6.5, 0, 15, 2, 6);
        box('IVORY_STUCCO', 0.5, 7, 4.5, 15, 1.6, 1.5);
      } else {
        box('MINT_STUCCO', 0.5, 6.5, 0, 15, 2, 16);
        for (const z of [2, 4]) box('TEAL_SHUTTERS', 0.5, 8.5, z, 15, 0.2, 0.75);
      }
    });
  }
  model('kitchenCabinet', (box) => {
    box('WALNUT_PLANKS', 0.5, 0, 2, 15, 2, 12);
    box('PLANKS', 0, 2, 1, 16, 9.5, 14);
    for (const x of [0.6, 8.2]) {
      box('WALNUT_PLANKS', x, 2.6, 0.8, 7.1, 8.4, 0.5);
      box('PLANKS', x + 0.6, 3.3, 0.5, 5.9, 6.9, 0.45);
      box('COPPER', x + 2.4, 8.3, 0.2, 2.6, 0.5, 0.7);
    }
    box('MARBLE', 0, 11.5, 0.4, 16, 1.5, 15.4);
  });
  model('kitchenSink', (box) => {
    box('WALNUT_PLANKS', 1, 0, 2, 14, 2, 12);
    box('MINT_STUCCO', 0.5, 2, 1, 15, 9, 14);
    for (const x of [1.5, 8.3]) {
      box('TEAL_SHUTTERS', x, 3, 0.8, 6.2, 7.4, 0.5);
      box('COPPER', x + 2, 8.5, 0.45, 2.2, 0.6, 0.6);
    }
    box('STEEL', 0.5, 11, 0.8, 15, 0.8, 14.2);
    box('IVORY_STUCCO', 0.5, 11.8, 0.8, 15, 1.2, 2.4);
    box('IVORY_STUCCO', 0.5, 11.8, 11.4, 15, 1.2, 3.6);
    for (const x of [0.5, 12]) box('IVORY_STUCCO', x, 11.8, 3.2, 3.5, 1.2, 8.2);
    box('STEEL', 9.4, 13, 12, 0.8, 2.9, 0.8);
    box('STEEL', 9.4, 15.1, 9.4, 0.8, 0.8, 3.4);
  });
  model('stove', (box) => {
    box('BASALT', 1, 0, 2, 14, 2, 12);
    box('IVORY_STUCCO', 0.5, 2, 1, 15, 9.8, 14);
    box('BASALT', 2, 3, 0.6, 12, 6.2, 0.6);
    box('SLATE', 3.3, 4, 0.4, 9.4, 3.5, 0.4);
    box('STEEL', 2, 8.3, 0, 12, 0.8, 1);
    box('STEEL', 0.5, 11.8, 1, 15, 0.8, 14);
    for (const x of [2, 6, 10, 13]) box('BASALT', x, 10, 0.5, 1, 1, 0.6);
    for (const x of [2.3, 9.5])
      for (const z of [3, 9]) {
        box('BASALT', x, 12.6, z, 4.2, 0.4, 3.8);
        box('SLATE', x + 1, 13, z + 0.9, 2.2, 0.35, 2);
      }
  });
  model('icebox', (box) => {
    box('BASALT', 1.5, 0, 2, 13, 1.5, 12.8);
    box('MINT_STUCCO', 1, 1.5, 2, 14, 14.5, 13);
    box('TEAL_SHUTTERS', 1, 1.5, 1.2, 14, 14.3, 1);
    box('MINT_STUCCO', 1.1, 2, 0.9, 13.8, 9, 1.2);
    box('MINT_STUCCO', 1.1, 11.5, 0.9, 13.8, 4.2, 1.2);
    box('STEEL', 12, 6, 0.3, 0.8, 4, 1);
    box('STEEL', 12, 12.1, 0.3, 0.8, 2.6, 1);
  });
  model('sofa', (box) => {
    for (const x of [1, 13]) for (const z of [3, 12]) box('WALNUT_PLANKS', x, 0, z, 2, 4, 2);
    box('PLANKS', 0.5, 3.5, 2, 15, 2.5, 12);
    box('PLANKS', 0.5, 6, 12, 15, 6.5, 2);
    box('OCHRE_STUCCO', 1.5, 5.9, 1.8, 13, 2.5, 10.8);
    box('IVORY_STUCCO', 2.2, 8.4, 10, 11.6, 4, 2.2);
    box('CORAL_STUCCO', 3, 8.4, 8.9, 3.3, 3.3, 1.5);
    for (const x of [0.5, 14]) {
      box('PLANKS', x, 5.5, 2.5, 1.5, 4, 1.5);
      box('PLANKS', x, 9.5, 2, 1.5, 1.1, 11.5);
    }
  });
  model('bookcase', (box) => {
    box('WALNUT_PLANKS', 0.5, 0, 13.5, 15, 16, 1.5);
    for (const x of [0.5, 14.5]) box('PLANKS', x, 0, 8.5, 1, 16, 5);
    for (const y of [0, 7.4, 14.8]) box('PLANKS', 1.5, y, 8.4, 13, 1.2, 5.1);
    const covers = ['ROSE_STUCCO', 'SLATE', 'MINT_STUCCO', 'OCHRE_STUCCO', 'CORAL_STUCCO'];
    for (const y of [1.2, 8.6])
      for (let i = 0; i < 5; i++) {
        const color = covers[(i + (y > 2 ? 2 : 0)) % covers.length];
        box(
          color,
          2.2 + i * 2.3,
          y,
          9.1 + (i % 2) * 0.5,
          1.5 + (i % 2) * 0.4,
          4.1 + (i % 3) * 0.8,
          4,
        );
      }
  });
  model('porcelainToilet', (box) => {
    box('MARBLE', 4.5, 0, 5.5, 7, 2, 8);
    box('IVORY_STUCCO', 5, 2, 7, 6, 3.3, 6.5);
    box('MARBLE', 3, 5.3, 2.2, 10, 2.5, 10.5);
    box('SLATE', 5.5, 7.8, 4.2, 5, 0.3, 5.5);
    for (const x of [3.4, 10.5]) box('IVORY_STUCCO', x, 7.8, 2.7, 2.1, 0.8, 8.8);
    for (const z of [2.7, 9.8]) box('IVORY_STUCCO', 5.5, 7.8, z, 5, 0.8, 1.7);
    box('IVORY_STUCCO', 3, 6.4, 11.5, 10, 6.7, 3.8);
    box('MARBLE', 2.8, 13.1, 11.3, 10.4, 0.9, 4.2);
    box('STEEL', 10.5, 11.5, 11.1, 1.3, 0.5, 0.6);
  });
  model('quayLantern', (box) => {
    box('BASALT', 4.4, 0, 4.4, 7.2, 1.2, 7.2);
    box('COPPER', 6.4, 1.2, 6.4, 3.2, 2, 3.2);
    box('COPPER', 4.7, 3.2, 4.7, 6.6, 1.1, 6.6);
    box('FLAME_CORE', 5.7, 4.3, 5.7, 4.6, 6.3, 4.6);
    for (const x of [5, 10.2]) for (const z of [5, 10.2]) box('COPPER', x, 4.3, z, 0.8, 6.5, 0.8);
    box('TEAL_SHUTTERS', 4, 10.8, 4, 8, 1.2, 8);
    box('TEAL_SHUTTERS', 5.4, 12, 5.4, 5.2, 1.2, 5.2);
    box('COPPER', 7, 13.2, 7, 2, 1.7, 2);
  });
}
