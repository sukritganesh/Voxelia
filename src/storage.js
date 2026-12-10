import { editRegionKey, nearbyRegions } from './edit-regions.js';

// Generated terrain is reconstructed from its seed. Only authored changes need a record.
const DB_NAME = 'voxelia-worlds';

function blockRegion(key) {
  const [x, , z] = key.split(',');
  return editRegionKey(x, z);
}

function openDatabase(factory) {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, 3);
    request.onupgradeneeded = ({ oldVersion }) => {
      const db = request.result;
      if (oldVersion === 0) {
        db.createObjectStore('worlds', { keyPath: 'id' });
        db.createObjectStore('players', { keyPath: 'worldId' });
        const edits = db.createObjectStore('edits', { keyPath: ['worldId', 'key'] });
        edits.createIndex('byWorld', 'worldId');
      }
      // v1 edits belong to classic worlds, which still read their original byWorld index.
      if (oldVersion < 2)
        request.transaction.objectStore('edits').createIndex('byRegion', ['worldId', 'region']);
      if (oldVersion < 3)
        db.createObjectStore('atlasPoints', { keyPath: ['worldId', 'id'] }).createIndex(
          'byWorld',
          'worldId',
        );
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

// Resolve after commit, including quota and other failures that occur after the
// request itself succeeds. Creating requests synchronously keeps the transaction active.
function transaction(db, storeNames, mode, requests) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    let results;
    try {
      results = requests(tx);
    } catch (error) {
      tx.abort();
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve(results.map((request) => request.result));
    tx.onabort = () => reject(tx.error ?? new Error('World storage transaction aborted.'));
  });
}

function temporaryStorage() {
  const worlds = new Map(),
    players = new Map(),
    edits = new Map(),
    points = new Map();
  return {
    persistent: false,
    async listWorlds() {
      return Array.from(worlds.values(), (world) => structuredClone(world));
    },
    async addWorld(world) {
      if (worlds.has(world.id)) throw new DOMException('World already exists.', 'ConstraintError');
      worlds.set(world.id, structuredClone(world));
    },
    async loadSession(id) {
      return {
        edits: Object.fromEntries(Array.from(edits.get(id)?.values() ?? []).flatMap((r) => [...r])),
        player: structuredClone(players.get(id) ?? null),
      };
    },
    async loadPlayer(id) {
      return structuredClone(players.get(id) ?? null);
    },
    async listAtlasPoints(worldId) {
      return structuredClone(Array.from(points.get(worldId)?.values() ?? []));
    },
    async putAtlasPoint(worldId, point) {
      if (!points.has(worldId)) points.set(worldId, new Map());
      points.get(worldId).set(point.id, structuredClone(point));
    },
    async removeAtlasPoint(worldId, id) {
      points.get(worldId)?.delete(id);
    },
    async loadNearbyEdits(id, x, z) {
      return Object.fromEntries(
        nearbyRegions(x, z).flatMap((key) => [...(edits.get(id)?.get(key) ?? [])]),
      );
    },
    async savePlayer(id, player) {
      players.set(id, structuredClone(player));
    },
    async saveEdits(id, changes) {
      const batch = changes.map(([key, block]) => [blockRegion(key), key, block]);
      if (!edits.has(id)) edits.set(id, new Map());
      const regions = edits.get(id);
      for (const [region, key, block] of batch) {
        if (!regions.has(region)) regions.set(region, new Map());
        regions.get(region).set(key, block);
      }
    },
    async saveEdit(id, key, block) {
      return this.saveEdits(id, [[key, block]]);
    },
  };
}

export async function openWorldStorage() {
  let db;
  try {
    db = await openDatabase(globalThis.indexedDB);
  } catch {
    // A denied or unavailable database still permits play for this page session.
    return temporaryStorage();
  }
  return {
    persistent: true,
    async listWorlds() {
      const [worlds] = await transaction(db, 'worlds', 'readonly', (tx) => [
        tx.objectStore('worlds').getAll(),
      ]);
      return worlds;
    },
    async addWorld(world) {
      await transaction(db, 'worlds', 'readwrite', (tx) => [tx.objectStore('worlds').add(world)]);
    },
    async loadSession(id) {
      const [player, changes] = await transaction(db, ['players', 'edits'], 'readonly', (tx) => [
        tx.objectStore('players').get(id),
        tx.objectStore('edits').index('byWorld').getAll(id),
      ]);
      return {
        edits: Object.fromEntries(changes.map(({ key, block }) => [key, block])),
        player: player?.snapshot ?? null,
      };
    },
    async loadPlayer(id) {
      const [entry] = await transaction(db, 'players', 'readonly', (tx) => [
        tx.objectStore('players').get(id),
      ]);
      return entry?.snapshot ?? null;
    },
    async listAtlasPoints(worldId) {
      const [rows] = await transaction(db, 'atlasPoints', 'readonly', (tx) => [
        tx.objectStore('atlasPoints').index('byWorld').getAll(worldId),
      ]);
      return rows.map(({ worldId: _, ...point }) => point);
    },
    async putAtlasPoint(worldId, point) {
      await transaction(db, 'atlasPoints', 'readwrite', (tx) => [
        tx.objectStore('atlasPoints').put({ ...point, worldId }),
      ]);
    },
    async removeAtlasPoint(worldId, id) {
      await transaction(db, 'atlasPoints', 'readwrite', (tx) => [
        tx.objectStore('atlasPoints').delete([worldId, id]),
      ]);
    },
    async loadNearbyEdits(id, x, z) {
      const regions = await transaction(db, 'edits', 'readonly', (tx) => {
        const index = tx.objectStore('edits').index('byRegion');
        return nearbyRegions(x, z).map((region) => index.getAll([id, region]));
      });
      const result = {};
      for (const rows of regions) for (const { key, block } of rows) result[key] = block;
      return result;
    },
    async savePlayer(id, player) {
      await transaction(db, 'players', 'readwrite', (tx) => [
        tx.objectStore('players').put({ worldId: id, snapshot: player }),
      ]);
    },
    // Multi-cell furniture and simulation ticks commit as a unit.
    async saveEdits(id, changes) {
      await transaction(db, 'edits', 'readwrite', (tx) => {
        const edits = tx.objectStore('edits');
        return changes.map(([key, block]) =>
          edits.put({ worldId: id, key, block, region: blockRegion(key) }),
        );
      });
    },
    async saveEdit(id, key, block) {
      return this.saveEdits(id, [[key, block]]);
    },
  };
}
