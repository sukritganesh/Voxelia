import { FLORA } from './expedition-catalog.js';

export function addGardenModels(model) {
  for (const [key, , habit, h] of FLORA)
    model(key, (b) => {
      const leaf = 'ASPEN_LEAVES',
        stem = 'CEDAR_LEAVES';
      if (['tuft', 'plume', 'rosette'].includes(habit)) {
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4,
            height = h * (0.55 + (i % 4) * 0.15);
          for (let j = 0; j < 3; j++) {
            const radius = 1 + j * (habit === 'rosette' ? 2.3 : 1.45);
            b(
              key,
              7 + radius * Math.sin(a),
              (height * j) / 3,
              7 + radius * Math.cos(a),
              habit === 'rosette' ? 2.8 - j * 0.45 : 1.2,
              height / 3 + 0.3,
              1.4,
            );
          }
          if (habit === 'plume')
            b('PINE_DUFF', 7 + 4 * Math.sin(a), height - 0.3, 7 + 4 * Math.cos(a), 1.6, 2, 1.6);
        }
      } else if (['shrub', 'berry', 'cactus'].includes(habit)) {
        for (let i = 0; i < (habit === 'cactus' ? 5 : 9); i++) {
          const a = i * 2.4,
            x = 7 + 4.5 * Math.sin(a),
            z = 7 + 4.5 * Math.cos(a);
          const top = h * (0.55 + (i % 4) * 0.15);
          b(habit === 'cactus' ? key : 'WOOD', x, 0, z, 1.3, top * 0.6, 1.3);
          b(
            habit === 'berry' ? stem : key,
            x - 1.5,
            top * 0.34,
            z - 1,
            4.2,
            top * 0.66,
            habit === 'cactus' ? 2.1 : 4,
          );
          if (habit === 'berry') b(key, x, top * 0.85, z - 1.4, 1.4, 1.3, 1);
        }
      } else {
        const count = habit === 'cluster' ? 6 : habit === 'bells' || habit === 'spike' ? 3 : 1;
        for (let i = 0; i < count; i++) {
          const x = count === 1 ? 8 : 8 + 4.5 * Math.sin(i * 2.4),
            z = count === 1 ? 8 : 8 + 4.5 * Math.cos(i * 2.4);
          const top = h * (1 - 0.09 * (i % 3));
          b(stem, x - 0.5, 0, z - 0.5, 1, top, 1);
          b(leaf, x - 3, top * 0.35, z - 0.8, 3, 1.3, 1.6);
          b(leaf, x, top * 0.54, z - 0.7, 2.8, 1.4, 1.4);
          if (habit === 'sun') {
            b(key, x - 4, top - 4, z - 1.3, 8, 4, 1.7);
            b(key, x - 2, top - 6, z - 1.3, 4, 8, 1.7);
            b('PINE_DUFF', x - 1.8, top - 3.8, z - 1.7, 3.6, 3.6, 2.6);
          } else if (habit === 'spike' || habit === 'bells') {
            for (let j = 0; j < 4; j++) b(key, x - 1.6 + (j % 2), top - 1.7 * j, z - 1, 2, 2, 2);
          } else {
            b(key, x - 2.6, top - 1, z - 1.2, 5.2, 1.6, 2.4);
            b(key, x - 1.2, top - 1, z - 2.6, 2.4, 1.6, 5.2);
            b('OCHRE', x - 0.85, top + 0.2, z - 0.85, 1.7, 1, 1.7);
          }
        }
      }
    });
  for (const wall of [false, true])
    model(wall ? 'wallSign' : 'sign', (b) => {
      if (!wall) b('CEDAR_LOG', 7, 0, 7, 2, 11, 2);
      b('PLANKS', 0.5, 6, wall ? 14 : 6.5, 15, 9, 1.5);
    });
}
