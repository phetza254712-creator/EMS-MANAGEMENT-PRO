export const APP_VERSION = '1.0.0';
export const FIELDS = ['date', 'company', 'tracking', 'recipient', 'recipientPhone', 'recipientAddress', 'senderPhone', 'senderAddress', 'cost', 'service', 'status', 'reference', 'note'];
export const LABELS = {
  date: 'วันที่ส่ง', company: 'บริษัท / ลูกค้า', tracking: 'เลข EMS / เลขติดตาม',
  recipient: 'ชื่อผู้รับ', recipientPhone: 'เบอร์โทรผู้รับ', recipientAddress: 'ที่อยู่ผู้รับ', senderPhone: 'เบอร์โทรผู้ส่ง', senderAddress: 'ที่อยู่ผู้ส่ง',
  cost: 'ค่าส่ง (บาท)', service: 'ประเภทบริการ', status: 'สถานะ', reference: 'เลขอ้างอิง', note: 'หมายเหตุ'
};

const HEADER_ALIASES = {
  date: ['วันที่ส่ง','วันที่','วันส่ง','วันเดือนปี','วัน เดือน ปี','วันที่จัดส่ง','วันที่รับฝาก','วันรับฝาก','date','shipdate','shippingdate','posteddate'],
  company: ['บริษัท','ชื่อบริษัท','บริษัท/ลูกค้า','ชื่อบริษัท/ลูกค้า','ลูกค้า','ชื่อลูกค้า','ผู้ส่ง','ชื่อผู้ส่ง','ต้นทาง','company','companyname','customer','customername','sender','client'],
  tracking: ['เลขems','เลข ems','เลขอีเอ็มเอส','หมายเลขems','เลขพัสดุ','เลขติดตาม','หมายเลขพัสดุ','เลขที่พัสดุ','เลขที่ems','รหัสพัสดุ','tracking','trackingnumber','trackno','ems','barcode','consignmentno'],
  recipient: ['ผู้รับ','ชื่อผู้รับ','ผู้รับพัสดุ','ชื่อผู้รับพัสดุ','recipient','recipientname','consignee'],
  recipientPhone: ['เบอร์โทรผู้รับ','โทรศัพท์ผู้รับ','เบอร์ผู้รับ','โทรผู้รับ','recipientphone','recipienttel','consigneephone'],
  senderPhone: ['เบอร์โทรผู้ส่ง','โทรศัพท์ผู้ส่ง','เบอร์ผู้ส่ง','โทรผู้ส่ง','senderphone','sendertel','companyphone'],
  recipientAddress: ['ที่อยู่ผู้รับ','ที่อยู่ปลายทาง','ที่อยู่จัดส่ง','ที่อยู่ผู้รับพัสดุ','recipientaddress','deliveryaddress','destinationaddress'],
  senderAddress: ['ที่อยู่บริษัท','ที่อยู่ผู้ส่ง','ที่อยู่ต้นทาง','ที่อยู่ลูกค้า','companyaddress','senderaddress','originaddress'],
  cost: ['ค่าส่ง','ค่าจัดส่ง','ราคา','ค่าบริการ','ค่าขนส่ง','จำนวนเงิน','ยอดเงิน','ค่าธรรมเนียม','cost','price','shippingcost','amount','fee','charge'],
  service: ['บริการ','ประเภทบริการ','ประเภทพัสดุ','service','servicetype'],
  status: ['สถานะ','status'],
  reference: ['เลขอ้างอิง','เลขที่ใบส่ง','เลขที่รายการ','reference','referenceno','invoice'],
  note: ['หมายเหตุ','รายละเอียด','บันทึก','note','remark','description','memo']
};

