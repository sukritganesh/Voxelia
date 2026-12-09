import assert from 'node:assert/strict';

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
    await page.getByRole('button', { name: 'Choose a point on the relief map' }).press('Enter');
    assert.equal(await page.locator('#travel-x').inputValue(), '0');
    assert.equal(await page.locator('#travel-z').inputValue(), '6144');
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
    assert.deepEqual(errors, []);
    console.log(
      'Passed Tahoe launch, summit travel, world-edge editing and reload, and regional IndexedDB reads.',
    );
  } finally {
    await context.close();
  }
}
