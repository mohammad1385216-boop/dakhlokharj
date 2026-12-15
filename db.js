/* IndexedDB layer. Version 2 adds transfers and indexes. */
const DB_NAME = "dakhlokharj";
const DB_VERSION = 2;
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("profiles")) db.createObjectStore("profiles", { keyPath: "id" });
      if (!db.objectStoreNames.contains("accounts")) {
        const s = db.createObjectStore("accounts", { keyPath: "id" });
        s.createIndex("profileId", "profileId", { unique: false });
      }
      if (!db.objectStoreNames.contains("transactions")) {
        const s = db.createObjectStore("transactions", { keyPath: "id" });
        s.createIndex("profileId", "profileId", { unique: false });
        s.createIndex("accountId", "accountId", { unique: false });
        s.createIndex("date", "date", { unique: false });
      }
      if (!db.objectStoreNames.contains("transfers")) {
        const s = db.createObjectStore("transfers", { keyPath: "id" });
        s.createIndex("profileId", "profileId", { unique: false });
        s.createIndex("date", "date", { unique: false });
      }
      if (!db.objectStoreNames.contains("categories")) {
        const s = db.createObjectStore("categories", { keyPath: "id" });
        s.createIndex("profileId", "profileId", { unique: false });
      }
      if (!db.objectStoreNames.contains("budgets")) {
        const s = db.createObjectStore("budgets", { keyPath: "id" });
        s.createIndex("profileId", "profileId", { unique: false });
      }
      if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings", { keyPath: "profileId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function storeRequest(storeName, mode, action) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let request;
    try { request = action(store); } catch (e) { reject(e); return; }
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
const DB = {
  put: (name, value) => storeRequest(name, "readwrite", s => s.put(value)),
  get: (name, key) => storeRequest(name, "readonly", s => s.get(key)),
  all: (name) => storeRequest(name, "readonly", s => s.getAll()),
  remove: (name, key) => storeRequest(name, "readwrite", s => s.delete(key))
};


// Read or replace the app's business data as one IndexedDB transaction.
DB.exportData = async function (storeNames) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, "readonly");
    const result = {};
    for (const name of storeNames) {
      const req = tx.objectStore(name).getAll();
      req.onsuccess = () => { result[name] = req.result; };
    }
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
};
DB.replaceData = async function (data, storeNames) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, "readwrite");
    for (const name of storeNames) {
      const store = tx.objectStore(name);
      store.clear();
      for (const item of data[name]) store.put(item);
    }
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
};