const clean = (v) => String(v ?? '').replace(/\u00a0/g, ' ').replace(/[\r\n\t]+/g, ' ').trim();
const compact = (v) => clean(v).toLocaleLowerCase('th').normalize('NFKC').replace(/[\s_\-./\\()[\]{}（）:：;,'"`~!@#$%^&*+=<>?|]/g, '');
export const normalizeHeader = compact;

export function fieldForHeader(value) {
  const header = compact(value);
  if (!header) return null;
  for (const [field, names] of Object.entries(HEADER_ALIASES)) {
    if (names.some((name) => compact(name) === header)) return field;
  }
  const patterns = [
    ['tracking', /(?:เลขems|เลขอีเอ็มเอส|เลขพัสดุ|เลขติดตาม|tracking|barcode)/i],
    ['date', /(?:วันที่ส่ง|วันเดือนปี|วันที่จัดส่ง|shipdate)/i],
    ['company', /(?:ชื่อบริษัท|ชื่อลูกค้า|บริษัทลูกค้า|companyname|customername)/i],
    ['recipient', /(?:ชื่อผู้รับ|recipientname|consignee)/i],
    ['cost', /(?:ค่าส่ง|ค่าจัดส่ง|ค่าขนส่ง|shippingcost)/i]
  ];
  return patterns.find(([, pattern]) => pattern.test(header))?.[0] ?? null;
}

export function parseDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value >= 20000 && value <= 90000) return new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000).toISOString().slice(0, 10);
    return '';
  }
  const text = clean(value);
  if (!text) return '';
  let m = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) {
    let y = Number(m[1]); if (y > 2400) y -= 543;
    return validDate(y, Number(m[2]), Number(m[3]));
  }
  m = text.match(/^(\d{1,2})[\s./-](\d{1,2})[\s./-](\d{2,4})$/);
  if (m) {
    let y = Number(m[3]);
    if (y < 100) y += y >= 50 ? 2500 : 2000;
    if (y > 2400) y -= 543;
    return validDate(y, Number(m[2]), Number(m[1]));
  }
  const parsed = Date.parse(text);
  return Number.isNaN(parsed) ? '' : new Date(parsed).toISOString().slice(0, 10);
}
function validDate(y, m, d) {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : '';
}

