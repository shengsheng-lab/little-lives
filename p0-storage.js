/* Little Lives P0: IndexedDB and V1 backup boundary. No external dependencies. */
(function (root) {
  'use strict';
  const DB_NAME = 'little-lives-v1', VERSION = 2, STORE = 'state';
  const MAIN = 'main', PRIOR = 'preRestore';
  const dict = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const id = value => typeof value === 'string' && value.trim() !== '';
  const counter = value => Number.isSafeInteger(value) && value >= 0;
  const err = (code, field) => Object.assign(new Error(field || code), {code, field});
  const newState = () => ({lives: [], records: [], rev: 0, epoch: 0});
  const isDateTime = value => Number.isSafeInteger(value) && Number.isFinite(new Date(value).getTime());
  const photoPrefix = /^data:image\/(jpeg|png|webp);base64,/;
  function validPhoto(uri) {
    if (uri === '') return true;
    if (typeof uri !== 'string') return false;
    const prefix = photoPrefix.exec(uri);
    if (!prefix) return false;
    const payload = uri.slice(prefix[0].length);
    if (!payload || payload.length % 4 !== 0 ||
        !/^[A-Za-z0-9+/]+={0,2}(?![\s\S])/.test(payload)) return false;
    const head = atob(payload.slice(0, 16));
    if (prefix[1] === 'jpeg') return head.startsWith('\xff\xd8\xff');
    if (prefix[1] === 'png') return head.startsWith('\x89PNG\r\n\x1a\n');
    return head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP';
  }
  function isBirthday(value) {
    if (value === '') return true;
    if (typeof value !== 'string') return false;
    const m = /^(\d{4,6})-(\d{2})-(\d{2})$/.exec(value);
    if (!m) return false;
    const [, ys, ms, ds] = m, y = +ys, mo = +ms, d = +ds;
    const max = [31, (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return y >= 1 && mo >= 1 && mo <= 12 && d >= 1 && d <= max[mo - 1];
  }
  function shape(value) {
    return dict(value) && Array.isArray(value.lives) && Array.isArray(value.records);
  }
  // Legacy rows have no per-entity revision and read as revision 0. The
  // historical graph is checked without rewriting records or importing new rules
  // for optional fields. Any ambiguous identity or link fails closed.
  function readState(value) {
    if (!shape(value) ||
        (own(value, 'rev') && !counter(value.rev)) || (own(value, 'epoch') && !counter(value.epoch))) {
      throw err('unreadable');
    }
    const lives = new Set(), records = new Set();
    for (const l of value.lives) {
      if (!dict(l) || typeof l.id !== 'string' || typeof l.name !== 'string' ||
          !Array.isArray(l.tasks) || !Array.from(l.tasks).every(t => typeof t === 'string') ||
          lives.has(l.id)) throw err('unreadable');
      lives.add(l.id);
    }
    for (const r of value.records) {
      if (!dict(r) || typeof r.id !== 'string' || typeof r.action !== 'string' ||
          !Number.isFinite(r.time) || !lives.has(r.life) || records.has(r.id)) throw err('unreadable');
      records.add(r.id);
    }
    if (own(value, 'entityRevisions')) {
      const marks = value.entityRevisions, ceiling = value.rev ?? 0;
      if (!dict(marks)) throw err('unreadable');
      for (const list of ['lives','records']) {
        if (!(marks[list] instanceof Map)) throw err('unreadable');
        for (const [key, rev] of marks[list]) {
          if (typeof key !== 'string' || !counter(rev) || rev === 0 || rev > ceiling) throw err('unreadable');
        }
      }
    }
    return {...value, rev: value.rev ?? 0, epoch: value.epoch ?? 0};
  }
  function equal(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' ||
        Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => equal(x, b[i]));
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(k => own(b, k) && equal(a[k], b[k]));
  }
  const summary = x => ({
    lives: x.lives.length, records: x.records.length,
    photos: x.lives.reduce((n, l) => n + Number(!!l.photo), 0) + x.records.reduce((n, r) => n + Number(!!r.photo), 0)
  });
  const exportJSON = x => JSON.stringify({version: 1, lives: x.lives, records: x.records});
  function decodePhoto(uri) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const done = callback => { clearTimeout(timer); img.onload = img.onerror = null; callback(); };
      const timer = setTimeout(() => done(reject), 15000);
      img.onload = () => done(() => img.naturalWidth && img.naturalHeight ? resolve() : reject());
      img.onerror = () => done(reject);
      img.src = uri;
    });
  }
  async function validateBackup(json, verifyPhoto = decodePhoto) {
    let x;
    try { x = JSON.parse(json); } catch (_) { throw err('invalid-backup', 'JSON'); }
    if (!dict(x) || x.version !== 1) throw err('invalid-backup', 'version');
    if (!Array.isArray(x.lives)) throw err('invalid-backup', 'lives');
    if (!Array.isArray(x.records)) throw err('invalid-backup', 'records');
    const lives = new Set(), records = new Set(), photos = new Map();
    const require = (test, path) => { if (!test) throw err('invalid-backup', path); };
    const optional = (obj, key, predicate, base) => {
      if (own(obj, key)) require(predicate(obj[key]), base + '.' + key);
    };
    const takePhoto = (obj, base) => {
      optional(obj, 'photo', validPhoto, base);
      if (obj.photo && !photos.has(obj.photo)) photos.set(obj.photo, base + '.photo');
    };
    x.lives.forEach((l, i) => {
      const p = 'lives[' + i + ']';
      require(dict(l), p);
      require(id(l.id) && !lives.has(l.id), p + '.id'); lives.add(l.id);
      require(typeof l.name === 'string' && l.name.trim() !== '', p + '.name');
      require(Array.isArray(l.tasks) && l.tasks.every(t => typeof t === 'string'), p + '.tasks');
      optional(l, 'kind', k => k === 'pet' || k === 'plant', p);
      optional(l, 'species', s => typeof s === 'string', p);
      optional(l, 'birthday', isBirthday, p);
      takePhoto(l, p);
    });
    x.records.forEach((r, i) => {
      const p = 'records[' + i + ']';
      require(dict(r), p);
      require(id(r.id) && !records.has(r.id), p + '.id'); records.add(r.id);
      require(lives.has(r.life), p + '.life');
      require(typeof r.action === 'string' && r.action.trim() !== '', p + '.action');
      require(isDateTime(r.time), p + '.time');
      optional(r, 'note', n => typeof n === 'string', p);
      takePhoto(r, p);
    });
    for (const [uri, path] of photos) {
      try { await verifyPhoto(uri); } catch (_) { throw err('invalid-backup', path); }
    }
    return {lives: x.lives, records: x.records};
  }
  function connect({name = DB_NAME, factory = root.indexedDB, onBlocked, onVersionChange, onClose} = {}) {
    return new Promise((resolve, reject) => {
      let upgradingError;
      const r = factory.open(name, VERSION);
      r.onblocked = () => onBlocked?.();
      r.onupgradeneeded = event => {
        const db = r.result, tx = r.transaction;
        const stop = cause => { upgradingError = cause; tx.abort(); };
        try {
          if (event.oldVersion === 0) {
            db.createObjectStore(STORE).add(newState(), MAIN);
            return;
          }
          // A successful V1 read of a genuinely empty object store is the legacy
          // never-saved case. Read errors, bad values and missing stores are fatal.
          const store = tx.objectStore(STORE), get = store.get(MAIN);
          get.onsuccess = () => {
            try {
              if (get.result !== undefined) { readState(get.result); return; }
              const count = store.count();
              count.onsuccess = () => {
                try {
                  if (count.result !== 0) throw err('unreadable');
                  store.add(newState(), MAIN);
                } catch (e) { stop(e); }
              };
            } catch (e) { stop(e); }
          };
        } catch (e) { stop(e); }
      };
      r.onerror = () => reject(upgradingError || r.error || err('unreadable'));
      r.onsuccess = () => {
        const db = r.result;
        db.onversionchange = () => { db.close(); onVersionChange?.(); };
        db.onclose = () => onClose?.();
        resolve(db);
      };
    });
  }
  function transaction(db, mode, work) {
    return new Promise((resolve, reject) => {
      let tx, value, cause;
      try {
        if (mode === 'readwrite') {
          try { tx = db.transaction(STORE, mode, {durability: 'strict'}); }
          catch (e) { if (!(e instanceof TypeError)) throw e; tx = db.transaction(STORE, mode); }
        } else tx = db.transaction(STORE, mode);
      } catch (e) { reject(e); return; }
      tx.oncomplete = () => resolve(value);
      tx.onerror = event => { cause ||= event.target.error; }; // Allow the native abort.
      tx.onabort = () => reject(cause || tx.error || err('aborted'));
      const fail = e => { cause = e; try { tx.abort(); } catch (_) { reject(e); } };
      const run = fn => event => { try { fn(event); } catch (e) { fail(e); } };
      try { work(tx.objectStore(STORE), run, x => { value = x; }); }
      catch (e) { fail(e); }
    });
  }
  function read(db) {
    return transaction(db, 'readonly', (store, run, result) => {
      const request = store.get(MAIN);
      request.onsuccess = run(() => result(readState(request.result)));
    });
  }
  const requireSame = test => { if (!test) throw err('conflict'); };
  function changed(old, payload, newEpoch = false) {
    const rev = old.rev + 1, epoch = old.epoch + Number(newEpoch);
    if (!counter(rev) || !counter(epoch)) throw err('unreadable');
    return {...payload, rev, epoch};
  }
  const collection = entity => entity === 'life' ? 'lives' : entity === 'record' ? 'records' : null;
  const entityRevision = (state, entity, key) => state.entityRevisions?.[collection(entity)]?.get(key) ?? 0;
  function markChange(old, payload, list, key, removedChildren = []) {
    const entityRevisions = {
      lives: old.entityRevisions?.lives || new Map(),
      records: old.entityRevisions?.records || new Map()
    };
    entityRevisions[list] = new Map(entityRevisions[list]);
    const next = changed(old, {...payload, entityRevisions});
    entityRevisions[list].set(key, next.rev);
    if (removedChildren.length) {
      entityRevisions.records = new Map(entityRevisions.records);
      for (const child of removedChildren) entityRevisions.records.set(child.id, next.rev);
    }
    return next;
  }
  function apply(old, op) {
    requireSame(old.epoch === op.epoch);
    const list = collection(op.entity);
    if (!list || typeof op.id !== 'string') throw err('invalid-operation');
    const target = old[list], found = target.find(x => x.id === op.id);
    const stamp = entityRevision(old, op.entity, op.id);
    if (op.type !== 'delete' && (!dict(op.value) || op.id !== op.value.id)) throw err('invalid-operation');
    if (op.type === 'add') {
      if (!id(op.id)) throw err('invalid-operation');
      if (found) { requireSame(equal(found, op.value)); return old; }
      // A tombstone prevents a delayed retry from resurrecting a deleted ID.
      requireSame(stamp === 0);
      if (list === 'records') requireSame(old.lives.some(l => l.id === op.value.life));
      return markChange(old, {...old, [list]: list === 'lives' ? [...target, op.value] : [op.value, ...target]},list,op.id);
    }
    // Check the per-entity revision as well as contents: X→Y→X still conflicts.
    requireSame(found && stamp === op.entityRev && equal(found, op.expected));
    if (op.type === 'edit') {
      if (list === 'records') requireSame(op.value.life === found.life && old.lives.some(l => l.id === found.life));
      const next = {...found, ...op.value};
      if (equal(found, next)) return old;
      return markChange(old, {...old, [list]: target.map(x => x === found ? next : x)},list,op.id);
    }
    if (op.type === 'delete') {
      if (list === 'lives') {
        requireSame(old.rev === op.rev);
        const children=old.records.filter(r => r.life === found.id);
        return markChange(old, {...old, lives: target.filter(x => x !== found),
          records: old.records.filter(r => r.life !== found.id)},list,op.id,children);
      }
      return markChange(old, {...old, records: target.filter(x => x !== found)},list,op.id);
    }
    throw err('invalid-operation');
  }
  function commit(db, op) {
    return transaction(db, 'readwrite', (store, run, result) => {
      const get = store.get(MAIN);
      get.onsuccess = run(() => {
        const old = readState(get.result), next = apply(old, op);
        if (next !== old) store.put(next, MAIN);
        result(next);
      });
    });
  }
  function restore(db, snapshot, expectedRev) {
    return transaction(db, 'readwrite', (store, run, result) => {
      const get = store.get(MAIN);
      get.onsuccess = run(() => {
        const old = readState(get.result);
        requireSame(old.rev === expectedRev);
        const payload = {lives: snapshot.lives, records: snapshot.records};
        readState(payload);
        const next = changed(old, payload, true);
        store.put({snapshot: old, restoredRev: next.rev}, PRIOR);
        store.put(next, MAIN);
        result(next);
      });
    });
  }
  function undo(db, expectedRev) {
    return transaction(db, 'readwrite', (store, run, result) => {
      const get = store.get(MAIN);
      get.onsuccess = run(() => {
        const old = readState(get.result);
        requireSame(old.rev === expectedRev);
        const prior = store.get(PRIOR);
        prior.onsuccess = run(() => {
          const x = prior.result;
          if (!x || x.restoredRev !== old.rev) throw err('undo-unavailable');
          const payload = readState(x.snapshot);
          // Undo starts a new epoch just like restore; no stale action or old
          // tombstone is allowed to bleed across that boundary.
          delete payload.entityRevisions;
          const next = changed(old, payload, true);
          store.put(next, MAIN);
          store.delete(PRIOR);
          result(next);
        });
      });
    });
  }
  root.LittleLivesStore = {connect, read, commit, restore, undo, summary, exportJSON, validateBackup, entityRevision};
})(globalThis);
