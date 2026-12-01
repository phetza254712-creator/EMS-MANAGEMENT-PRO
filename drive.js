const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const LATEST_NAME = 'EMS Management Pro - Latest Backup.json';
let accessToken = '';
let clientId = '';

export function setOAuthClientId(value) { clientId = String(value || '').trim(); }
export function hasDriveSession() { return Boolean(accessToken); }
export function disconnectDrive() { accessToken = ''; }
function requireToken() { if (!accessToken) throw new Error('ยังไม่ได้เชื่อมต่อ Google Drive'); return accessToken; }
async function request(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { Authorization: `Bearer ${requireToken()}`, ...(options.headers || {}) } });
  if (!response.ok) {
    let message = ''; try { message = (await response.json()).error?.message || ''; } catch {}
    if (response.status === 401) accessToken = '';
    throw new Error(`Google Drive แจ้งข้อผิดพลาด ${response.status}${message ? ': ' + message : ''}`);
  }
  return response;
}
export async function connectGoogleDrive() {
  if (!clientId || !clientId.endsWith('.apps.googleusercontent.com')) throw new Error('กรุณาตั้งค่า Google OAuth Client ID ก่อน');
  const started = Date.now();
  while (!window.google?.accounts?.oauth2 && Date.now() - started < 10000) await new Promise(r => setTimeout(r, 150));
  if (!window.google?.accounts?.oauth2) throw new Error('โหลด Google Identity Services ไม่สำเร็จ โปรดตรวจสอบอินเทอร์เน็ต');
  accessToken = await new Promise((resolve, reject) => {
    let finished = false;
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: (response) => {
        if (finished) return; finished = true;
        if (response?.error || !response?.access_token) reject(new Error(response?.error_description || response?.error || 'Google ไม่อนุญาตให้เข้าถึง Drive'));
        else resolve(response.access_token);
      },
      error_callback: (error) => { if (!finished) { finished = true; reject(new Error(error?.message || 'เปิดหน้าต่าง Google ไม่สำเร็จ')); } }
    });
    client.requestAccessToken({ prompt: 'consent' });
  });
  return true;
}
function escapeQuery(value) { return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'"); }
async function findByName(name) {
  const q = `name = '${escapeQuery(name)}' and trashed = false`;
  const params = new URLSearchParams({ q, fields: 'files(id,name,modifiedTime,size)', pageSize: '20', orderBy: 'modifiedTime desc' });
  const data = await (await request(`${DRIVE_API}/files?${params}`)).json();
  return data.files || [];
}
async function saveJson(name, payload) {
  const oldFiles = await findByName(name);
  const metadata = { name, mimeType: 'application/json', appProperties: { emsManagementPro: 'true' } };
  const bodyText = JSON.stringify(payload, null, 2);
  if (oldFiles[0]?.id) {
    const params = new URLSearchParams({ uploadType: 'media', fields: 'id,name,modifiedTime' });
    const data = await (await request(`${DRIVE_UPLOAD}/files/${encodeURIComponent(oldFiles[0].id)}?${params}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: bodyText
    })).json();
    return { id: data.id, name, updated: true };
  }
  const boundary = `emspro_${crypto.randomUUID().replaceAll('-', '')}`;
  const multipart = [`--${boundary}`, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(metadata), `--${boundary}`, 'Content-Type: application/json; charset=UTF-8', '', bodyText, `--${boundary}--`].join('\r\n');
  const params = new URLSearchParams({ uploadType: 'multipart', fields: 'id,name,modifiedTime' });
  const data = await (await request(`${DRIVE_UPLOAD}/files?${params}`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: multipart })).json();
  return { id: data.id, name: data.name || name, updated: false };
}
export async function backupToDrive(payload) {
  if (!payload || payload.schema !== 'ems-management-pro-backup') throw new Error('ข้อมูลสำรองไม่ถูกต้อง');
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  const [daily, latest] = await Promise.all([
    saveJson(`EMS Management Pro - Backup ${day}.json`, payload),
    saveJson(LATEST_NAME, payload)
  ]);
  return { daily, latest, records: payload.records.length };
}
export async function listDriveBackups() {
  const params = new URLSearchParams({ q: "trashed = false and (name contains 'EMS Management Pro - Backup ' or name = 'EMS Management Pro - Latest Backup.json')", fields: 'files(id,name,modifiedTime,size)', pageSize: '100', orderBy: 'modifiedTime desc' });
  const data = await (await request(`${DRIVE_API}/files?${params}`)).json();
  return data.files || [];
}
export async function downloadBackup(fileId) {
  const data = await (await request(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`)).json();
  if (data?.schema !== 'ems-management-pro-backup' || !Array.isArray(data.records)) throw new Error('ไฟล์นี้ไม่ใช่ข้อมูลสำรอง EMS Management Pro');
  return data;
}