export function normalizeTracking(value) {
  return clean(value).toUpperCase().replace(/[‐-‒–—−]/g, '-').replace(/[^A-Z0-9]/g, '');
}
export function findTrackings(value) {
  const text = clean(value).toUpperCase().replace(/[‐-‒–—−]/g, '-');
  const patterns = [/[A-Z]{2}[\s-]*(?:\d[\s-]*){6,13}(?:[A-Z]{2})?/g, /\b\d{12,15}\b/g];
  const found = [];
  for (const pattern of patterns) for (const match of text.matchAll(pattern)) {
    const tracking = normalizeTracking(match[0]);
    if (tracking.length >= 8 && !found.includes(tracking)) found.push(tracking);
  }
  return found;
}
export function trackingWarnings(value) {
  const id = normalizeTracking(value);
  if (!id) return [];
  if (!/^[A-Z]{2}\d{6,13}[A-Z]{0,2}$/.test(id) && !/^\d{10,15}$/.test(id)) return ['รูปแบบเลขติดตามไม่ตรงรูปแบบทั่วไป โปรดตรวจสอบ แต่ระบบจะเก็บข้อมูลไว้'];
  return [];
}
export function normalizeCompanyKey(value) {
  let s = clean(value).toLocaleLowerCase('th');
  s = s.replace(/บริษัท|บจก\.?|หจก\.?|ห้างหุ้นส่วนจำกัด|ห้างหุ้นส่วน|จำกัดมหาชน|จำกัด|มหาชน/g, ' ');
  s = s.normalize('NFKC');
  s = s.replace(/\b(co\.?\s*ltd\.?|company|limited|ltd\.?|incorporated|inc\.?|corp\.?|corporation)\b/gi, ' ');
  s = s.replace(/[^\p{L}\p{N}]/gu, '');
  return s || '';
}
export function createId() {
  return globalThis.crypto?.randomUUID?.() || `ems-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
export function makeRecord(input = {}) {
  const now = new Date().toISOString();
  const record = {
    id: input.id || createId(), date: parseDate(input.date) || clean(input.date), company: clean(input.company),
    tracking: clean(input.tracking), recipient: clean(input.recipient), recipientAddress: clean(input.recipientAddress),
    senderAddress: clean(input.senderAddress), cost: input.cost === '' || input.cost == null ? '' : Number(String(input.cost).replace(/[,฿\s]/g, '')),
    service: clean(input.service), status: clean(input.status) || 'ส่งแล้ว', reference: clean(input.reference), note: clean(input.note),
    rawText: clean(input.rawText), sourceFile: clean(input.sourceFile), sourceLocation: clean(input.sourceLocation),
    warnings: [...new Set([...(input.warnings || []), ...trackingWarnings(input.tracking), ...(input.date && !parseDate(input.date) ? ['วันที่ส่งไม่ตรงรูปแบบที่ระบบอ่านได้ โปรดตรวจสอบ'] : [])])],
    confidence: input.confidence || 'manual', createdAt: input.createdAt || now, updatedAt: now
  };
  if (record.cost !== '' && (!Number.isFinite(record.cost) || record.cost < 0)) throw new Error('ค่าส่งต้องเป็นตัวเลขตั้งแต่ 0 บาทขึ้นไป');
  return record;
}

function rowText(row) { return row.map(clean).filter(Boolean).join(' | '); }
function isDate(v) { return Boolean(parseDate(v)); }
function isCost(v) { const s = clean(v).replace(/[฿,\s]/g, ''); return s !== '' && /^\d+(?:\.\d{1,2})?$/.test(s); }
function isAddress(v) { return clean(v).length > 14 && /(ถนน|ซอย|ตำบล|อำเภอ|จังหวัด|แขวง|เขต|หมู่|road|street|district|province)/i.test(clean(v)); }
function companyLike(v) { return /(บริษัท|จำกัด|มหาชน|หจก\.?|ห้างหุ้นส่วน|co\.?\s*ltd|company|limited|trading|logistic|logistics|express|transport|ขนส่ง)/i.test(clean(v)); }

function detectHeader(matrix) {
  let best = { index: -1, score: 0, map: new Map() };
  for (let i = 0; i < Math.min(matrix.length, 50); i++) {
    const map = new Map();
    (matrix[i] || []).forEach((v, col) => { const f = fieldForHeader(v); if (f && ![...map.values()].includes(f)) map.set(col, f); });
    if (map.size > best.score) best = { index: i, score: map.size, map };
  }
  return best;
}
function inferColumns(matrix, headerIndex) {
  const sample = matrix.slice(headerIndex + 1, headerIndex + 41);
  const width = Math.max(0, ...sample.map((r) => r?.length || 0));
  const metrics = Array.from({ length: width }, (_, col) => {
    const vals = sample.map((r) => r?.[col]).filter((v) => clean(v));
    const ratio = (fn) => vals.length ? vals.filter(fn).length / vals.length : 0;
    const normalized = vals.map((v) => clean(v).toLocaleLowerCase('th'));
    const uniqueRatio = vals.length ? new Set(normalized).size / vals.length : 1;
    return { date: ratio(isDate), tracking: ratio((v) => findTrackings(v).length > 0), cost: ratio(isCost), address: ratio(isAddress), company: ratio(companyLike), text: ratio((v) => /[\p{L}]/u.test(clean(v)) && !isDate(v) && !findTrackings(v).length && !isAddress(v)), repeat: 1 - uniqueRatio };
  });
  const result = new Map(); const used = new Set();
  const assign = (field, score, threshold) => {
    let win = -1, best = threshold;
    metrics.forEach((m, i) => { if (!used.has(i) && score(m) > best) { best = score(m); win = i; } });
    if (win >= 0) { result.set(win, field); used.add(win); }
  };
  assign('tracking', (m) => m.tracking, .2);
  assign('date', (m) => m.date, .25);
  assign('cost', (m) => m.cost, .65);
  assign('senderAddress', (m) => m.address, .4);
  assign('company', (m) => Math.max(m.company, m.text * .72 + m.repeat * .12), .5);
  assign('recipient', (m) => m.text, .68);
  return result;
}
function draftFromRow(row, fields, meta, companyContext) {
  const record = { date: '', company: '', tracking: '', recipient: '', recipientAddress: '', senderAddress: '', cost: '', service: '', status: '', reference: '', note: '', rawText: rowText(row), sourceFile: meta.sourceFile || '', sourceLocation: meta.sourceLocation || '', warnings: [], confidence: 'low' };
  for (const [col, field] of fields) {
    const value = row[col]; if (value === undefined || clean(value) === '') continue;
    if (field === 'date') { record.date = parseDate(value) || clean(value); if (record.date && !parseDate(value)) record.warnings.push('วันที่ส่งไม่ตรงรูปแบบที่ระบบอ่านได้ โปรดตรวจสอบ'); }
    else if (field === 'cost') { const rawCost = clean(value).replace(/บาท|THB|฿/gi, '').replace(/,/g, '').trim(); const match = rawCost.match(/-?\d+(?:\.\d{1,2})?/); record.cost = match ? match[0] : ''; if (rawCost && !match) record.warnings.push('อ่านค่าส่งไม่เป็นตัวเลข โปรดตรวจสอบ'); }
    else record[field] = clean(value);
  }
  if (!record.company && companyContext) record.company = companyContext;
  if (!record.tracking) {
    const matches = findTrackings(record.rawText);
    if (matches.length === 1) record.tracking = matches[0];
    else if (matches.length > 1) record.warnings.push('พบเลขติดตามมากกว่าหนึ่งเลขในแถวเดียว โปรดตรวจสอบการจับคู่');
  }
  if (!record.tracking && record.rawText) record.warnings.push('ไม่พบเลข EMS ในแถวนี้ ข้อมูลยังถูกเก็บไว้ให้ตรวจสอบ');
  const count = FIELDS.filter((f) => clean(record[f])).length;
  record.confidence = count >= 3 && record.tracking ? 'high' : count >= 2 ? 'medium' : 'low';
  return record;
}

export function parseMatrix(matrix, meta = {}) {
  const rows = Array.isArray(matrix) ? matrix : [];
  const header = detectHeader(rows);
  const hasHeader = header.score >= 1;
  const headerIndex = hasHeader ? header.index : -1;
  const inferred = inferColumns(rows, headerIndex);
  const fields = new Map(inferred);
  if (hasHeader) for (const [col, field] of header.map) fields.set(col, field);
  const used = new Set();
  for (const [col, field] of [...fields]) {
    if (hasHeader && header.map.has(col)) continue;
    if (used.has(field) || (hasHeader && [...header.map.values()].includes(field))) fields.delete(col);
    else used.add(field);
  }
  const parsed = []; const unclassified = []; let companyContext = '';
  for (let i = hasHeader ? header.index + 1 : 0; i < rows.length; i++) {
    const row = Array.isArray(rows[i]) ? rows[i] : [rows[i]];
    const rawText = rowText(row); if (!rawText) continue;
    const draft = draftFromRow(row, fields, { ...meta, sourceLocation: `${meta.sourceLocation || 'ข้อมูล'} แถว ${i + 1}` }, companyContext);
    if (!hasHeader) draft.warnings.push('ไม่พบหัวตาราง ระบบอนุมานชื่อคอลัมน์จากรูปแบบข้อมูล โปรดตรวจสอบ');
    if (draft.company) companyContext = draft.company;
    if (draft.cost !== '' && !/^\d+(?:\.\d{1,2})?$/.test(String(draft.cost))) { draft.warnings.push('อ่านค่าค่าส่งไม่เป็นตัวเลข โปรดแก้ไขก่อนบันทึก'); draft.cost = ''; }
    if (draft.tracking || draft.company || draft.date || draft.recipient) parsed.push(draft);
    else unclassified.push({ rawText, sourceLocation: draft.sourceLocation, reason: 'ยังจำแนกคอลัมน์ไม่ได้' });
  }
  return { rows: parsed, unclassified, headerRow: headerIndex, totalNonEmptyRows: parsed.length + unclassified.length, inferredColumns: [...fields] };
}

export function parseText(text, meta = {}) {
  const lines = String(text || '').split(/\r?\n/).map(clean).filter(Boolean);
  const all = lines.join('\n');
  const trackingLines = [];
  for (let i = 0; i < lines.length; i++) {
    const ids = findTrackings(lines[i]);
    for (const id of ids) trackingLines.push({ id, index: i, line: lines[i] });
  }
  const labeled = (patterns, scope = lines) => {
    for (const line of scope) {
      for (const pattern of patterns) {
        const match = line.match(pattern);
        if (match?.[1]?.trim()) return match[1].trim();
      }
    }
    return '';
  };
  const labelPatterns = {
    date: [/(?:วันที่ส่ง|วันที่จัดส่ง|วันที่รับฝาก|วันเดือนปี|วันที่|date)\s*[:：=\-]?\s*(\d{1,4}[./-]\d{1,2}[./-]\d{1,4})/i],
    company: [/(?:ชื่อบริษัท\s*\/\s*ลูกค้า|บริษัท\s*\/\s*ลูกค้า|ชื่อบริษัท|บริษัท|ชื่อลูกค้า|ลูกค้า|ผู้ส่ง|sender|company|customer)\s*[:：=\-]?\s*(.+)$/i],
    recipient: [/(?:ชื่อผู้รับ|ผู้รับพัสดุ|ผู้รับ|recipient|consignee)\s*[:：=\-]?\s*(.+)$/i],
    recipientPhone: [/(?:เบอร์โทรผู้รับ|โทรศัพท์ผู้รับ|เบอร์ผู้รับ|โทรผู้รับ|recipientphone)\s*[:：=\-]?\s*([+()\d\-\s]{8,})/i],
    senderPhone: [/(?:เบอร์โทรผู้ส่ง|โทรศัพท์ผู้ส่ง|เบอร์ผู้ส่ง|โทรผู้ส่ง|senderphone)\s*[:：=\-]?\s*([+()\d\-\s]{8,})/i],
    recipientAddress: [/(?:ที่อยู่ผู้รับ|ที่อยู่ปลายทาง|ที่อยู่จัดส่ง)\s*[:：=\-]?\s*(.+)$/i],
    senderAddress: [/(?:ที่อยู่ผู้ส่ง|ที่อยู่บริษัท|ที่อยู่ต้นทาง)\s*[:：=\-]?\s*(.+)$/i],
    cost: [/(?:ค่าส่ง|ค่าจัดส่ง|ค่าบริการ|ค่าขนส่ง|ราคา|จำนวนเงิน|ยอดเงิน|amount|fee|price)\s*[:：=\-]?\s*(?:฿\s*)?(\d[\d,]*(?:\.\d{1,2})?)/i],
    service: [/(?:ประเภทบริการ|บริการ|service)\s*[:：=\-]?\s*(.+)$/i],
    status: [/(?:สถานะ|status)\s*[:：=\-]?\s*(.+)$/i],
    reference: [/(?:เลขอ้างอิง|เลขที่รายการ|เลขที่ใบส่ง|reference)\s*[:：=\-]?\s*(.+)$/i]
  };
  const globalDate = labeled(labelPatterns.date) || lines.map(parseDate).find(Boolean) || '';
  const globalCompany = labeled(labelPatterns.company) || lines.find(companyLike) || '';
  const withoutLabel = (value) => value.replace(/^(?:ชื่อบริษัท|บริษัท|ลูกค้า|ผู้ส่ง|sender|company|customer)\s*[:：=\-]?\s*/i, '').trim();
  if (!trackingLines.length) {
    return all ? [{ date: globalDate, company: withoutLabel(globalCompany), tracking: '', recipient: labeled(labelPatterns.recipient), recipientPhone: labeled(labelPatterns.recipientPhone), recipientAddress: labeled(labelPatterns.recipientAddress), senderPhone: labeled(labelPatterns.senderPhone), senderAddress: labeled(labelPatterns.senderAddress), cost: labeled(labelPatterns.cost).replace(/,/g,''), service: labeled(labelPatterns.service), status: labeled(labelPatterns.status), reference: labeled(labelPatterns.reference), note: all.slice(0, 1200), rawText: all, sourceFile: meta.sourceFile || '', sourceLocation: meta.sourceLocation || 'ข้อความ', warnings: ['อ่านพบข้อความ แต่ยังตรวจจับเลข EMS ไม่ได้ โปรดตรวจสอบ'], confidence: 'low' }] : [];
  }
  return trackingLines.map((item) => {
    const context = lines.slice(Math.max(0, item.index - 5), Math.min(lines.length, item.index + 6));
    const date = labeled(labelPatterns.date, context) || context.map(parseDate).find(Boolean) || globalDate;
    const companyValue = labeled(labelPatterns.company, context) || context.find(companyLike) || globalCompany;
    const amount = labeled(labelPatterns.cost, context) || '';
    const recipient = labeled(labelPatterns.recipient, context);
    const record = {
      date: parseDate(date) || date, company: withoutLabel(companyValue), tracking: item.id,
      recipient, recipientPhone: labeled(labelPatterns.recipientPhone, context), recipientAddress: labeled(labelPatterns.recipientAddress, context), senderPhone: labeled(labelPatterns.senderPhone, context), senderAddress: labeled(labelPatterns.senderAddress, context),
      cost: amount.replace(/,/g,''), service: labeled(labelPatterns.service, context), status: labeled(labelPatterns.status, context),
      reference: labeled(labelPatterns.reference, context), note: context.filter(v => v !== item.line && v !== companyValue).join(' | ').slice(0, 500),
      rawText: context.join('\n'), sourceFile: meta.sourceFile || '',
      sourceLocation: `${meta.sourceLocation || 'ข้อความ'} บรรทัด ${item.index + 1}`, warnings: [], confidence: companyValue && date ? 'medium' : 'low'
    };
    if (!record.company) record.warnings.push('ยังระบุบริษัทไม่ได้ โปรดตรวจสอบ');
    if (!record.date) record.warnings.push('ยังระบุวันที่ส่งไม่ได้ โปรดตรวจสอบ');
    return record;
  });
}

export function groupByCompany(records) {
  const groups = new Map();
  for (const record of records) {
    const key = normalizeCompanyKey(record.company);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, { key, name: record.company || 'ไม่ระบุบริษัท', records: [], totalCost: 0, count: 0, trackings: [] });
    const g = groups.get(key);
    if (record.company && (!g.name || g.name === 'ไม่ระบุบริษัท')) g.name = record.company;
    g.records.push(record); g.count += 1;
    if (Number.isFinite(Number(record.cost))) g.totalCost += Number(record.cost);
    if (record.tracking) g.trackings.push(record.tracking);
  }
  return [...groups.values()].map((g) => ({ ...g, records: g.records.sort((a,b) => String(b.date).localeCompare(String(a.date))), firstDate: g.records.map(r => r.date).filter(Boolean).sort()[0] || '', lastDate: g.records.map(r => r.date).filter(Boolean).sort().at(-1) || '' })).sort((a,b) => b.count-a.count || a.name.localeCompare(b.name, 'th'));
}

export function summarize(records, now = new Date()) {
  const month = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const today = `${month}-${String(now.getDate()).padStart(2,'0')}`;
  const year = String(now.getFullYear());
  const weekStartDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const weekStart = `${weekStartDate.getFullYear()}-${String(weekStartDate.getMonth()+1).padStart(2,'0')}-${String(weekStartDate.getDate()).padStart(2,'0')}`;
  const companies = groupByCompany(records);
  return {
    total: records.length, companyCount: companies.length, todayCount: records.filter(r => r.date === today).length,
    weekCount: records.filter(r => r.date && r.date >= weekStart && r.date <= today).length,
    yearCount: records.filter(r => String(r.date || '').startsWith(year)).length,
    monthCount: records.filter(r => String(r.date || '').startsWith(month)).length,
    monthCost: records.filter(r => String(r.date || '').startsWith(month)).reduce((s,r) => s + (Number(r.cost) || 0), 0),
    totalCost: records.reduce((s,r) => s + (Number(r.cost) || 0), 0),
    missingTracking: records.filter(r => !r.tracking).length,
    warnings: records.filter(r => (r.warnings || []).length).length,
    companies
  };
}
