import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";

const DB_DIR = path.join(process.cwd(), ".data");
const DB_FILE = path.join(DB_DIR, "vidsplit-db.json");

const globalState = globalThis;
if (!globalState.__vidsplitLocalDb) {
  globalState.__vidsplitLocalDb = {
    active: false,
    reason: "",
    data: null,
    writeQueue: Promise.resolve(),
  };
}

const state = globalState.__vidsplitLocalDb;

export function isLocalDbActive() {
  return Boolean(state.active);
}

export function setLocalDbActive(reason = "") {
  if (!state.active) {
    console.warn(`[VidSplit DB] MongoDB unavailable (${reason}). Using persistent local store at ${DB_FILE}.`);
  }
  state.active = true;
  state.reason = reason;
}

function emptyStore() {
  return {
    users: [],
    videojobs: [],
    clips: [],
    downloadhistories: [],
    contactmessages: [],
  };
}

function loadStoreSync() {
  if (state.data) return state.data;
  try {
    const raw = fs.readFileSync(DB_FILE, "utf8");
    const parsed = JSON.parse(raw);
    state.data = { ...emptyStore(), ...parsed };
  } catch {
    state.data = emptyStore();
  }
  return state.data;
}

function persistStore() {
  const snapshot = JSON.stringify(loadStoreSync(), null, 2);
  state.writeQueue = state.writeQueue
    .catch(() => {})
    .then(async () => {
      await fsp.mkdir(DB_DIR, { recursive: true });
      await fsp.writeFile(DB_FILE, snapshot, "utf8");
    });
  return state.writeQueue;
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function normalizeId(value) {
  if (value === null || value === undefined) return value;
  if (typeof value === "object" && typeof value.toString === "function" && value._bsontype === "ObjectId") {
    return value.toString();
  }
  return String(value);
}

function matchesFilter(doc, filter = {}) {
  for (const [key, expected] of Object.entries(filter)) {
    const actual = doc[key];
    if (expected && typeof expected === "object" && !Array.isArray(expected) && expected.$in) {
      const allowed = expected.$in.map(normalizeId);
      if (!allowed.includes(normalizeId(actual))) return false;
      continue;
    }
    if (expected && typeof expected === "object" && !Array.isArray(expected) && "$ne" in expected) {
      if (actual === expected.$ne) return false;
      continue;
    }
    if (expected && typeof expected === "object" && !Array.isArray(expected) && "$gt" in expected) {
      if (actual === undefined || actual === null) return false;
      const actualVal = expected.$gt instanceof Date ? new Date(actual).getTime() : actual;
      const expectedVal = expected.$gt instanceof Date ? expected.$gt.getTime() : expected.$gt;
      if (!(actualVal > expectedVal)) return false;
      continue;
    }
    if (key === "_id" || key === "user" || key === "videoJob") {
      if (normalizeId(actual) !== normalizeId(expected)) return false;
      continue;
    }
    if (actual !== expected) return false;
  }
  return true;
}

function applySelect(doc, hiddenFields, selectSpec) {
  const result = clone(doc);
  const tokens = (selectSpec || "").split(/\s+/).filter(Boolean);
  const included = new Set(tokens.filter((t) => t.startsWith("+")).map((t) => t.slice(1)));
  const excluded = new Set(tokens.filter((t) => t.startsWith("-")).map((t) => t.slice(1)));
  const explicitOnly = tokens.filter((t) => !t.startsWith("+") && !t.startsWith("-"));

  if (explicitOnly.length > 0) {
    const picked = { _id: result._id };
    for (const field of explicitOnly) {
      if (field in result) picked[field] = result[field];
    }
    return picked;
  }

  for (const hidden of hiddenFields) {
    if (!included.has(hidden)) delete result[hidden];
  }
  for (const field of excluded) {
    delete result[field];
  }
  return result;
}

function attachSave(doc, collectionName, hiddenFields) {
  const wrapped = clone(doc);
  Object.defineProperty(wrapped, "save", {
    enumerable: false,
    value: async function save() {
      const store = loadStoreSync();
      const list = store[collectionName] || [];
      const idx = list.findIndex((item) => item._id === wrapped._id);
      const next = { ...clone(wrapped), updatedAt: new Date().toISOString() };
      for (const hidden of hiddenFields) {
        if (!(hidden in next) && idx >= 0 && hidden in list[idx]) {
          next[hidden] = list[idx][hidden];
        }
      }
      if (idx >= 0) {
        list[idx] = next;
      } else {
        list.push(next);
      }
      store[collectionName] = list;
      await persistStore();
      return wrapped;
    },
  });
  return wrapped;
}

class LocalQuery {
  constructor(executor) {
    this.executor = executor;
    this.options = {
      select: "",
      sort: null,
      limit: null,
      populates: [],
      lean: false,
    };
  }

  select(spec) {
    this.options.select = spec;
    return this;
  }

  sort(sortObj) {
    this.options.sort = sortObj;
    return this;
  }

  limit(count) {
    this.options.limit = count;
    return this;
  }

  populate(field, selectSpec = "") {
    this.options.populates.push({ field, selectSpec });
    return this;
  }

  lean() {
    this.options.lean = true;
    return this;
  }

  async exec() {
    return this.executor(this.options);
  }

  then(resolve, reject) {
    return this.exec().then(resolve, reject);
  }
}

function resolvePopulates(docs, populates, relations) {
  if (!populates.length) return docs;
  const store = loadStoreSync();
  return docs.map((doc) => {
    const copy = { ...doc };
    for (const { field, selectSpec } of populates) {
      const targetCollection = relations[field];
      if (!targetCollection || !copy[field]) continue;
      const target = (store[targetCollection] || []).find(
        (item) => normalizeId(item._id) === normalizeId(copy[field])
      );
      copy[field] = target ? applySelect(target, [], selectSpec) : null;
    }
    return copy;
  });
}

function createLocalModel(config) {
  const {
    collection,
    hiddenFields = [],
    uniqueFields = [],
    relations = {},
    applyDefaults = (input) => input,
  } = config;

  const insertRecord = (raw) => {
    const store = loadStoreSync();
    const list = store[collection] || (store[collection] = []);
    const now = new Date().toISOString();
    const prepared = applyDefaults({
      ...clone(raw),
      _id: raw._id ? normalizeId(raw._id) : new mongoose.Types.ObjectId().toString(),
      createdAt: raw.createdAt || now,
      updatedAt: now,
    });

    for (const field of uniqueFields) {
      if (prepared[field] !== undefined && list.some((item) => item[field] === prepared[field])) {
        const err = new Error(`E11000 duplicate key error collection: ${collection} dup key: { ${field} }`);
        err.code = 11000;
        throw err;
      }
    }

    list.push(prepared);
    return prepared;
  };

  return {
    find(filter = {}) {
      return new LocalQuery(async (opts) => {
        const store = loadStoreSync();
        let rows = (store[collection] || []).filter((doc) => matchesFilter(doc, filter));

        if (opts.sort) {
          const entries = Object.entries(opts.sort);
          rows = [...rows].sort((a, b) => {
            for (const [field, dir] of entries) {
              const av = a[field] ?? "";
              const bv = b[field] ?? "";
              if (av < bv) return dir < 0 ? 1 : -1;
              if (av > bv) return dir < 0 ? -1 : 1;
            }
            return 0;
          });
        }

        if (typeof opts.limit === "number") {
          rows = rows.slice(0, opts.limit);
        }

        let projected = rows.map((doc) => applySelect(doc, hiddenFields, opts.select));
        projected = resolvePopulates(projected, opts.populates, relations);
        return opts.lean
          ? projected
          : projected.map((doc) => attachSave(doc, collection, hiddenFields));
      });
    },

    findOne(filter = {}) {
      return new LocalQuery(async (opts) => {
        const store = loadStoreSync();
        const found = (store[collection] || []).find((doc) => matchesFilter(doc, filter));
        if (!found) return null;
        let projected = applySelect(found, hiddenFields, opts.select);
        projected = resolvePopulates([projected], opts.populates, relations)[0];
        return opts.lean ? projected : attachSave(projected, collection, hiddenFields);
      });
    },

    findById(id) {
      return this.findOne({ _id: id });
    },

    async create(docOrDocs) {
      if (Array.isArray(docOrDocs)) {
        const created = docOrDocs.map(insertRecord);
        await persistStore();
        return created.map((doc) => attachSave(applySelect(doc, hiddenFields, ""), collection, hiddenFields));
      }
      const created = insertRecord(docOrDocs);
      await persistStore();
      return attachSave(applySelect(created, hiddenFields, ""), collection, hiddenFields);
    },

    async insertMany(docs) {
      if (!Array.isArray(docs) || docs.length === 0) return [];
      const created = docs.map(insertRecord);
      await persistStore();
      return created.map((doc) => attachSave(applySelect(doc, hiddenFields, ""), collection, hiddenFields));
    },

    async findOneAndUpdate(filter = {}, update = {}, options = {}) {
      const store = loadStoreSync();
      const list = store[collection] || [];
      const idx = list.findIndex((doc) => matchesFilter(doc, filter));
      if (idx === -1) return null;

      const before = clone(list[idx]);
      const next = clone(list[idx]);

      if (update.$set && typeof update.$set === "object") {
        for (const [k, v] of Object.entries(update.$set)) {
          next[k] = v instanceof Date ? v.toISOString() : clone(v);
        }
      }
      if (update.$unset && typeof update.$unset === "object") {
        for (const k of Object.keys(update.$unset)) {
          delete next[k];
        }
      }
      if (update.$inc && typeof update.$inc === "object") {
        for (const [k, v] of Object.entries(update.$inc)) {
          next[k] = (Number(next[k]) || 0) + Number(v);
        }
      }

      next.updatedAt = new Date().toISOString();
      list[idx] = next;
      store[collection] = list;
      await persistStore();

      const chosen = options.new ? next : before;
      const projected = applySelect(chosen, hiddenFields, options.select || "");
      return options.lean ? projected : attachSave(projected, collection, hiddenFields);
    },

    async deleteMany(filter = {}) {
      const store = loadStoreSync();
      const list = store[collection] || [];
      const remaining = list.filter((doc) => !matchesFilter(doc, filter));
      const deletedCount = list.length - remaining.length;
      store[collection] = remaining;
      await persistStore();
      return { deletedCount };
    },
  };
}

export function withLocalFallback(mongooseModel, config) {
  const localModel = createLocalModel(config);

  return new Proxy(mongooseModel, {
    get(target, prop, receiver) {
      if (isLocalDbActive() && prop in localModel) {
        return localModel[prop].bind(localModel);
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}
