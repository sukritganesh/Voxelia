import assert from 'node:assert/strict';

export async function verifyPortoLuma(browser) {
  const context = await browser.newContext({ viewport: { width: 880, height: 600 } });
  const page = await context.newPage();
  page.setDefaultTimeout(55_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.url().includes('/assets/luma/') && response.status() >= 400)
      errors.push(response.url());
  });
  const hud = page.locator('#hud-position');
  const mode = page.locator('#hud-mode');
  const atlas = page.getByRole('dialog', { name: 'World atlas' });
  async function travel(name) {
    await page.keyboard.press('m');
    await atlas.waitFor();
    await atlas.locator('button.map-entry').filter({ hasText: name }).press('Enter');
    const x = await page.locator('#travel-x').inputValue();
    const z = await page.locator('#travel-z').inputValue();
    await page.waitForFunction(() => document.querySelector('.atlas-town')?.naturalWidth > 0);
    await atlas.getByRole('button', { name: 'Travel here' }).press('Enter');
    await atlas.waitFor({ state: 'hidden' });
    await hud.filter({ hasText: new RegExp('X ' + x + '\\s+Y \\d+\\s+Z ' + z + '\\b') }).waitFor();
  }
  async function hold(keys, until) {
    for (const key of keys) await page.keyboard.down(key);
    try {
      await until();
    } finally {
      for (const key of keys) await page.keyboard.up(key);
    }
  }
  try {
    await page.goto(process.env.VOXELIA_URL || 'http://127.0.0.1:4173');
    await page.getByRole('button', { name: /Porto Luma/ }).click();
    assert.equal(await page.locator('#world-title').innerText(), 'Porto Luma');
    assert.equal(
      await page.evaluate(() => JSON.parse(localStorage.getItem('voxelia.selected'))),
      'porto-luma',
    );
    await page.locator('#launch').press('Enter');
    await hud.filter({ hasText: /X 51\s+Y 70\s+Z 28\b/ }).waitFor();

    // Start at the quay, walk toward the end of its stepped pier and board
    // the runabout directly from land using the in-game controls.
    await hold(['w'], () =>
      page.waitForFunction(() => {
        const z = Number(
          document.querySelector('#hud-position').textContent.match(/Z (-?\d+)/)?.[1],
        );
        return z <= 25;
      }),
    );
    await hold(['w', 'd'], () => mode.filter({ hasText: 'Board Mahogany runabout' }).waitFor());
    await page.keyboard.press('g');
    await mode.filter({ hasText: 'Disembark' }).waitFor();
    await page.keyboard.press('x');
    await mode.filter({ hasText: 'Disembark' }).waitFor({ state: 'hidden' });

    await travel('Palm Avenue Motor Court');
    await mode.filter({ hasText: 'Drive Compact hatchback' }).waitFor();
    await page.keyboard.press('g');
    await mode.filter({ hasText: 'W/S drive' }).waitFor();
    await hold(['w'], () =>
      page.waitForFunction(() => {
        const z = Number(
          document.querySelector('#hud-position').textContent.match(/Z (-?\d+)/)?.[1],
        );
        return z >= 44;
      }),
    );
    await page.keyboard.press('g');
    await mode.filter({ hasText: 'W/S drive' }).waitFor({ state: 'hidden' });

    await travel('Hibiscus Bay Jetty');
    // Face east along the jetty, then step off its south side and swim
    // toward the floatplane. Follow the live HUD across frame rates.
    await hold(['w'], () =>
      page.waitForFunction(
        () =>
          Number(document.querySelector('#hud-position').textContent.match(/X (-?\d+)/)?.[1]) >=
          565,
      ),
    );
    await hold(['d'], () =>
      page.waitForFunction(
        () =>
          Number(document.querySelector('#hud-position').textContent.match(/Z (-?\d+)/)?.[1]) >=
          -3355,
      ),
    );
    await mode.filter({ hasText: 'Pilot Highwing 172 Floatplane' }).waitFor();
    await page.keyboard.press('g');
    const panel = page.locator('#flight-panel');
    await panel.waitFor();
    await panel.locator('#flight-name').filter({ hasText: 'Highwing 172 Floatplane' }).waitFor();
    await panel.locator('#flight-state').filter({ hasText: 'On water' }).waitFor();
    await mode.filter({ hasText: 'Space idle on water' }).waitFor();
    const view = page.locator('#view-label');
    assert.equal(await view.innerText(), 'Third person');
    await page.keyboard.press('v');
    await view.filter({ hasText: 'First person' }).waitFor();
    await page.keyboard.press('v');
    await view.filter({ hasText: 'Third person' }).waitFor();
    await page.keyboard.press('g');
    await panel.waitFor({ state: 'hidden' });
    await page.keyboard.press('e');
    const palette = page.getByRole('dialog', { name: 'Material palette' });
    await palette.getByRole('button', { name: 'Furniture', exact: true }).click();
    await palette.getByRole('button', { name: 'Equip Kitchen sink', exact: true }).press('Enter');
    await page.keyboard.press('e');
    await page.locator('#hud-material').filter({ hasText: 'Kitchen sink' }).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      'Passed Porto Luma launch, Grand Canal runabout, hatchback drive, Hibiscus Bay floatplane boarding and camera views, and furniture selection.',
    );
  } catch (error) {
    const state = await page.evaluate(() => ({
      hud: document.querySelector('#hud-position')?.textContent,
      mode: document.querySelector('#hud-mode')?.textContent,
      notice: document.querySelector('#notice')?.textContent,
      dialog: document.querySelector('dialog[open] h2')?.textContent,
    }));
    throw new Error(error.message + '\n' + JSON.stringify({ ...state, errors }), { cause: error });
  } finally {
    await context.close();
  }
}
