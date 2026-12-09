// Tiny seed-specific landscape illustrations for the world library.
const WIDTH = 96;
const HEIGHT = 64;

function randomSource(seed) {
  let state = 2166136261;
  for (const letter of String(seed)) state = Math.imul(state ^ letter.codePointAt(0), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function drawThumbnail(canvas, preset, seed) {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  const random = randomSource(seed);
  const pick = (min, max) => min + Math.floor(random() * (max - min + 1));

  function rect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h));
  }

  // Scan one row at a time to preserve a crisp stepped edge on every slope.
  function polygon(points, color) {
    const low = Math.max(0, Math.floor(Math.min(...points.map((p) => p[1]))));
    const high = Math.min(HEIGHT, Math.ceil(Math.max(...points.map((p) => p[1]))));
    ctx.fillStyle = color;
    for (let y = low; y < high; y++) {
      const intersections = [];
      for (let i = 0; i < points.length; i++) {
        const [ax, ay] = points[i],
          [bx, by] = points[(i + 1) % points.length];
        const scan = y + 0.5;
        if ((ay <= scan && by > scan) || (by <= scan && ay > scan)) {
          intersections.push(Math.round(ax + ((scan - ay) * (bx - ax)) / (by - ay)));
        }
      }
      intersections.sort((a, b) => a - b);
      for (let i = 0; i + 1 < intersections.length; i += 2) {
        ctx.fillRect(intersections[i], y, intersections[i + 1] - intersections[i], 1);
      }
    }
  }

  function sky(colors) {
    for (let i = 0; i < colors.length; i++) rect(0, i * 8, WIDTH, HEIGHT - i * 8, colors[i]);
  }

  function cloud(x, y, size, shadow, light) {
    const w = Math.floor(size / 2);
    rect(x, y, size + 2, 2, shadow);
    rect(x + 3, y - 2, size - 4, 2, light);
    rect(x + w - 2, y - 4, w, 3, light);
    rect(x + size - 5, y - 1, 8, 2, light);
  }

  function pine(x, floor, height, shadow, light, bark) {
    const w = Math.max(1, Math.round(height * 0.23));
    rect(x - 1, floor - height * 0.27, height < 11 ? 1 : 2, height * 0.27 + 1, bark);
    const top = floor - height;
    polygon(
      [
        [x, top],
        [x + 2, top + 3],
        [x + 1, top + 4],
        [x + w * 0.68, top + height * 0.44],
        [x + w * 0.38, top + height * 0.44],
        [x + w * 0.9, top + height * 0.65],
        [x + w * 0.48, top + height * 0.65],
        [x + w + 1, top + height * 0.82],
        [x, top + height * 0.87],
        [x - w - 1, top + height * 0.8],
        [x - w * 0.52, top + height * 0.64],
        [x - w, top + height * 0.61],
        [x - w * 0.44, top + height * 0.43],
        [x - w * 0.66, top + height * 0.41],
      ],
      shadow,
    );
    if (height >= 12) {
      polygon(
        [
          [x, top],
          [x + 1, top + height * 0.35],
          [x - w * 0.45, top + height * 0.4],
        ],
        light,
      );
      polygon(
        [
          [x, top + height * 0.4],
          [x - 1, top + height * 0.61],
          [x - w * 0.72, top + height * 0.59],
        ],
        light,
      );
      polygon(
        [
          [x - 1, top + height * 0.61],
          [x, top + height * 0.76],
          [x - w * 0.85, top + height * 0.77],
        ],
        light,
      );
    }
  }

  function highlands() {
    sky(['#74abab', '#8ebcb1', '#b1ccc0', '#d1d9bd', '#d8dcba']);
    cloud(pick(8, 20), 11, 21, '#acc9bb', '#deead0');
    cloud(pick(63, 76), 9, 14, '#abc7be', '#e1e9ce');
    const distant = pick(32, 44);
    polygon(
      [
        [0, 28],
        [9, 23],
        [18, 30],
        [distant, 15],
        [distant + 9, 22],
        [58, 21],
        [70, 29],
        [86, 20],
        [96, 24],
        [96, 50],
        [0, 50],
      ],
      '#8aa795',
    );
    polygon(
      [
        [distant, 15],
        [distant + 16, 28],
        [distant + 6, 26],
        [distant + 1, 20],
        [distant - 3, 23],
      ],
      '#77988d',
    );
    polygon(
      [
        [0, 35],
        [16, 27],
        [28, 35],
        [42, 29],
        [55, 35],
        [75, 24],
        [88, 21],
        [96, 23],
        [96, 51],
        [0, 51],
      ],
      '#6c9481',
    );
    polygon(
      [
        [0, 31],
        [9, 30],
        [20, 34],
        [34, 39],
        [50, 39],
        [63, 37],
        [84, 29],
        [96, 28],
        [96, 54],
        [0, 54],
      ],
      '#557e66',
    );
    for (let x = -2; x < 104; x += pick(2, 4)) {
      const base = Math.floor(37 + Math.sin((x - 18) / 20) * 4);
      pine(x, base, pick(3, 6), '#547c65', '#71936c', '#57785f');
    }
    polygon(
      [
        [0, 39],
        [20, 39],
        [37, 42],
        [63, 42],
        [80, 38],
        [96, 35],
        [96, 64],
        [0, 64],
      ],
      '#89aaa0',
    );
    polygon(
      [
        [0, 42],
        [17, 42],
        [35, 43],
        [70, 43],
        [90, 38],
        [96, 39],
        [96, 64],
        [0, 64],
      ],
      '#5a9997',
    );
    for (let i = 0; i < 52; i++)
      rect(pick(0, 92), pick(44, 63), pick(1, 7), 1, random() < 0.5 ? '#8eb4a5' : '#6eaaa2');
    polygon(
      [
        [0, 34],
        [10, 35],
        [28, 41],
        [39, 45],
        [32, 47],
        [49, 50],
        [60, 54],
        [44, 55],
        [20, 58],
        [0, 59],
      ],
      '#849b68',
    );
    polygon(
      [
        [0, 38],
        [11, 38],
        [29, 44],
        [23, 46],
        [42, 49],
        [46, 51],
        [15, 53],
        [0, 53],
      ],
      '#507950',
    );
    polygon(
      [
        [96, 43],
        [86, 44],
        [83, 47],
        [75, 49],
        [82, 50],
        [72, 53],
        [96, 51],
      ],
      '#758951',
    );
    for (const [x, f, h] of [
      [8, 44, 17],
      [18, 45, 12],
      [24, 47, 12],
      [2, 49, 15],
      [33, 49, 8],
      [91, 46, 11],
      [85, 48, 7],
    ]) {
      pine(x, f, h + pick(-2, 2), '#355d46', '#4e7954', '#5c6550');
    }
    polygon(
      [
        [0, 51],
        [10, 50],
        [22, 54],
        [29, 55],
        [36, 59],
        [51, 61],
        [66, 64],
        [0, 64],
      ],
      '#395e48',
    );
    for (let i = 0; i < 37; i++) rect(pick(0, 18), pick(55, 63), pick(1, 3), 1, '#60805a');
    pine(8, 59, 26, '#284d3c', '#3b6248', '#5d5a40');
    pine(0, 60, 24, '#294d3b', '#3f674b', '#4e5941');
  }

  function mesa() {
    sky(['#ce957d', '#e0a480', '#edb78a', '#f0c995', '#ead39d']);
    const sunX = pick(40, 65);
    rect(sunX - 4, 10, 7, 9, '#ffdb9c');
    rect(sunX - 5, 12, 9, 5, '#ffdb9c');
    rect(pick(4, 15), 9, 22, 1, '#eac09c');
    rect(pick(56, 70), 17, 19, 1, '#f5cc9b');
    polygon(
      [
        [0, 27],
        [6, 27],
        [9, 24],
        [22, 24],
        [24, 28],
        [30, 29],
        [32, 32],
        [46, 32],
        [50, 28],
        [65, 28],
        [68, 32],
        [77, 31],
        [82, 26],
        [96, 26],
        [96, 50],
        [0, 50],
      ],
      '#c69780',
    );
    polygon(
      [
        [0, 37],
        [20, 34],
        [29, 37],
        [43, 34],
        [59, 38],
        [71, 34],
        [96, 31],
        [96, 54],
        [0, 54],
      ],
      '#ba8873',
    );
    function butte(x, floor, w, h) {
      const rim = floor - h;
      polygon(
        [
          [x, floor],
          [x + w * 0.18, rim + h * 0.75],
          [x + w * 0.26, rim + h * 0.38],
          [x + w * 0.28, rim + 3],
          [x + w * 0.23, rim + 3],
          [x + w * 0.27, rim],
          [x + w * 0.74, rim],
          [x + w * 0.77, rim + 3],
          [x + w * 0.73, rim + 3],
          [x + w * 0.79, rim + h * 0.59],
          [x + w * 0.86, rim + h * 0.75],
          [x + w, floor],
        ],
        '#bd7852',
      );
      polygon(
        [
          [x + w * 0.58, rim + 2],
          [x + w * 0.76, rim + 2],
          [x + w * 0.79, rim + h * 0.59],
          [x + w * 0.86, rim + h * 0.75],
          [x + w, floor],
          [x + w * 0.59, floor],
          [x + w * 0.63, rim + h * 0.69],
        ],
        '#975e4f',
      );
      rect(x + w * 0.27, rim, w * 0.46, 2, '#e0a06a');
      rect(x + w * 0.29, rim + 5, w * 0.28, 1, '#c98a5c');
      rect(x + w * 0.27, rim + h * 0.45, w * 0.31, 1, '#d89760');
      rect(x + w * 0.19, rim + h * 0.74, w * 0.33, 1, '#d09361');
    }
    butte(pick(-12, -7), 40, 38, 25);
    butte(pick(14, 20), 42, 23, 16);
    butte(pick(56, 65), 40, 21, 14);
    butte(pick(70, 77), 40, 33, 22);
    polygon(
      [
        [0, 38],
        [8, 39],
        [20, 37],
        [35, 40],
        [46, 39],
        [56, 41],
        [70, 37],
        [81, 39],
        [96, 36],
        [96, 64],
        [0, 64],
      ],
      '#d39b6b',
    );
    polygon(
      [
        [40, 40],
        [49, 40],
        [52, 42],
        [45, 43],
        [57, 46],
        [51, 48],
        [69, 51],
        [61, 54],
        [77, 59],
        [74, 64],
        [43, 64],
        [64, 59],
        [47, 55],
        [53, 51],
        [39, 48],
        [47, 46],
        [38, 43],
        [45, 42],
      ],
      '#e8b87e',
    );
    polygon(
      [
        [0, 41],
        [15, 41],
        [20, 44],
        [30, 45],
        [23, 47],
        [34, 48],
        [28, 50],
        [2, 50],
        [0, 51],
      ],
      '#bd8660',
    );
    polygon(
      [
        [0, 51],
        [14, 53],
        [28, 52],
        [38, 56],
        [49, 56],
        [58, 60],
        [75, 62],
        [84, 64],
        [0, 64],
      ],
      '#b47b55',
    );
    polygon(
      [
        [0, 54],
        [8, 56],
        [23, 56],
        [38, 60],
        [52, 62],
        [66, 64],
        [0, 64],
      ],
      '#92654e',
    );
    for (let i = 0; i < 54; i++)
      rect(pick(0, 92), pick(46, 63), pick(1, 3), 1, random() < 0.5 ? '#c18759' : '#dda874');
    const x = pick(9, 17);
    rect(x, 39, 2, 17, '#5b644d');
    rect(x - 4, 42, 2, 5, '#737b54');
    rect(x - 3, 46, 4, 2, '#677351');
    rect(x + 3, 43, 2, 6, '#656e50');
    rect(x + 1, 48, 3, 2, '#5b644d');
    rect(x, 40, 1, 14, '#85885a');
    rect(85, 44, 1, 5, '#7e7e59');
  }

  function alpine() {
    sky(['#718faa', '#90abc1', '#abc2cd', '#c4d2d0', '#d1dad2']);
    cloud(pick(6, 15), 12, 21, '#b5c6ca', '#dee3d8');
    cloud(pick(58, 73), 8, 16, '#a8beca', '#d4e0dc');
    polygon(
      [
        [0, 29],
        [11, 21],
        [18, 24],
        [36, 12],
        [54, 26],
        [67, 20],
        [79, 25],
        [93, 15],
        [96, 18],
        [96, 50],
        [0, 50],
      ],
      '#91a9b8',
    );
    const peak = pick(41, 52);
    polygon(
      [
        [0, 44],
        [12, 35],
        [22, 34],
        [peak - 9, 19],
        [peak, 7],
        [peak + 8, 20],
        [peak + 14, 22],
        [peak + 22, 33],
        [78, 34],
        [96, 44],
        [96, 64],
        [0, 64],
      ],
      '#a3b6bf',
    );
    polygon(
      [
        [peak, 7],
        [peak + 8, 20],
        [peak + 14, 22],
        [peak + 22, 33],
        [81, 40],
        [68, 38],
        [57, 32],
        [peak + 4, 21],
        [peak + 2, 22],
      ],
      '#708ca0',
    );
    polygon(
      [
        [peak, 7],
        [peak + 8, 20],
        [peak + 5, 18],
        [peak + 4, 21],
        [peak, 15],
        [peak - 2, 21],
        [peak - 5, 19],
        [peak - 9, 24],
        [peak - 10, 23],
      ],
      '#eff1e7',
    );
    polygon(
      [
        [peak, 8],
        [peak - 1, 14],
        [peak - 5, 17],
        [peak - 6, 21],
        [peak - 11, 25],
        [peak - 13, 26],
        [peak - 17, 32],
        [peak - 22, 34],
      ],
      '#cedad9',
    );
    polygon(
      [
        [10, 40],
        [17, 34],
        [29, 19],
        [34, 23],
        [43, 36],
        [51, 43],
        [0, 53],
      ],
      '#8b9fac',
    );
    polygon(
      [
        [29, 19],
        [34, 23],
        [43, 36],
        [32, 30],
        [31, 25],
      ],
      '#6c8597',
    );
    polygon(
      [
        [29, 19],
        [34, 23],
        [34, 25],
        [31, 23],
        [29, 25],
        [28, 23],
        [23, 29],
      ],
      '#e6eae1',
    );
    polygon(
      [
        [55, 39],
        [66, 29],
        [76, 19],
        [84, 28],
        [96, 36],
        [96, 48],
        [54, 49],
      ],
      '#a1b1b8',
    );
    polygon(
      [
        [76, 19],
        [84, 28],
        [96, 36],
        [90, 36],
        [84, 33],
        [78, 27],
      ],
      '#6f8999',
    );
    polygon(
      [
        [76, 19],
        [82, 26],
        [79, 25],
        [78, 27],
        [76, 23],
        [73, 27],
        [71, 26],
        [66, 30],
      ],
      '#e4ebe6',
    );
    polygon(
      [
        [0, 32],
        [10, 33],
        [28, 40],
        [44, 42],
        [61, 39],
        [76, 34],
        [91, 36],
        [96, 33],
        [96, 55],
        [0, 55],
      ],
      '#748e91',
    );
    for (let x = -2; x < 102; x += pick(2, 4)) {
      const base = Math.floor(39 + Math.sin((x - 10) / 20) * 4);
      pine(x, base, pick(3, 6), '#678589', '#8da39e', '#698186');
    }
    polygon(
      [
        [0, 38],
        [18, 40],
        [36, 44],
        [52, 45],
        [76, 40],
        [96, 39],
        [96, 64],
        [0, 64],
      ],
      '#bac8c7',
    );
    polygon(
      [
        [0, 43],
        [26, 43],
        [45, 47],
        [43, 49],
        [57, 51],
        [66, 54],
        [58, 57],
        [87, 64],
        [0, 64],
      ],
      '#6c939c',
    );
    for (let i = 0; i < 35; i++) rect(pick(3, 40), pick(48, 63), pick(2, 6), 1, '#a6bcc0');
    polygon(
      [
        [0, 47],
        [12, 49],
        [23, 51],
        [20, 52],
        [33, 54],
        [42, 58],
        [28, 59],
        [53, 64],
        [0, 64],
      ],
      '#d3d9cc',
    );
    polygon(
      [
        [96, 44],
        [86, 44],
        [83, 47],
        [69, 51],
        [62, 54],
        [72, 57],
        [55, 61],
        [54, 64],
        [96, 64],
      ],
      '#cbd4cc',
    );
    for (const [x, y, h] of [
      [8, 50, 16],
      [17, 52, 12],
      [26, 55, 10],
      [81, 50, 12],
      [88, 49, 13],
      [94, 47, 13],
    ]) {
      pine(x, y, h + pick(-2, 2), '#45636a', '#718781', '#536b6d');
    }
    polygon(
      [
        [0, 53],
        [8, 54],
        [14, 56],
        [25, 56],
        [34, 60],
        [40, 60],
        [49, 64],
        [0, 64],
      ],
      '#889d9b',
    );
    pine(5, 61, 23, '#344f59', '#587477', '#435b62');
    pine(93, 63, 25, '#354f59', '#5c797b', '#435c60');
    rect(90, 52, 3, 1, '#afc1bc');
  }

  if (preset === 'mesa') mesa();
  else if (preset === 'alpine') alpine();
  else highlands();
}
