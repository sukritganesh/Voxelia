// Generated terrain is reconstructed from its seed. Only authored changes need a record.
const DB_NAME = 'voxelia-worlds';

function openDatabase(factory) {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('worlds', { keyPath: 'id' });
      db.createObjectStore('players', { keyPath: 'worldId' });
      const edits = db.createObjectStore('edits', { keyPath: ['worldId', 'key'] });
      edits.createIndex('byWorld', 'worldId');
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
    const results = requests(tx);
    tx.oncomplete = () => resolve(results.map((request) => request.result));
    tx.onabort = () => reject(tx.error ?? new Error('World storage transaction aborted.'));
  });
}

function temporaryStorage() {
  const worlds = new Map(),
    players = new Map(),
    edits = new Map();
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
        edits: Object.fromEntries(edits.get(id) ?? []),
        player: structuredClone(players.get(id) ?? null),
      };
    },
    async savePlayer(id, player) {
      players.set(id, structuredClone(player));
    },
    async saveEdits(id, changes) {
      if (!edits.has(id)) edits.set(id, new Map());
      for (const [key, block] of changes) edits.get(id).set(key, block);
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
    async savePlayer(id, player) {
      await transaction(db, 'players', 'readwrite', (tx) => [
        tx.objectStore('players').put({ worldId: id, snapshot: player }),
      ]);
    },
    // Multi-cell furniture and simulation ticks commit as a unit.
    async saveEdits(id, changes) {
      await transaction(db, 'edits', 'readwrite', (tx) => {
        const edits = tx.objectStore('edits');
        return changes.map(([key, block]) => edits.put({ worldId: id, key, block }));
      });
    },
    async saveEdit(id, key, block) {
      return this.saveEdits(id, [[key, block]]);
    },
  };
}
