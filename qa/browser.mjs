import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { verifyExpedition } from './expedition.mjs';
import { verifyFieldTools } from './field-tools.mjs';
import { verifyWorkshop } from './workshop.mjs';
import { verifyGardenLights } from './garden-lights.mjs';
import { verifyWorldClock } from './clock.mjs';
import { verifyWildlife } from './wildlife.mjs';
import { verifyFluids } from './fluids.mjs';
import { verifySandbox } from './sandbox.mjs';
import { verifyAtlas } from './atlas.mjs';
import { verifySouthShore } from './south-shore.mjs';
import { verifyPortoLuma } from './porto-luma.mjs';

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_BIN || undefined,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});

try {
  const context = await browser.newContext({ viewport: { width: 960, height: 680 } });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  const launch = async () => {
    // Center the pointer before entering so neither mouse locking nor drag-look
    // changes the saved viewing angle when a button is pressed.
    await page.mouse.move(480, 340);
    await page.locator('#launch').press('Enter');
    await page.waitForFunction(
      () =>
        !document.querySelector('#play-screen').hidden &&
        document.querySelector('#hud-position').textContent.includes('Y '),
    );
  };
  const waitForTarget = (name) =>
    page.waitForFunction(
      (material) => document.querySelector('#hud-mode').textContent.includes(material),
      name,
    );
  const pressMouse = (button) => page.mouse.click(480, 340, { button });
  const openStore = () =>
    page.evaluateHandle(async () =>
      (await import(new URL('src/storage.js', document.baseURI))).openWorldStorage(),
    );

  await page.goto(process.env.VOXELIA_URL || 'http://127.0.0.1:4173');
  await page.locator('.world-row').first().waitFor();
  await page.getByRole('button', { name: 'Create world' }).click();
  await page.getByLabel('World name').fill('Kiln Yard');
  await page.getByLabel('Sea level').fill('768');
  await page.getByRole('button', { name: 'Lake Tahoe', exact: true }).click();
  assert.equal(await page.getByLabel('Sea level').isDisabled(), true);
  await page.getByRole('button', { name: 'Mesa', exact: true }).click();
  assert.equal(await page.getByLabel('Sea level').inputValue(), '768');
  await page.getByLabel('World seed').fill('320886');
  await page.getByRole('button', { name: 'Generate world' }).click();
  await page.waitForFunction(
    () => document.querySelector('#world-title').textContent === 'Kiln Yard',
  );
  const worldId = await page.evaluate(() => JSON.parse(localStorage.getItem('voxelia.selected')));
  let store = await openStore();
  assert.equal(await store.evaluate((db) => db.persistent), true);

  // Fine flight control leaves room to release Space on a slow renderer.
  // Three blocks must fit below our feet and the floor must be within eye reach.
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('slider', { name: 'Flight speed' }).press('Home');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await launch();
  const firstCanvas = await page.locator('#game-canvas').elementHandle();
  const altitude = await page
    .locator('#hud-position')
    .evaluate((el) => Number(el.textContent.match(/Y (\d+)/)[1]));
  assert.ok(altitude >= 768);
  await page.keyboard.press('f');
  await page.keyboard.down('Space');
  await page.waitForFunction((base) => {
    const position = document.querySelector('#hud-position').textContent;
    return Number(position.match(/Y (\d+)/)[1]) >= base + 3;
  }, altitude);
  await page.keyboard.up('Space');
  await page.keyboard.down('ArrowDown');
  // The game periodically snapshots its pose. Poll the saved pitch to avoid a
  // frame-rate-dependent duration for the keyboard look control.
  const deadline = Date.now() + 30_000;
  const pitch = () =>
    store.evaluate(async (db, id) => {
      const { player } = await db.loadSession(id);
      return player?.pitch ?? 0;
    }, worldId);
  while ((await pitch()) >= -1.53) {
    assert.ok(Date.now() < deadline, 'Timed out aiming down at the build site');
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  await page.keyboard.up('ArrowDown');

  await page.keyboard.press('e');
  const palette = page.getByRole('dialog', { name: 'Material palette' });
  await palette.waitFor();
  await page.keyboard.press('4');
  await palette.getByRole('button', { name: 'Equip Copper plate', exact: true }).press('Enter');
  await page.keyboard.press('e');
  await palette.waitFor({ state: 'hidden' });
  const pillar = [
    ['2', 'Stone', 3],
    ['4', 'Copper plate', 27],
    ['8', 'Brick', 13],
  ];
  for (const [key, name] of pillar) {
    await page.keyboard.press(key);
    await pressMouse('right');
    await waitForTarget(name);
  }
  const edits = () => store.evaluate(async (db, id) => (await db.loadSession(id)).edits, worldId);
  const built = await edits();
  const cells = Object.keys(built)
    .map((key) => key.split(',').map(Number))
    .sort((a, b) => a[1] - b[1]);
  assert.equal(cells.length, 3);
  const [x, y, z] = cells[0];
  cells.forEach((cell, i) => {
    assert.deepEqual(cell, [x, y + i, z]);
    assert.equal(built[cell.join(',')], pillar[i][2]);
  });

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Return to launcher' }).click();
  // Simulate a retired canvas losing its GPU context between visits.
  await firstCanvas.evaluate((canvas) => {
    canvas.getContext('webgl').getExtension('WEBGL_lose_context')?.loseContext();
  });
  await launch();
  assert.equal(await firstCanvas.evaluate((canvas) => canvas.isConnected), false);
  await waitForTarget('Brick');
  assert.deepEqual(await edits(), built);
  await pressMouse('left');
  await waitForTarget('Copper plate');

  const remaining = { ...built, [cells[2].join(',')]: 0 };
  assert.deepEqual(await edits(), remaining);
  await page.reload();
  await page.waitForFunction(
    () => document.querySelector('#world-title').textContent === 'Kiln Yard',
  );
  store = await openStore();
  assert.deepEqual(await edits(), remaining);
  await launch();
  await waitForTarget('Copper plate');
  assert.deepEqual(errors, [], 'Browser reported errors');
  console.log(
    `Passed: created world, placed three-block pillar at ${x},${y},${z}, reopened, removed cap, and reloaded.`,
  );
  await context.close();
  await verifySandbox(browser);
  await verifyWorkshop(browser);
  await verifyExpedition(browser);
  await verifyFieldTools(browser);
  await verifyGardenLights(browser);
  await verifyWildlife(browser);
  await verifyFluids(browser);
  await verifyWorldClock(browser);
  await verifyAtlas(browser);
  await verifySouthShore(browser);
  await verifyPortoLuma(browser);
} finally {
  await browser.close();
}
