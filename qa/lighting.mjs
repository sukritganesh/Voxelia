import assert from 'node:assert/strict';

// Read one ground pixel while a block behind it intercepts only its sun ray.
// This catches both silent shader fallback and stale lighting after a block edit.
export async function verifyLighting(page) {
  const result = await page.evaluate(async () => {
    const { VoxelRenderer } = await import('/src/voxel-renderer.js');
    const { lightAt } = await import('/src/world-clock.js');
    const { viewBasis } = await import('/src/camera.js');
    const { BlockStore } = await import('/src/voxel-mesh.js');
    const { BLOCK, CHUNK_SIZE, WORLD_HEIGHT } = await import('/src/terrain.js');
    const layer = CHUNK_SIZE * CHUNK_SIZE;
    const floor = new Uint8Array(layer * WORLD_HEIGHT);
    floor.fill(BLOCK.STONE, 63 * layer, 64 * layer);
    floor.maxY = 63;
    const store = new BlockStore({
      getChunk: () => floor,
      getColumn: () => ({ height: 63, surface: BLOCK.STONE }),
    });
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;width:480px;height:300px;left:-600px;top:0';
    document.body.append(canvas);
    const gl = canvas.getContext('webgl');
    const eye = [2000.5, 70, 2004.2],
      basis = viewBasis(0, -Math.atan2(6, 3.7));
    function centerPixel() {
      const pixel = new Uint8Array(4);
      gl.readPixels(canvas.width >> 1, canvas.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return Array.from(pixel);
    }
    let renderer;
    function sampleGround(lighting, beam) {
      renderer.draw(eye, basis, null, 0, false, null, lighting, beam);
      return centerPixel();
    }
    // A small red triangle near the far map edge disappears if vertex positions
    // are rounded to half precision before subtracting the camera coordinates.
    function fallbackScene() {
      renderer = new VoxelRenderer(canvas, store, 'high');
      const [x, y, z] = [3750.375, 70.25, 3754.25];
      const actor = new Float32Array([
        x - 0.2,
        y - 0.2,
        z - 2,
        1,
        0,
        0,
        x + 0.2,
        y - 0.2,
        z - 2,
        1,
        0,
        0,
        x,
        y + 0.2,
        z - 2,
        1,
        0,
        0,
      ]);
      renderer.draw([x, y, z], viewBasis(0, 0), null, 0, false, actor);
      return { quality: renderer.quality, pixel: centerPixel(), error: gl.getError() };
    }
    try {
      renderer = new VoxelRenderer(canvas, store);
      const profiles = ['performance', 'balanced', 'high'].map((tier) => renderer.setQuality(tier));
      const before = sampleGround();
      store.remember(1998, 66, 1997, BLOCK.STONE);
      renderer.invalidate(1998, 1997);
      const shadow = sampleGround();
      store.remember(1998, 66, 1997, BLOCK.AIR);
      renderer.invalidate(1998, 1997);
      const after = sampleGround();
      // The old shadow pixel must be in daylight when the sun crosses the sky.
      store.remember(1998, 66, 1997, BLOCK.STONE);
      renderer.invalidate(1998, 1997);
      const morning = sampleGround(lightAt(600));
      const afternoon = sampleGround(lightAt(840));
      const phases = ['performance', 'balanced', 'high'].map((profile) => {
        renderer.setQuality(profile);
        return { day: sampleGround(lightAt(720)), night: sampleGround(lightAt(0)) };
      });
      const midnight = lightAt(0);
      const local = ['performance', 'balanced', 'high'].map((profile) => {
        renderer.setQuality(profile);
        const dark = sampleGround(midnight);
        const beam = sampleGround(midnight, { eye, forward: basis.forward });
        const offAxis = sampleGround(midnight, { eye, forward: basis.right });
        function lamp(id) {
          store.remember(2002, 64, 2000, id);
          renderer.invalidate(2002, 2000);
          return sampleGround(midnight);
        }
        const torch = lamp(BLOCK.TORCH);
        const fire = lamp(BLOCK.CAMPFIRE);
        const oil = lamp(BLOCK.OIL_LAMP);
        const removed = lamp(BLOCK.AIR);
        return { dark, beam, offAxis, torch, fire, oil, removed };
      });
      // This block lies on the moon ray from the sample but outside the view ray.
      store.remember(2000, 66, 1997, BLOCK.STONE);
      renderer.invalidate(2000, 1997);
      const moonShadow = sampleGround(midnight);
      store.remember(2000, 66, 1997, BLOCK.AIR);
      renderer.invalidate(2000, 1997);
      const moonlight = sampleGround(midnight);
      // Aim above a flat world. Both cameras look at the same altitude, but
      // only the first one points directly at the midday solar disc.
      const noon = lightAt(720);
      const [sunX, sunY, sunZ] = noon.sunlight;
      const sunYaw = Math.atan2(sunX, -sunZ);
      function skyPixel(yaw) {
        renderer.draw(
          [eye[0], 144, eye[2]],
          viewBasis(yaw, Math.asin(sunY)),
          null,
          0,
          false,
          null,
          noon,
        );
        return centerPixel();
      }
      const sun = skyPixel(sunYaw),
        away = skyPixel(sunYaw + Math.PI);
      const error = gl.getError();
      renderer.dispose();
      renderer = null;
      const precision = gl.getShaderPrecisionFormat.bind(gl);
      gl.getShaderPrecisionFormat = (stage, kind) =>
        stage === gl.FRAGMENT_SHADER && kind === gl.HIGH_FLOAT
          ? { precision: 0 }
          : precision(stage, kind);
      const limited = fallbackScene();
      renderer.dispose();
      renderer = null;
      gl.getShaderPrecisionFormat = precision;
      let rejectedTexture = null;
      let pendingError = gl.NO_ERROR;
      const getError = gl.getError.bind(gl);
      gl.texImage2D = () => {
        rejectedTexture = gl.getParameter(gl.TEXTURE_BINDING_2D);
        pendingError = gl.OUT_OF_MEMORY;
      };
      gl.getError = () => {
        const error = pendingError || getError();
        pendingError = gl.NO_ERROR;
        return error;
      };
      const memory = fallbackScene();
      const noLamp = sampleGround(midnight);
      store.remember(2002, 64, 2000, BLOCK.OIL_LAMP);
      renderer.invalidate(2002, 2000);
      const fallbackLamp = sampleGround(midnight);
      return {
        noLamp,
        fallbackLamp,
        profiles,
        local,
        moonlight,
        moonShadow,
        phases,
        morning,
        afternoon,
        sun,
        away,
        before,
        shadow,
        after,
        error,
        limited,
        memory,
        released: !!rejectedTexture && !gl.isTexture(rejectedTexture),
      };
    } finally {
      renderer?.dispose();
      canvas.remove();
    }
  });
  assert.deepEqual(result.profiles, ['performance', 'balanced', 'high']);
  assert.equal(result.error, 0, 'WebGL error while drawing traced shadows');
  assert.ok(result.before[0] - result.shadow[0] > 12, 'The block must cast a visible shadow');
  assert.deepEqual(result.after, result.before, 'Removing the block must restore the lit pixel');
  assert.ok(result.morning[0] - result.afternoon[0] > 12, 'The shadow must move with the sun');
  assert.ok(
    result.sun[0] > result.away[0] + 25,
    'The solar disc must appear at its world direction',
  );
  for (const { day, night } of result.phases) {
    assert.ok(day[0] > 2 * night[0], 'Night must visibly dim terrain on every quality profile');
  }
  for (const { dark, beam, offAxis, torch, fire, oil, removed } of result.local) {
    assert.ok(beam[0] > dark[0] + 35, 'The flashlight must light terrain ahead');
    assert.deepEqual(offAxis, dark, 'The beam must turn away with the player');
    assert.ok(torch[0] > dark[0] + 10, 'A torch must light the nearby floor');
    assert.ok(fire[0] > torch[0] && oil[0] > fire[0], 'Fixtures must follow their light ranges');
    assert.deepEqual(removed, dark, 'Removing the last emitter must darken the floor');
  }
  assert.ok(result.moonlight[2] > result.moonShadow[2] + 8, 'Moonlight must cast a cool shadow');
  for (const fallback of [result.limited, result.memory]) {
    assert.equal(fallback.quality, 'balanced');
    assert.equal(fallback.error, 0);
    assert.deepEqual(fallback.pixel, [255, 0, 0, 255], 'Sub-meter geometry must retain its shape');
  }
  assert.ok(
    result.fallbackLamp[0] > result.noLamp[0] + 20,
    'A lamp must still light terrain if texture storage is full',
  );
  assert.ok(result.released, 'Release the texture when the driver rejects its storage');
}
