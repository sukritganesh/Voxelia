import assert from 'node:assert/strict';

export async function verifyAirfieldLighting(page) {
  const result = await page.evaluate(async () => {
    const { VoxelRenderer } = await import('/src/voxel-renderer.js');
    const { lightAt } = await import('/src/world-clock.js');
    const { viewBasis } = await import('/src/camera.js');
    const { BlockStore } = await import('/src/voxel-mesh.js');
    const { BLOCK: B, CHUNK_SIZE } = await import('/src/terrain.js');
    const floor = new Uint8Array(64 * CHUNK_SIZE ** 2);
    floor.fill(B.STONE, 63 * CHUNK_SIZE ** 2);
    floor.minY = 63;
    floor.maxY = 63;
    const store = new BlockStore({
      getChunk: () => floor,
      getColumn: () => ({ height: 63, surface: B.STONE }),
    });
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;width:240px;height:160px;left:-400px;top:0';
    document.body.append(canvas);
    const renderer = new VoxelRenderer(canvas, store, 'performance'),
      gl = renderer.gl;
    const put = (x, y, z, id) => {
      store.remember(x, y, z, id);
      renderer.invalidate(x, z);
    };
    const night = lightAt(0);
    function pixel(eye, basis, time, lighting) {
      // Edits on the other side of a chunk boundary may stream on the next frame.
      for (let i = 0; i < 5; i++) renderer.stream(eye, basis.forward);
      renderer.draw(eye, basis, null, time, false, null, lighting);
      const out = new Uint8Array(4);
      gl.readPixels(canvas.width >> 1, canvas.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
      return [...out];
    }
    try {
      put(2000, 64, 2004, B.BEACON);
      const ground = (time) =>
        pixel([2008.5, 68.5, 2004.5], viewBasis(0, -Math.PI / 2), time, night);
      const white = ground(0),
        away = ground(1.5),
        green = ground(3);
      put(2004, 64, 2004, B.BRICK);
      const blocked = ground(6);
      put(2004, 64, 2004, B.GLASS_PANE + 1);
      const transmitted = ground(6);
      put(2004, 64, 2004, B.METAL_SHEET + 1);
      const sheetShadow = ground(6);

      const watchEdge = (id) => {
        put(2012, 64, 2003, id);
        return pixel([2012.5, 64.54, 2007.5], viewBasis(0, 0), 2, night);
      };
      const runway = watchEdge(B.RUNWAY_LIGHT),
        taxi = watchEdge(B.TAXI_LIGHT),
        empty = watchEdge(B.AIR);

      const eye = [2008.45, 64.56, 2007.8],
        basis = viewBasis(0, 0);
      put(2008, 64, 2006, B.GLASS_PANE);
      function window(background) {
        put(2008, 64, 2004, background);
        return pixel(eye, basis, 0, lightAt(720));
      }
      const paneRed = window(B.BRICK),
        panePale = window(B.WHITE_PAINT);
      put(2008, 64, 2006, B.METAL_SHEET);
      const metalRed = window(B.BRICK),
        metalPale = window(B.WHITE_PAINT);
      put(2008, 64, 2006, B.GLASS);
      const cubeRed = window(B.BRICK),
        cubePale = window(B.WHITE_PAINT);
      put(2008, 64, 2006, B.AIR);
      const openRed = window(B.BRICK);
      return {
        transmitted,
        sheetShadow,
        runway,
        taxi,
        empty,
        openRed,
        white,
        away,
        green,
        blocked,
        paneRed,
        panePale,
        metalRed,
        metalPale,
        cubeRed,
        cubePale,
        error: gl.getError(),
      };
    } finally {
      renderer.dispose();
      canvas.remove();
    }
  });
  const message = JSON.stringify(result);
  assert.equal(result.error, 0, message);
  assert.ok(result.white[0] > result.away[0] + 25, message);
  assert.ok(
    result.green[1] > result.away[1] + 25 && result.green[1] > result.green[0] + 25,
    message,
  );
  assert.deepEqual(result.blocked, result.away, message);
  assert.deepEqual(result.sheetShadow, result.away, message);
  assert.deepEqual(result.transmitted, result.white, message);
  assert.ok(
    result.runway[0] > result.empty[0] + 60 && result.taxi[2] > result.empty[2] + 60,
    message,
  );
  assert.ok(result.runway[0] > result.taxi[0] + 45, message);
  const difference = (a, b) => Math.max(...a.slice(0, 3).map((v, i) => Math.abs(v - b[i])));
  assert.ok(difference(result.paneRed, result.panePale) > 12, message);
  assert.ok(difference(result.cubeRed, result.cubePale) > 12, message);
  assert.ok(difference(result.paneRed, result.openRed) > 3, message);
  assert.ok(difference(result.cubeRed, result.openRed) > 3, message);
  assert.deepEqual(result.metalRed, result.metalPale, message);
}
