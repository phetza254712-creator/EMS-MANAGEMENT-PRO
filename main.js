import './styles.css';
import { APP_VERSION, LABELS, makeRecord, normalizeTracking, normalizeCompanyKey, findTrackings, groupByCompany, summarize, createId } from './core.js';
import { initDB, getRecords, putRecord, putRecords, removeRecord, makeBackup, restoreBackup, getSetting, setSetting, storageEstimate, addAudit, clearAllRecords } from './db.js';
import { importFile, toWorkbook } from './importers.js';
import { setOAuthClientId, connectGoogleDrive, hasDriveSession, disconnectDrive, backupToDrive, listDriveBackups, downloadBackup } from './drive.js';

const root = document.getElementById('app');
const state = {
  page: 'dashboard', records: [], staged: null, query: '', dateFrom: '', dateTo: '', companyFilter: '',
  modal: null, notice: '', noticeType: 'info', busy: false, driveClientId: '', driveFiles: [], driveBusy: false, storage: null, warningsOnly: false, printMode: 'records'
};
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[ch]));
const money = (value) => Number(value || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const number = (value) => Number(value || 0).toLocaleString('th-TH');
const dateText = (value) => { if (!value) return '—'; const d = new Date(`${value}T00:00:00`); return Number.isNaN(d.getTime()) ? esc(value) : new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium' }).format(d); };
const notify = (message, type = 'success') => { state.notice = message; state.noticeType = type; };
const today = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };

function nav() {
  const items = [['dashboard','ภาพรวม','▦'],['records','ประวัติ EMS','▤'],['companies','บริษัท / ลูกค้า','▣'],['import','นำเข้าข้อมูล','⇧'],['backup','สำรองข้อมูล','☁'],['settings','ตั้งค่า','⚙']];
  return `<aside class="sidebar no-print"><div class="side-brand"><div class="brand-mark">E</div><div><b>EMS Management</b><small>PRO • v${APP_VERSION}</small></div></div><nav>${items.map(([id,label,ico])=>`<button data-page="${id}" class="nav-item ${state.page===id?'active':''}"><span>${ico}</span>${label}</button>`).join('')}</nav><div class="side-foot"><span class="online-dot"></span> ฐานข้อมูลในอุปกรณ์พร้อมใช้งาน <small>สำรองข้อมูลเป็นประจำ</small></div></aside>`;
}
function topbar() {
  return `<header class="topbar no-print"><div><div class="eyebrow">ระบบจัดการพัสดุและลูกค้า</div><h1>${({dashboard:'ภาพรวม',records:'ประวัติการส่ง EMS',companies:'บริษัทและลูกค้า',import:'นำเข้าข้อมูล',backup:'สำรองและกู้คืนข้อมูล',settings:'ตั้งค่าระบบ'})[state.page]}</h1></div><div class="top-actions"><span class="device-status"><i></i> Local database</span><button class="btn btn-primary" data-action="add-record">＋ เพิ่มรายการส่ง</button></div></header>`;
}
function notice() { return state.notice ? `<div class="notice ${state.noticeType}" role="status">${esc(state.notice)}<button aria-label="ปิด" data-action="dismiss-notice">×</button></div>` : ''; }
function pageHead(title, subtitle, actions='') { return `<div class="section-head"><div><h2>${title}</h2><p>${subtitle}</p></div><div class="section-actions">${actions}</div></div>`; }
function statCard(label, value, hint, icon, extra='') { return `<div class="stat-card"><div class="stat-top"><span>${label}</span><span class="stat-icon">${icon}</span></div><strong>${value}</strong><small>${hint}</small>${extra}</div>`; }
function latestRows(rows) {
  return rows.slice(0,8).map(r=>`<tr><td>${dateText(r.date)}</td><td><b>${esc(r.company || 'ไม่ระบุบริษัท')}</b></td><td class="mono">${esc(r.tracking || '—')}</td><td>${esc(r.recipient || '—')}</td><td class="num">${r.cost===''?'—':money(r.cost)}</td><td>${r.warnings?.length?'<span class="tag tag-warn">ตรวจสอบ</span>':'<span class="tag tag-ok">บันทึกแล้ว</span>'}</td></tr>`).join('');
}
function dashboard() {
  const s = summarize(state.records); const top = s.companies.slice(0,6); const max = Math.max(1,...top.map(x=>x.count));
  const actions = `<button class="btn" data-page="import">นำเข้าไฟล์</button><button class="btn" data-action="print">พิมพ์รายงาน</button>`;
  return `${pageHead('ภาพรวมการจัดส่ง','สรุปยอดและติดตามการส่ง EMS ของทุกบริษัท',actions)}
    <div class="stats-grid">
      ${statCard('ประวัติการส่งทั้งหมด',number(s.total),'แยกเป็นแต่ละครั้งที่ส่ง','▤')}
      ${statCard('บริษัท / ลูกค้า',number(s.companyCount),'รวมชื่อซ้ำเป็นกลุ่มเดียว','▣')}
      ${statCard('ส่งเดือนนี้',number(s.monthCount),`ยอดค่าส่ง ${money(s.monthCost)} บาท`,'▥')}
      ${statCard('ค่าส่งสะสม',money(s.totalCost),'รวมจากรายการที่มีราคา','฿')}
    </div>
    <div class="period-strip"><div><small>วันนี้</small><b>${number(s.todayCount)} <em>ครั้ง</em></b></div><div><small>สัปดาห์นี้</small><b>${number(s.weekCount)} <em>ครั้ง</em></b></div><div><small>ปีนี้</small><b>${number(s.yearCount)} <em>ครั้ง</em></b></div></div>
    <div class="dashboard-grid">
      <section class="panel"><div class="panel-title"><div><h3>รายการส่งล่าสุด</h3><p>รายการถูกเก็บแยกตามวันที่และเลขติดตาม</p></div><button class="text-btn" data-page="records">ดูทั้งหมด →</button></div>
        ${s.total?`<div class="table-wrap"><table><thead><tr><th>วันที่ส่ง</th><th>บริษัท / ลูกค้า</th><th>เลข EMS</th><th>ผู้รับ</th><th>ราคา (บาท)</th><th>สถานะ</th></tr></thead><tbody>${latestRows(state.records)}</tbody></table></div>`:'<div class="empty-state"><span>▤</span><b>ยังไม่มีประวัติการส่ง</b><p>เพิ่มรายการเองหรือนำเข้า Excel, PDF หรือรูปภาพ</p><button class="btn btn-primary" data-action="add-record">เพิ่มรายการแรก</button></div>'}
      </section>
      <section class="panel"><div class="panel-title"><div><h3>บริษัทที่ส่งมากที่สุด</h3><p>จัดอันดับตามจำนวนครั้งที่ส่ง</p></div></div>
        ${top.length?top.map(g=>`<div class="rank-row"><div class="rank-name" title="${esc(g.name)}">${esc(g.name)}</div><div class="rank-track"><i style="width:${Math.max(3,g.count/max*100)}%"></i></div><b>${number(g.count)}</b></div>`).join(''):'<div class="empty-state compact">ยังไม่มีข้อมูลบริษัท</div>'}
      </section>
    </div>
    <div class="bottom-grid">
      <section class="panel compact-panel"><div class="panel-title"><div><h3>ข้อมูลที่ควรตรวจสอบ</h3><p>รายการที่อาจมีข้อมูลไม่ครบหรือผิดรูปแบบ</p></div></div><div class="review-stat"><strong>${number(s.warnings)}</strong><span>รายการมีคำเตือน</span><button class="text-btn" data-page="records" data-filter="warnings">ตรวจสอบ →</button></div><div class="review-stat"><strong>${number(s.missingTracking)}</strong><span>รายการไม่มีเลข EMS</span></div></section>
      <section class="panel compact-panel"><div class="panel-title"><div><h3>การจัดเก็บข้อมูล</h3><p>ตรวจสอบสถานะการสำรอง</p></div><button class="text-btn" data-page="backup">ตั้งค่า →</button></div><div class="storage-status"><span class="storage-icon">☁</span><div><b>${hasDriveSession()?'เชื่อมต่อ Drive แล้ว':'ยังไม่ได้เชื่อมต่อ Google Drive'}</b><small>${hasDriveSession()?'สำรองอัตโนมัติหลังบันทึกรายการ':'เชื่อม Drive เพื่อเปิดใช้การสำรองอัตโนมัติ'}</small></div></div></section>
    </div>`;
}
function getFilteredRecords() {
  let rows = state.records;
  if (state.companyFilter) { const key = normalizeCompanyKey(state.companyFilter); rows = rows.filter(r => normalizeCompanyKey(r.company) === key); }
  if (state.warningsOnly) rows = rows.filter(r => (r.warnings || []).length || !r.tracking);
  if (state.query.trim()) { const q=state.query.trim().toLocaleLowerCase('th'); rows=rows.filter(r=>[r.company,r.date,r.tracking,r.recipient,r.recipientPhone,r.recipientAddress,r.senderPhone,r.senderAddress,r.reference,r.note,r.sourceFile].some(v=>String(v||'').toLocaleLowerCase('th').includes(q))); }
  if (state.dateFrom) rows=rows.filter(r=>r.date && r.date>=state.dateFrom);
  if (state.dateTo) rows=rows.filter(r=>r.date && r.date<=state.dateTo);
  return rows;
}
function recordsPage() {
  const rows=getFilteredRecords();
  return `${pageHead('ประวัติการส่ง EMS',state.companyFilter?`กำลังดูประวัติของ ${esc(state.companyFilter)} — ${number(rows.length)} ครั้ง`:'ค้นหา กรอง แก้ไข และพิมพ์ประวัติการส่งได้',`<button class="btn" data-action="clear-filters">ล้างตัวกรอง</button><button class="btn" data-action="export-xlsx">ส่งออก Excel</button><button class="btn" data-action="print">พิมพ์รายการ</button><button class="btn btn-primary" data-action="add-record">＋ เพิ่มรายการ</button>`)}
    <section class="panel"><div class="filter-bar"><input class="field-input search" id="record-search" placeholder="ค้นหาบริษัท เลข EMS ผู้รับ หรือหมายเหตุ…" value="${esc(state.query)}"><label>ตั้งแต่ <input class="field-input" type="date" id="date-from" value="${esc(state.dateFrom)}"></label><label>ถึง <input class="field-input" type="date" id="date-to" value="${esc(state.dateTo)}"></label><span class="result-count">${number(rows.length)} / ${number(state.records.length)} รายการ</span></div>
      ${rows.length?`<div class="table-wrap"><table><thead><tr><th>วันที่ส่ง</th><th>บริษัท / ลูกค้า</th><th>เลข EMS</th><th>ผู้รับ</th><th>ค่าส่ง</th><th>สถานะข้อมูล</th><th class="no-print">จัดการ</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${dateText(r.date)}</td><td><b>${esc(r.company||'ไม่ระบุบริษัท')}</b></td><td class="mono">${esc(r.tracking||'—')}</td><td>${esc(r.recipient||'—')}</td><td class="num">${r.cost===''?'—':money(r.cost)}</td><td>${r.warnings?.length?`<span class="tag tag-warn" title="${esc(r.warnings.join('\n'))}">ต้องตรวจสอบ (${r.warnings.length})</span>`:'<span class="tag tag-ok">ปกติ</span>'}</td><td class="no-print"><div class="row-actions"><button class="icon-btn" title="ดูข้อมูล" data-action="view-record" data-id="${esc(r.id)}">⌕</button><button class="icon-btn" title="แก้ไข" data-action="edit-record" data-id="${esc(r.id)}">✎</button><button class="icon-btn danger-icon" title="ลบ" data-action="delete-record" data-id="${esc(r.id)}">×</button></div></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty-state compact"><b>ไม่พบรายการ</b><p>ลองเปลี่ยนคำค้นหาหรือตัวกรองวันที่</p></div>'}
    </section>`;
}
function companiesPage() {
  const groups=groupByCompany(state.records); const q=state.query.toLocaleLowerCase('th'); const visible=groups.filter(g=>!q||g.name.toLocaleLowerCase('th').includes(q));
  return `${pageHead('บริษัทและลูกค้า','รวมบริษัทที่ชื่อซ้ำเป็นกลุ่มเดียว แต่คงรายการและเลข EMS ของแต่ละครั้งไว้ครบ',`<button class="btn" data-action="print-companies">พิมพ์สรุปบริษัท</button><button class="btn btn-primary" data-action="add-record">＋ เพิ่มรายการ</button>`)}
  <section class="panel"><div class="filter-bar"><input class="field-input search" id="company-search" placeholder="ค้นหาชื่อบริษัท…" value="${esc(state.query)}"><span class="result-count">${number(visible.length)} บริษัท</span></div>
  ${visible.length?`<div class="company-grid">${visible.map(g=>`<article class="company-card"><div class="company-card-head"><div class="company-avatar">${esc((g.name||'?').trim().slice(0,1).toUpperCase())}</div><div><h3>${esc(g.name)}</h3><small>${dateText(g.firstDate)} – ${dateText(g.lastDate)}</small></div></div><div class="company-metrics"><div><b>${number(g.count)}</b><small>ครั้งที่ส่ง</small></div><div><b>${money(g.totalCost)}</b><small>ค่าส่งรวม (บาท)</small></div><div><b>${number(g.trackings.length)}</b><small>เลข EMS</small></div></div><div class="company-card-foot"><button class="text-btn" data-action="company-records" data-company="${esc(g.name)}">ดูประวัติการส่ง →</button><button class="text-btn" data-action="print-company" data-company="${esc(g.name)}">พิมพ์</button></div></article>`).join('')}</div>`:'<div class="empty-state compact"><b>ยังไม่มีบริษัท</b><p>บริษัทจะถูกรวมกลุ่มโดยอัตโนมัติเมื่อชื่อหลังปรับรูปแบบตรงกัน</p></div>'}
  <p class="helper-text">ระบบรวมชื่อโดยตัดช่องว่าง เครื่องหมายวรรคตอน และคำลงท้ายทางกฎหมายบางคำเพื่อช่วยจัดกลุ่ม ชื่อที่คล้ายกันแต่ไม่ตรงกันจะยังไม่ถูกรวมอัตโนมัติ เพื่อป้องกันการรวมคนละบริษัทผิดพลาด</p></section>`;
}
function importPage() {
  const staged=state.staged;
  return `${pageHead('นำเข้าข้อมูลจากไฟล์','รองรับ Excel, CSV, Word, PDF และรูปถ่ายเอกสาร พร้อมตรวจตัวอย่างก่อนบันทึก')}
  <section class="panel"><div class="import-zone"><div class="upload-icon">⇧</div><b>เลือกเอกสารที่ต้องการนำเข้า</b><p>ระบบอ่านทุกชีตและพยายามแยกวันที่ บริษัท เลข EMS ผู้รับ ราคา และรายละเอียดอื่น</p><label class="btn btn-primary" for="import-file">เลือกไฟล์</label><input type="file" id="import-file" class="hidden" accept=".xlsx,.xls,.xlsm,.ods,.csv,.docx,.pdf,.txt,.tsv,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff"></div>
  <div class="supported-types"><span>Excel / CSV</span><span>Word DOCX</span><span>PDF</span><span>JPG / PNG</span><span>TXT / TSV</span></div></section>
  ${staged?`<section class="panel import-preview"><div class="panel-title"><div><h3>ตรวจข้อมูลก่อนบันทึก</h3><p>ไฟล์ ${esc(staged.fileName)} • แก้ไขช่องข้อมูลในตารางได้ทันที</p></div><button class="btn" data-action="clear-import">ยกเลิก</button></div><div class="stats-grid mini-stats">${statCard('อ่านได้',number(staged.rows.length),'แถวที่มีข้อมูล','✓')}${statCard('ต้องตรวจ/ไม่ครบ',number(staged.unclassified.length),'เก็บต้นฉบับไว้','!')}${statCard('ชีต / หน้า',number(staged.sheets?.length||0),'ตำแหน่งที่อ่าน','▤')}${statCard('คำเตือน',number(staged.rows.filter(r=>r.warnings?.length).length),'โปรดตรวจสอบก่อนบันทึก','⚑')}</div>
  ${staged.errors?.length?`<div class="notice warning">${esc(staged.errors.join(' • '))}</div>`:''}${staged.ocrPages?.length?`<div class="notice info">ใช้ OCR อ่าน PDF ภาพสแกน หน้า ${staged.ocrPages.join(', ')} — ความแม่นยำขึ้นกับคุณภาพภาพ</div>`:''}
  <div class="table-wrap"><table class="preview-table"><thead><tr><th>#</th><th>วันที่ส่ง</th><th>บริษัท / ลูกค้า</th><th>เลข EMS</th><th>ชื่อผู้รับ</th><th>ค่าส่ง</th><th>คำเตือน</th></tr></thead><tbody>${staged.rows.map((r,i)=>`<tr><td>${i+1}</td>${['date','company','tracking','recipient','cost'].map(field=>`<td><input class="preview-input" data-preview-index="${i}" data-preview-field="${field}" value="${esc(r[field]??'')}" aria-label="${LABELS[field]}"></td>`).join('')}<td>${r.warnings?.length?`<span class="tag tag-warn" title="${esc(r.warnings.join('\n'))}">ตรวจ (${r.warnings.length})</span>`:'<span class="tag tag-ok">อ่านได้</span>'}</td></tr>`).join('') || '<tr><td colspan="7">ไม่พบข้อมูลที่จำแนกเป็นรายการได้</td></tr>'}</tbody></table></div>
  ${staged.unclassified.length?`<div class="notice warning">มี ${number(staged.unclassified.length)} แถวที่ยังแยกข้อมูลไม่ได้ ระบบจะเก็บข้อความต้นฉบับเป็นหมายเหตุเพื่อไม่ให้ข้อมูลสูญหาย</div>`:''}
  <div class="preview-footer"><span>ไม่มีการบันทึกจนกว่าจะกดยืนยัน • เลข EMS ซ้ำจะติดคำเตือน แต่จะไม่ลบทิ้ง</span><button class="btn btn-primary" data-action="save-import">ยืนยันและบันทึก ${number(staged.rows.length+staged.unclassified.length)} แถว</button></div></section>`:''}`;
}
function backupPage() {
  const size=state.storage?.usage?`${(state.storage.usage/1024/1024).toFixed(1)} MB`:'—';
  return `${pageHead('สำรองและกู้คืนข้อมูล','เก็บข้อมูลหลักในอุปกรณ์ และสำรองไฟล์ขึ้น Google Drive เมื่อเชื่อมต่อแล้ว')}
  <div class="backup-grid"><section class="panel"><div class="panel-title"><div><h3>Google Drive</h3><p>เชื่อมต่อบัญชีเพื่อสำรองไฟล์ JSON รายวันและไฟล์ล่าสุด</p></div><span class="drive-badge ${hasDriveSession()?'connected':''}">${hasDriveSession()?'เชื่อมต่อแล้ว':'ยังไม่เชื่อมต่อ'}</span></div>
  <div class="field-block"><label for="drive-client-id">Google OAuth Client ID</label><input id="drive-client-id" class="field-input" placeholder="xxxxxxxx.apps.googleusercontent.com" value="${esc(state.driveClientId)}"><small>Client ID ไม่ใช่รหัสผ่าน บันทึกไว้ในเครื่องนี้เท่านั้น</small></div>
  <div class="button-row"><button class="btn" data-action="save-drive-id">บันทึก Client ID</button><button class="btn btn-primary" data-action="connect-drive">${hasDriveSession()?'เชื่อมต่ออีกครั้ง':'เชื่อมต่อ Google Drive'}</button><button class="btn" data-action="drive-backup" ${hasDriveSession()?'':'disabled'}>สำรองตอนนี้</button></div>
  <div class="drive-info">${hasDriveSession()?'<b>เปิดใช้สำรองอัตโนมัติในเซสชันนี้แล้ว</b><p>หลังบันทึกรายการใหม่ ระบบจะอัปเดตไฟล์สำรองล่าสุดและไฟล์รายวันบน Drive</p>':'<b>หลังเชื่อมต่อแล้ว</b><p>ระบบจะขอสิทธิ์จัดการเฉพาะไฟล์ที่แอปสร้างใน Drive และสำรองหลังการบันทึกในเซสชันที่เชื่อมต่ออยู่</p>'}</div>
  <div class="button-row"><button class="btn" data-action="list-drive" ${hasDriveSession()?'':'disabled'}>ดูไฟล์สำรองใน Drive</button><button class="btn btn-quiet" data-action="disconnect-drive" ${hasDriveSession()?'':'disabled'}>ตัดการเชื่อมต่อ</button></div>
  ${state.driveFiles.length?`<div class="drive-files">${state.driveFiles.map(f=>`<div class="drive-file"><div><b>${esc(f.name)}</b><small>${f.modifiedTime?dateText(f.modifiedTime.slice(0,10)):''}</small></div><button class="btn btn-small" data-action="restore-drive" data-file-id="${esc(f.id)}">กู้คืน</button></div>`).join('')}</div>`:''}</section>
  <section class="panel"><h3>สำรอง / กู้คืนด้วยไฟล์</h3><p class="panel-sub">ดาวน์โหลดไฟล์ JSON เก็บไว้อีกชุด หรือกู้คืนจากไฟล์สำรองเดิม</p><div class="backup-action"><span class="backup-icon">⇩</span><div><b>ดาวน์โหลดข้อมูลสำรอง</b><small>รวมประวัติ EMS และบันทึกเหตุการณ์</small></div><button class="btn" data-action="download-backup">ดาวน์โหลด JSON</button></div><div class="backup-action"><span class="backup-icon">⇧</span><div><b>กู้คืนข้อมูลจากไฟล์</b><small>เลือกไฟล์ EMS Management Pro JSON</small></div><label class="btn" for="restore-file">เลือกไฟล์</label><input id="restore-file" type="file" accept="application/json,.json" class="hidden"></div><div class="notice warning">กู้คืนแบบแทนที่ข้อมูลเดิมจะลบรายการเดิมทั้งหมด ควรสำรองก่อนทุกครั้ง</div></section></div>
  <section class="panel storage-panel"><h3>สถานะข้อมูลในเครื่องนี้</h3><div class="storage-grid"><div><small>ประวัติ EMS</small><b>${number(state.records.length)} รายการ</b></div><div><small>บริษัท / ลูกค้า</small><b>${number(groupByCompany(state.records).length)} บริษัท</b></div><div><small>พื้นที่จัดเก็บโดยประมาณ</small><b>${size}</b></div><div><small>ฐานข้อมูล</small><b>IndexedDB</b></div></div></section>
  <section class="panel"><h3>ข้อควรรู้เรื่องการสำรอง</h3><ul class="plain-list"><li>ข้อมูลใช้งานจริงเก็บในเบราว์เซอร์/อุปกรณ์เครื่องนี้ และเปิดใช้แบบออฟไลน์ได้</li><li>Google Drive เป็นสำเนาสำรอง ไม่ใช่ฐานข้อมูลซิงก์สดระหว่างหลายเครื่อง</li><li>การสำรองอัตโนมัติทำงานได้เมื่อเชื่อม Drive และยังมีสิทธิ์ในเซสชันนั้น หากเปิดแอปใหม่ให้เชื่อมต่อใหม่</li><li>ควรดาวน์โหลดไฟล์สำรอง JSON แยกเก็บเป็นระยะ และทดสอบกู้คืน</li></ul></section>`;
}
function settingsPage() {
  return `${pageHead('ตั้งค่าระบบ','ข้อมูลทั่วไปและคำแนะนำสำหรับการติดตั้งใช้งาน')}
  <section class="panel"><h3>ข้อมูลแอปพลิเคชัน</h3><div class="storage-grid"><div><small>ชื่อระบบ</small><b>EMS Management Pro</b></div><div><small>เวอร์ชัน</small><b>${APP_VERSION}</b></div><div><small>รูปแบบ</small><b>Web App + PWA</b></div><div><small>ฐานข้อมูล</small><b>IndexedDB Local-first</b></div></div></section>
  <section class="panel"><h3>หลักการรวมบริษัทซ้ำ</h3><p class="body-copy">ระบบสร้างกลุ่มบริษัทจากชื่อที่ผ่านการปรับรูปแบบ เช่น ตัดช่องว่าง เครื่องหมายวรรคตอน และคำลงท้ายทางกฎหมายบางรูปแบบ แต่จะไม่ลบประวัติการส่ง แต่ละครั้งจะมีวันที่ เลข EMS ราคา ผู้รับ และแหล่งที่มาของตัวเอง หากชื่อบริษัทใกล้เคียงแต่ไม่ตรงกัน ระบบจะไม่รวมเองเพื่อป้องกันการรวมผิดบริษัท</p></section>
  <section class="panel"><h3>ข้อจำกัดที่ควรทราบ</h3><ul class="plain-list"><li>การอ่าน OCR ภาษาไทยจากภาพเบลอ เอียง หรือความละเอียดต่ำอาจผิดพลาด ต้องตรวจตัวอย่างก่อนบันทึก</li><li>ระบบไม่ทิ้งเลข EMS ที่ผิดรูปแบบ แต่จะแสดงคำเตือนให้ตรวจสอบ</li><li>ข้อมูลอยู่คนละชุดตามเบราว์เซอร์/อุปกรณ์ การสำรอง Drive ช่วยกู้คืน แต่ไม่ทำให้หลายเครื่องแก้ไขฐานข้อมูลเดียวกันแบบเรียลไทม์</li><li>หากต้องใช้หลายพนักงานพร้อมกัน ต้องเพิ่ม Backend กลาง ระบบเข้าสู่ระบบ และการกำหนดสิทธิ์ก่อนใช้งานจริง</li></ul></section>`;
}
function modalMarkup() {
  if (!state.modal) return '';
  const r=state.modal.record||{}; const mode=state.modal.mode;
  if (mode==='view') return `<div class="modal-backdrop" data-action="close-modal"><section class="modal" role="dialog" aria-modal="true"><div class="modal-head"><h3>รายละเอียดรายการส่ง</h3><button class="icon-btn" data-action="close-modal">×</button></div><div class="detail-grid">${Object.entries(LABELS).map(([f,l])=>`<div><small>${l}</small><b>${esc(r[f]??'—')||'—'}</b></div>`).join('')}</div><div class="field-block"><label>ข้อความต้นฉบับ</label><pre class="raw-box">${esc(r.rawText||'ไม่มีข้อความต้นฉบับ')}</pre></div><div class="field-block"><label>แหล่งที่มา</label><p>${esc(r.sourceFile||'บันทึกเอง')} • ${esc(r.sourceLocation||'')}</p></div>${r.warnings?.length?`<div class="notice warning">${esc(r.warnings.join(' • '))}</div>`:''}<div class="modal-foot"><button class="btn" data-action="close-modal">ปิด</button></div></section></div>`;
  const field=(name,label,type='text',span='')=>`<label class="form-field ${span}"><span>${label}</span><input name="${name}" type="${type}" value="${esc(r[name]??'')}"></label>`;
  return `<div class="modal-backdrop" data-action="close-modal"><section class="modal" role="dialog" aria-modal="true"><div class="modal-head"><h3>${mode==='edit'?'แก้ไขรายการ EMS':'เพิ่มรายการส่ง EMS'}</h3><button class="icon-btn" data-action="close-modal">×</button></div><form id="record-form" data-id="${esc(r.id||'')}"><div class="form-grid">${field('date','วันที่ส่ง','date')}${field('company','บริษัท / ลูกค้า')}${field('tracking','เลข EMS / เลขติดตาม')}${field('recipient','ชื่อผู้รับ')}${field('recipientPhone','เบอร์โทรผู้รับ')}${field('senderPhone','เบอร์โทรผู้ส่ง')}${field('cost','ค่าส่ง (บาท)','number')}${field('service','ประเภทบริการ')}${field('status','สถานะ')}${field('reference','เลขอ้างอิง')}${field('senderAddress','ที่อยู่ผู้ส่ง','text','span-2')}${field('recipientAddress','ที่อยู่ผู้รับ','text','span-2')}${field('note','หมายเหตุ','text','span-2')}</div><div class="modal-foot"><button type="button" class="btn" data-action="close-modal">ยกเลิก</button><button type="submit" class="btn btn-primary">บันทึกข้อมูล</button></div></form></section></div>`;
}
function printMarkup() {
  if (state.printMode === 'companies') {
    const groups = groupByCompany(state.records);
    return `<div class="print-sheet"><h1>รายงานสรุปการส่ง EMS แยกตามบริษัท</h1><p>พิมพ์เมื่อ ${dateText(today())} • ${number(groups.length)} บริษัท</p><table><thead><tr><th>บริษัท / ลูกค้า</th><th>จำนวนครั้งที่ส่ง</th><th>เลข EMS</th><th>ค่าส่งรวม (บาท)</th><th>วันที่ส่งครั้งแรก</th><th>วันที่ส่งล่าสุด</th></tr></thead><tbody>${groups.map(g=>`<tr><td>${esc(g.name)}</td><td>${number(g.count)}</td><td>${esc(g.trackings.join(', '))}</td><td>${money(g.totalCost)}</td><td>${dateText(g.firstDate)}</td><td>${dateText(g.lastDate)}</td></tr>`).join('')}</tbody></table><p class="print-total">รวม ${number(state.records.length)} ครั้ง • ยอดค่าส่ง ${money(state.records.reduce((s,r)=>s+(Number(r.cost)||0),0))} บาท</p></div>`;
  }
  const rows=getFilteredRecords();
  return `<div class="print-sheet"><h1>รายงานประวัติการส่ง EMS</h1><p>พิมพ์เมื่อ ${dateText(today())} • ${number(rows.length)} รายการ${state.companyFilter?` • บริษัท ${esc(state.companyFilter)}`:''}</p><table><thead><tr><th>วันที่ส่ง</th><th>บริษัท / ลูกค้า</th><th>เลข EMS</th><th>ชื่อผู้รับ</th><th>ค่าส่ง (บาท)</th><th>หมายเหตุ</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${dateText(r.date)}</td><td>${esc(r.company)}</td><td>${esc(r.tracking)}</td><td>${esc(r.recipient)}</td><td>${r.cost===''?'':money(r.cost)}</td><td>${esc(r.note)}</td></tr>`).join('')}</tbody></table><p class="print-total">รวมจำนวน ${number(rows.length)} รายการ • ยอดค่าส่ง ${money(rows.reduce((s,r)=>s+(Number(r.cost)||0),0))} บาท</p></div>`;
}
function render() {
  const view=({dashboard,records:recordsPage,companies:companiesPage,import:importPage,backup:backupPage,settings:settingsPage})[state.page]();
  root.innerHTML=`<div class="app-layout">${nav()}<main class="main-content">${topbar()}${notice()}<div class="page-content">${view}</div><footer class="app-footer no-print">EMS Management Pro ${APP_VERSION} • ข้อมูลหลักอยู่ในอุปกรณ์นี้ • สำรองข้อมูลอย่างสม่ำเสมอ</footer></main></div>${modalMarkup()}<div id="print-report">${printMarkup()}</div>`;
}
async function refresh() { state.records=await getRecords(); state.storage=await storageEstimate(); render(); }
function download(blob,name) {
  const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=name; document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1500);
}
async function backupFileDownload() {
  const payload=await makeBackup(); download(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),`EMS-Management-Pro-Backup-${today()}.json`); notify('สร้างไฟล์สำรอง JSON แล้ว'); render();
}
async function driveBackupNow(show=true) {
  if (!hasDriveSession()) throw new Error('กรุณาเชื่อมต่อ Google Drive ก่อน');
  state.driveBusy=true;
  try { const result=await backupToDrive(await makeBackup()); if(show) notify(`สำรอง Google Drive สำเร็จ • ${number(result.records)} รายการ`); return result; }
  finally { state.driveBusy=false; }
}
async function afterSave(message) {
  if (hasDriveSession()) {
    try { await driveBackupNow(false); notify(`${message} และสำรอง Google Drive แล้ว`); }
    catch(e) { notify(`${message} แต่สำรอง Drive ไม่สำเร็จ: ${e.message} — โปรดเชื่อมต่อใหม่หรือสำรองด้วยตนเอง`, 'warning'); }
  } else notify(`${message} (บันทึกในอุปกรณ์แล้ว)`);
}
function openModal(mode, record={}) { state.modal={mode,record}; render(); }
async function stageFile(file) {
  if(!file)return;
  state.busy=true; notify(`กำลังอ่านไฟล์ ${file.name}…`,'info'); render();
  try {
    const result=await importFile(file);
    const seen=new Set(state.records.map(r=>normalizeTracking(r.tracking)).filter(Boolean));
    const stagedRows=(result.rows||[]).map(row=>{
      const tracking=normalizeTracking(row.tracking); const duplicate=Boolean(tracking&&seen.has(tracking)); if(tracking)seen.add(tracking);
      return {...row,warnings:[...new Set([...(row.warnings||[]),...(duplicate?['เลข EMS ซ้ำกับรายการเดิมหรือซ้ำในไฟล์นำเข้า — เก็บไว้และโปรดตรวจสอบ']:[])])]};
    });
    state.staged={...result,fileName:file.name,rows:stagedRows,unclassified:result.unclassified||[]}; state.page='import'; notify(`อ่านไฟล์เสร็จ พบ ${number(stagedRows.length+state.staged.unclassified.length)} แถว กรุณาตรวจตัวอย่างก่อนบันทึก`); await addAudit('import.preview',{file:file.name,rows:stagedRows.length,unclassified:state.staged.unclassified.length});
  } catch(e) { notify(`อ่านไฟล์ไม่สำเร็จ: ${e.message}`,'error'); }
  finally { state.busy=false; render(); }
}
async function saveImport() {
  if(!state.staged)return;
  const stage=state.staged;
  const seenTrackings=new Set(state.records.map(r=>normalizeTracking(r.tracking)).filter(Boolean));
  const checkedRows=stage.rows.map(row=>{const tracking=normalizeTracking(row.tracking);const duplicate=Boolean(tracking&&seenTrackings.has(tracking));if(tracking)seenTrackings.add(tracking);return {...row,warnings:[...(row.warnings||[]).filter(w=>!String(w).includes('เลข EMS ซ้ำ')&&!String(w).includes('เลขติดตามซ้ำ')&&!String(w).includes('วันที่ส่งไม่ตรงรูปแบบ')&&!String(w).includes('อ่านค่าส่งไม่เป็นตัวเลข')),...(duplicate?['เลข EMS ซ้ำกับรายการเดิมหรือซ้ำในไฟล์นำเข้า — โปรดตรวจสอบ']:[])]};});
  const all=[...checkedRows,...stage.unclassified.map(x=>({date:'',company:'',tracking:'',recipient:'',cost:'',note:x.rawText||'',rawText:x.rawText||'',sourceFile:stage.fileName,sourceLocation:x.sourceLocation||'',warnings:[`${x.reason||'จำแนกไม่ได้'} — เก็บต้นฉบับไว้`]}))];
  if(!all.length){notify('ไม่มีรายการให้บันทึก','warning');render();return;}
  const warns=all.filter(r=>r.warnings?.length).length;
  if(!confirm(`ยืนยันบันทึก ${all.length} รายการ?\nมี ${warns} รายการที่ต้องตรวจสอบ\nระบบจะเก็บทุกแถวแยกเป็นรายการ ไม่ลบเลขซ้ำอัตโนมัติ`))return;
  try {
    const records=all.map(row=>makeRecord({...row,sourceFile:row.sourceFile||stage.fileName}));
    await putRecords(records); state.staged=null; await refresh(); await afterSave(`บันทึก ${records.length} รายการสำเร็จ`); render();
  }catch(e){notify(`บันทึกไม่สำเร็จ: ${e.message}`,'error');render();}
}
async function saveManual(form) {
  const data=Object.fromEntries(new FormData(form).entries()); const previous=state.records.find(r=>r.id===form.dataset.id);
  const tracking=normalizeTracking(data.tracking);
  const duplicate=Boolean(tracking&&state.records.some(r=>r.id!==previous?.id&&normalizeTracking(r.tracking)===tracking));
  const warnings=[...(previous?.warnings||[]).filter(w=>!String(w).includes('เลข EMS ซ้ำ')&&!String(w).includes('เลขติดตามซ้ำ')&&!String(w).startsWith('รูปแบบเลขติดตาม')&&!String(w).includes('วันที่ส่งไม่ตรงรูปแบบ')&&!String(w).includes('อ่านค่าส่งไม่เป็นตัวเลข')&&!String(w).includes('อ่านค่าส่งไม่เป็นตัวเลข')),...(duplicate?['เลข EMS ซ้ำกับรายการอื่น — โปรดตรวจสอบ']:[])];
  const record=makeRecord({...previous,...data,id:previous?.id||createId(),warnings,sourceFile:previous?.sourceFile||'',sourceLocation:previous?.sourceLocation||'',rawText:previous?.rawText||''});
  await putRecord(record); state.modal=null; await refresh(); await afterSave('บันทึกรายการ EMS แล้ว'); render();
}
async function exportExcel() { const bytes=toWorkbook(getFilteredRecords()); download(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),`EMS-Records-${today()}.xlsx`); notify('ส่งออก Excel แล้ว'); render(); }
function printNow() { window.print(); }
async function connectDrive() {
  setOAuthClientId(state.driveClientId);
  // Trigger the Google popup immediately inside the click gesture before awaiting IndexedDB.
  const connection = connectGoogleDrive();
  await setSetting('driveClientId', state.driveClientId);
  await connection;
  await driveBackupNow(false); notify('เชื่อมต่อ Google Drive และสำรองข้อมูลครั้งแรกแล้ว'); render();
}
async function restoreFromDrive(id) {
  const payload=await downloadBackup(id); const replace=confirm('ต้องการแทนที่ข้อมูล EMS ในอุปกรณ์นี้ด้วยไฟล์จาก Drive หรือไม่?\nกด OK = แทนที่ข้อมูลเดิม\nกด Cancel = ยกเลิกการกู้คืน');
  if(!replace)return;
  if(!confirm('ยืนยันอีกครั้ง: ข้อมูลปัจจุบันจะถูกแทนที่ทั้งหมด'))return;
  const count=await restoreBackup(payload,true); await refresh(); notify(`กู้คืนข้อมูลจาก Drive สำเร็จ ${number(count)} รายการ`); render();
}

