import assert from 'node:assert/strict';

export async function verifyWorldClock(browser) {
  const context = await browser.newContext({ viewport: { width: 880, height: 580 } });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(process.env.VOXELIA_URL || 'http://127.0.0.1:4173');
    const openClock = async () => {
      await page.getByRole('button', { name: 'Launch world' }).click();
      await page.waitForFunction(
        () =>
          !document.querySelector('#play-screen').hidden &&
          /Y \d+/.test(document.querySelector('#hud-position').textContent),
      );
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').getByRole('button', { name: 'Settings' }).click();
      await page.getByLabel('Advance time automatically').waitFor();
    };
    const leave = async () => {
      await page.getByRole('button', { name: 'Done', exact: true }).click();
      await page.getByRole('button', { name: 'Return to launcher' }).click();
    };
    await page.locator('.world-row').first().waitFor();
    await openClock();
    const phases = ['Dawn', 'Day', 'Dusk', 'Night'];
    for (const [i, phase] of phases.entries()) {
      const input = page.getByRole('spinbutton', { name: phase + ' duration in seconds' });
      await input.fill(String(10 + i));
      await input.press('Tab');
    }
    await page.getByRole('slider', { name: 'Time of day' }).press('Home');
    const auto = page.getByLabel('Advance time automatically');
    assert.equal(await auto.isChecked(), false);
    await leave();
    await page.reload();
    await openClock();
    assert.equal(await auto.isChecked(), false);
    assert.equal(await page.getByRole('slider', { name: 'Time of day' }).inputValue(), '0');
    for (const [i, phase] of phases.entries()) {
      assert.equal(
        await page.getByLabel(phase + ' duration in seconds').inputValue(),
        String(10 + i),
      );
    }
    await leave();
    await page.locator('.world-row').nth(1).click();
    await openClock();
    assert.equal(await auto.isChecked(), true, 'A different world keeps its own clock');
    assert.equal(await page.getByLabel('Day duration in seconds').inputValue(), '360');
    assert.deepEqual(errors, []);
    console.log(
      'Passed manual time, independent phase durations, world-specific settings, and reload.',
    );
  } finally {
    await context.close();
  }
}
