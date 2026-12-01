const DB_NAME = 'ems-management-pro';
const DB_VERSION = 1;
let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) return reject(new Error('เบราว์เซอร์นี้ไม่รองรับ IndexedDB'));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('records')) {
        const store = db.createObjectStore('records', { keyPath: 'id' });
        store.createIndex('date', 'date'); store.createIndex('tracking', 'tracking'); store.createIndex('company', 'company');
      }
      if (!db.objectStoreNames.contains('audit')) db.createObjectStore('audit', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
    };
    request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); dbPromise = null; }; resolve(db); };
    request.onerror = () => reject(request.error || new Error('เปิดฐานข้อมูลไม่ได้'));
    request.onblocked = () => reject(new Error('ฐานข้อมูลถูกเปิดค้างในแท็บอื่น กรุณาปิดแท็บเก่าแล้วลองใหม่'));
  });
  return dbPromise;
}
function transaction(storeName, mode, action) {
  return open().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode); const store = tx.objectStore(storeName); let result;
    try { result = action(store); } catch (e) { reject(e); return; }
    tx.oncomplete = () => resolve(result?.result);
    tx.onerror = () => reject(tx.error || new Error('บันทึกฐานข้อมูลไม่สำเร็จ'));
    tx.onabort = () => reject(tx.error || new Error('รายการฐานข้อมูลถูกยกเลิก'));
  }));
}
export async function initDB() { await open(); }
export async function getRecords() {
  const rows = await transaction('records', 'readonly', s => s.getAll());
  return (rows || []).sort((a,b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}
export async function putRecord(record) { await transaction('records', 'readwrite', s => s.put(record)); await addAudit('record.save', { id: record.id, tracking: record.tracking }); return record; }
export async function putRecords(records) {
  if (!records.length) return 0;
  await transaction('records', 'readwrite', s => { for (const r of records) s.put(r); });
  await addAudit('record.import', { count: records.length }); return records.length;
}
export async function removeRecord(id) { await transaction('records', 'readwrite', s => s.delete(id)); await addAudit('record.delete', { id }); }
export async function getSetting(key, fallback = '') { const row = await transaction('settings', 'readonly', s => s.get(key)); return row ? row.value : fallback; }
export async function setSetting(key, value) { return transaction('settings', 'readwrite', s => s.put({ key, value, updatedAt: new Date().toISOString() })); }
export async function addAudit(action, details = {}) {
  const entry = { id: crypto.randomUUID(), action, details, createdAt: new Date().toISOString() };
  return transaction('audit', 'readwrite', s => s.put(entry));
}
export async function getAudit(limit = 100) {
  const rows = await transaction('audit', 'readonly', s => s.getAll());
  return (rows || []).sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}
export async function makeBackup() {
  const [records, audit] = await Promise.all([getRecords(), getAudit(20000)]);
  return { schema: 'ems-management-pro-backup', version: 1, appVersion: '1.0.0', exportedAt: new Date().toISOString(), records, audit };
}
export async function restoreBackup(payload, replace = false) {
  if (!payload || payload.schema !== 'ems-management-pro-backup' || payload.version !== 1 || !Array.isArray(payload.records)) throw new Error('รูปแบบไฟล์สำรองไม่ถูกต้อง');
  const records = payload.records.filter(r => r && typeof r.id === 'string' && r.id && typeof r === 'object');
  if (replace) await transaction('records', 'readwrite', s => s.clear());
  await transaction('records', 'readwrite', s => { for (const r of records) s.put(r); });
  if (Array.isArray(payload.audit)) await transaction('audit', 'readwrite', s => { for (const a of payload.audit) if (a?.id) s.put(a); });
  await addAudit('backup.restore', { count: records.length, replace });
  return records.length;
}
export async function storageEstimate() {
  try { return await navigator.storage?.estimate?.() || null; } catch { return null; }
}
export async function clearAllRecords() { const rows = await getRecords(); await transaction('records', 'readwrite', s => s.clear()); await addAudit('record.clear', { count: rows.length }); return rows.length; }