root.addEventListener('click',async event=>{
  const el=event.target.closest('[data-page],[data-action]'); if(!el)return;
  if(el.dataset.page){ state.page=el.dataset.page; if(el.dataset.filter==='warnings')state.query=''; state.notice=''; render(); return; }
  const action=el.dataset.action;
  try {
    if(action==='dismiss-notice'){state.notice='';render();}
    else if(action==='add-record')openModal('add');
    else if(action==='close-modal'){if(el===event.target||el.tagName==='BUTTON'){state.modal=null;render();}}
    else if(action==='edit-record'||action==='view-record'){const r=state.records.find(x=>x.id===el.dataset.id);if(r)openModal(action==='edit-record'?'edit':'view',r);}
    else if(action==='delete-record'){const r=state.records.find(x=>x.id===el.dataset.id);if(r&&confirm(`ยืนยันลบรายการ ${r.tracking||r.company||''} ?`)){await removeRecord(r.id);await refresh();await afterSave('ลบรายการแล้ว');render();}}
    else if(action==='company-records'){state.companyFilter=el.dataset.company;state.query='';state.page='records';render();}
    else if(action==='clear-filters'){state.companyFilter='';state.query='';state.dateFrom='';state.dateTo='';state.warningsOnly=false;render();}
    else if(action==='clear-import'){state.staged=null;state.notice='';render();}
    else if(action==='save-import')await saveImport();
    else if(action==='export-xlsx')await exportExcel();
    else if(action==='print'){state.printMode='records';render();printNow();}
    else if(action==='print-company'){state.companyFilter=el.dataset.company;state.printMode='records';render();printNow();}
    else if(action==='print-companies'){state.printMode='companies';render();printNow();}
    else if(action==='download-backup')await backupFileDownload();
    else if(action==='save-drive-id'){state.driveClientId=document.getElementById('drive-client-id')?.value.trim()||'';await setSetting('driveClientId',state.driveClientId);notify('บันทึก Google OAuth Client ID ในอุปกรณ์แล้ว');render();}
    else if(action==='connect-drive'){state.driveClientId=document.getElementById('drive-client-id')?.value.trim()||state.driveClientId;await connectDrive();}
    else if(action==='drive-backup'){await driveBackupNow(true);render();}
    else if(action==='list-drive'){state.driveFiles=await listDriveBackups();notify(`พบไฟล์สำรอง ${state.driveFiles.length} ไฟล์`);render();}
    else if(action==='restore-drive')await restoreFromDrive(el.dataset.fileId);
    else if(action==='disconnect-drive'){disconnectDrive();notify('ตัดการเชื่อมต่อ Google Drive แล้ว');render();}
  }catch(e){notify(e.message||String(e),'error');render();}
});
root.addEventListener('input',event=>{
  const t=event.target;
  if(t.id==='record-search'){state.query=t.value;const pos=t.selectionStart;render();const el=document.getElementById('record-search');el?.focus();el?.setSelectionRange(pos,pos);}
  if(t.id==='company-search'){state.query=t.value;const pos=t.selectionStart;render();const el=document.getElementById('company-search');el?.focus();el?.setSelectionRange(pos,pos);}
  if(t.dataset.previewIndex!==undefined){const i=Number(t.dataset.previewIndex),field=t.dataset.previewField;if(state.staged?.rows[i]&&field){state.staged.rows[i][field]=t.value;if(field==='tracking'){state.staged.rows[i].warnings=[...(state.staged.rows[i].warnings||[]).filter(w=>!String(w).startsWith('รูปแบบเลขติดตาม')), ...[]];}}}
});
root.addEventListener('change',async event=>{
  const t=event.target;
  if(t.id==='import-file')await stageFile(t.files?.[0]);
  if(t.id==='date-from'){state.dateFrom=t.value;render();}
  if(t.id==='date-to'){state.dateTo=t.value;render();}
  if(t.id==='drive-client-id'){state.driveClientId=t.value.trim();}
  if(t.id==='restore-file'){
    const file=t.files?.[0];if(!file)return;
    try{const payload=JSON.parse(await file.text());if(!confirm('ต้องการแทนที่ข้อมูลเดิมด้วยไฟล์สำรองหรือไม่?'))return;if(!confirm('ยืนยันอีกครั้ง: ข้อมูลเดิมจะถูกแทนที่'))return;const count=await restoreBackup(payload,true);await refresh();notify(`กู้คืนข้อมูลสำเร็จ ${number(count)} รายการ`);render();}
    catch(e){notify(`กู้คืนไม่สำเร็จ: ${e.message}`,'error');render();}
  }
});
root.addEventListener('submit',async event=>{if(event.target.id==='record-form'){event.preventDefault();try{await saveManual(event.target);}catch(e){notify(`บันทึกไม่สำเร็จ: ${e.message}`,'error');render();}}});

async function init() {
  try {
    await initDB();
    if(navigator.storage?.persist)navigator.storage.persist().catch(()=>false);
    state.driveClientId=await getSetting('driveClientId','');
    state.records=await getRecords(); state.storage=await storageEstimate(); render();
    if('serviceWorker' in navigator && location.protocol!=='file:')navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(e=>console.warn('PWA worker registration failed',e));
  } catch(e) { root.innerHTML=`<main class="fatal"><h1>เปิด EMS Management Pro ไม่สำเร็จ</h1><p>${esc(e.message)}</p><button onclick="location.reload()">ลองใหม่</button></main>`; }
}
init();
