import assert from 'node:assert/strict';

// A v0.4 database already has the region index. The point-store migration
// preserves that index and commits the player's first pin on the same database.
async function verifyAtlasMigration(browser, url) {
  const page = await browser.newPage();
  try {
    await page.goto(new URL('/assets/voxelia.svg', url).href);
    const result = await page.evaluate(async () => {
      await new Promise((resolve, reject) => {
        const r = indexedDB.open('voxelia-worlds', 2);
        r.onupgradeneeded = () => {
          const db = r.result;
          db.createObjectStore('worlds', { keyPath: 'id' });
          db.createObjectStore('players', { keyPath: 'worldId' });
          const edits = db.createObjectStore('edits', { keyPath: ['worldId', 'key'] });
          edits.createIndex('byWorld', 'worldId');
          edits.createIndex('byRegion', ['worldId', 'region']);
          edits.put({ worldId: 'lake-tahoe', key: '3,99,4', block: 6, region: '0,0' });
        };
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
          r.result.close();
          resolve();
        };
      });
      const { openWorldStorage } = await import('/src/storage.js');
      const db = await openWorldStorage();
      const marker = { id: 'camp', name: 'Camp', x: '3', z: '4' };
      await db.putAtlasPoint('lake-tahoe', marker);
      return [
        db.persistent,
        await db.loadNearbyEdits('lake-tahoe', 3, 4),
        await db.listAtlasPoints('lake-tahoe'),
      ];
    });
    assert.deepEqual(result, [
      true,
      { '3,99,4': 6 },
      [{ id: 'camp', name: 'Camp', x: '3', z: '4' }],
    ]);
  } finally {
    await page.close();
  }
}

// Work in a fresh browser profile. Use the atlas to travel far enough that a
// double would silently collapse thousands of individually addressable blocks.
export async function verifyAtlas(browser) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 720 } });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const errors = [],
      surveyFetches = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (req) => {
      if (req.url().includes('/assets/tahoe/') && !req.url().endsWith('.webp'))
        surveyFetches.push(req.url());
    });
    const url = process.env.VOXELIA_URL || 'http://127.0.0.1:4173';
    await verifyAtlasMigration(browser, url);
    // Start with a v0.3 database, including an air edit with no region metadata.
    await page.goto(new URL('/assets/voxelia.svg', url).href);
    await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const r = indexedDB.open('voxelia-worlds', 1);
          r.onupgradeneeded = () => {
            const db = r.result;
            db.createObjectStore('worlds', { keyPath: 'id' });
            db.createObjectStore('players', { keyPath: 'worldId' });
            const edits = db.createObjectStore('edits', { keyPath: ['worldId', 'key'] });
            edits.createIndex('byWorld', 'worldId');
            edits.put({ worldId: 'alder-reach', key: '1800,155,1900', block: 0 });
          };
          r.onerror = () => reject(r.error);
          r.onsuccess = () => {
            r.result.close();
            resolve();
          };
        }),
    );
    await page.goto(url);
    await page.getByRole('button', { name: /Lake Tahoe Basin/ }).click();
    assert.match(await page.locator('#size-meta').innerText(), /10²⁰ × 2048 × 10²⁰/);
    await page.waitForFunction(() => document.querySelector('.survey-map img')?.naturalWidth > 0);
    assert.equal(surveyFetches.length, 0);
    const classic = await page.evaluate(async () => {
      const { openWorldStorage } = await import('/src/storage.js');
      return (await (await openWorldStorage()).loadSession('alder-reach')).edits;
    });
    assert.deepEqual(classic, { '1800,155,1900': 0 });
    await page.locator('#launch').press('Enter');
    await page.waitForFunction(() =>
      /Y \d+/.test(document.querySelector('#hud-position').textContent),
    );
    const openAtlas = async () => {
      await page.keyboard.press('m');
      await page.getByRole('dialog', { name: 'World atlas' }).waitFor();
    };
    const travel = async () => {
      await page.getByRole('button', { name: 'Travel here' }).press('Enter');
      await page.getByRole('dialog', { name: 'World atlas' }).waitFor({ state: 'hidden' });
    };
    await openAtlas();
    const map = page.getByRole('button', { name: 'Choose a point on the relief map' });
    assert.ok((await page.getByRole('dialog').boundingBox()).width > 900);
    await map.press('Enter');
    assert.equal(await page.locator('#travel-x').inputValue(), '0');
    assert.equal(await page.locator('#travel-z').inputValue(), '6144');
    const beforeZoom = await page.locator('.atlas-scale').innerText();
    await page.getByRole('button', { name: 'Zoom in' }).press('Enter');
    assert.notEqual(await page.locator('.atlas-scale').innerText(), beforeZoom);
    await map.press('ArrowRight');
    await map.press('Enter');
    const afterPan = await page.locator('#travel-x').inputValue();
    assert.ok(Number(afterPan) > 0);
    const box = await map.boundingBox();
    const mx = box.x + box.width * 0.24,
      my = box.y + box.height * 0.38;
    await page.mouse.move(mx, my);
    await page.mouse.down();
    await page.mouse.move(mx + 90, my + 60, { steps: 6 });
    await page.mouse.up();
    assert.equal(await page.locator('#travel-x').inputValue(), afterPan);
    await map.press('Enter');
    assert.ok(Number(await page.locator('#travel-x').inputValue()) < Number(afterPan));
    await map.press('Home');
    await map.press('Enter');
    assert.equal(await page.locator('#travel-x').inputValue(), '0');
    await page.locator('button.map-entry').filter({ hasText: 'Freel Peak' }).press('Enter');
    const peakX = await page.locator('#travel-x').inputValue(),
      peakZ = await page.locator('#travel-z').inputValue();
    await travel();
    await page.waitForFunction(
      ([x, z]) => {
        const hud = document.querySelector('#hud-position').textContent;
        return (
          hud.includes('X ' + x + ' ') &&
          hud.includes('Z ' + z) &&
          Number(hud.match(/Y (\d+)/)?.[1]) > 1800
        );
      },
      [peakX, peakZ],
    );
    await openAtlas();
    await page.locator('button.map-entry').filter({ hasText: 'Lake Tahoe Airport' }).press('Enter');
    await page.waitForFunction(
      () => document.querySelector('.atlas-airport')?.naturalHeight === 2048,
    );
    await travel();
    await page.waitForFunction(() => {
      const hud = document.querySelector('#hud-position').textContent;
      const y = Number(hud.match(/Y (\d+)/)?.[1]);
      return hud.includes('X 6406 ') && hud.includes('Z 20913') && y === 570;
    });
    // Walk west toward the terminal without jumping over an apron terrace.
    await page.keyboard.down('w');
    try {
      await page.waitForFunction(() => {
        const hud = document.querySelector('#hud-position').textContent;
        const m = hud.match(/X (\d+)\s+Y (\d+)\s+Z (\d+)/);
        return m && Number(m[1]) <= 6396 && Number(m[2]) === 570 && Number(m[3]) === 20913;
      });
    } finally {
      await page.keyboard.up('w');
    }
    const x = '49999999999999999996',
      z = '-49999999999999999996';
    await page.evaluate(
      async ([x, z]) => {
        const { openWorldStorage } = await import('/src/storage.js');
        const db = await openWorldStorage();
        await db.saveEdits('lake-tahoe', [
          [x + ',2013,' + z, 3],
          [x + ',2014,' + z, 13],
          [BigInt(x) + 1n + ',2014,' + z, 18],
        ]);
      },
      [x, z],
    );
    await openAtlas();
    await page.locator('#travel-x').fill('50000000000000000000');
    await page.getByRole('button', { name: 'Travel here' }).press('Enter');
    await page.waitForFunction(
      () => document.querySelector('.travel-form .form-error').textContent.length > 0,
    );
    await page.locator('#travel-x').fill(x);
    await page.locator('#travel-z').fill(z);
    await page.getByLabel('Point name').fill('Edge camp');
    await page.getByRole('button', { name: 'Save point', exact: true }).press('Enter');
    await page.getByRole('button', { name: 'Update point', exact: true }).waitFor();
    await page.getByLabel('Point name').fill('North ridge');
    await page.getByRole('button', { name: 'Update point', exact: true }).press('Enter');
    await page.locator('.atlas-saved-list button').filter({ hasText: 'North ridge' }).waitFor();
    await page.getByRole('button', { name: 'My position', exact: true }).press('Enter');
    await page
      .locator('.atlas-saved-list button')
      .filter({ hasText: 'North ridge' })
      .press('Enter');
    assert.deepEqual(
      [await page.locator('#travel-x').inputValue(), await page.locator('#travel-z').inputValue()],
      [x, z],
    );
    await travel();
    const atEdge = ([x, z]) => {
      const hud = document.querySelector('#hud-position').textContent;
      return hud.includes('X ' + x + ' ') && hud.includes('Z ' + z);
    };
    await page.waitForFunction(atEdge, [x, z]);
    await page.keyboard.down('ArrowDown');
    try {
      await page.waitForFunction(() =>
        document.querySelector('#hud-mode').textContent.includes('Brick'),
      );
    } finally {
      await page.keyboard.up('ArrowDown');
    }
    await page.mouse.down({ button: 'left' });
    await page.mouse.up({ button: 'left' });
    await page.waitForFunction(
      async ([x, z]) => {
        const { openWorldStorage } = await import('/src/storage.js');
        const db = await openWorldStorage();
        const edits = await db.loadNearbyEdits('lake-tahoe', x, z);
        return edits[x + ',2014,' + z] === 0 && edits[BigInt(x) + 1n + ',2014,' + z] === 18;
      },
      [x, z],
      { polling: 200 },
    );
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Return to launcher' }).click();
    await page.reload();
    await page.locator('#launch').press('Enter');
    await page.waitForFunction(atEdge, [x, z]);
    await openAtlas();
    await page
      .locator('.atlas-saved-list button')
      .filter({ hasText: 'North ridge' })
      .press('Enter');
    assert.deepEqual(
      [await page.locator('#travel-x').inputValue(), await page.locator('#travel-z').inputValue()],
      [x, z],
    );
    await page.getByRole('button', { name: 'Remove point' }).press('Enter');
    await page.getByText('Removed North ridge.').waitFor();
    assert.equal(await page.locator('.atlas-saved-list button').count(), 0);
    const saved = await page.evaluate(
      async ({ x, z }) => {
        const { openWorldStorage } = await import('/src/storage.js');
        const db = await openWorldStorage();
        const keys = [
          [x + ',1750,' + z, 13],
          [BigInt(x) + 1n + ',1750,' + z, 0],
        ];
        await db.saveEdits('atlas-paging-test', [...keys, ['8,100,8', 4]]);
        return await db.loadNearbyEdits('atlas-paging-test', x, z);
      },
      { x, z },
    );
    assert.deepEqual(saved, { [x + ',1750,' + z]: 13, [BigInt(x) + 1n + ',1750,' + z]: 0 });
    await page.getByRole('button', { name: 'Close dialog' }).press('Enter');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Return to launcher' }).press('Enter');
    await page.getByRole('button', { name: 'Create world' }).click();
    await page.getByLabel('World name').fill('Ridge survey');
    await page.getByRole('button', { name: 'Generate world' }).click();
    await page.waitForFunction(
      () => document.querySelector('#world-title').textContent === 'Ridge survey',
    );
    await page.locator('#launch').press('Enter');
    await page.waitForFunction(
      () =>
        !document.querySelector('#play-screen').hidden &&
        !document.querySelector('#launch').disabled,
    );
    await openAtlas();
    await page
      .getByRole('button', { name: 'Choose a point on the coordinate grid' })
      .press('Enter');
    await page.getByLabel('Point name').fill('Ridge shelter');
    await page.getByRole('button', { name: 'Save point', exact: true }).press('Enter');
    await page.getByText('Saved Ridge shelter.').waitFor();
    const perWorld = await page.evaluate(async () => {
      const { openWorldStorage } = await import('/src/storage.js');
      const db = await openWorldStorage();
      return [
        await db.listAtlasPoints('lake-tahoe'),
        await db.listAtlasPoints(JSON.parse(localStorage.getItem('voxelia.selected'))),
      ];
    });
    assert.deepEqual(perWorld[0], []);
    assert.equal(perWorld[1][0].name, 'Ridge shelter');
    assert.deepEqual(errors, []);
    console.log(
      'Passed Tahoe launch, map pan and zoom, personal points, summit travel, a level walk across the airport apron, world-edge editing and reload, and regional IndexedDB reads.',
    );
  } finally {
    await context.close();
  }
}
