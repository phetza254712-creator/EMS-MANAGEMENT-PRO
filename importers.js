import * as XLSX from 'xlsx';
import mammoth from 'mammoth/mammoth.browser';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { parseMatrix, parseText } from './core.js';
GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
const IMAGE_EXT = new Set(['png','jpg','jpeg','webp','bmp','tif','tiff']);
const ext = (name) => String(name || '').split('.').pop().toLowerCase();

async function readSpreadsheet(file) {
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true, raw: true, dense: false });
  const output = { rows: [], unclassified: [], sheets: [], errors: [] };
  for (const name of workbook.SheetNames) {
    const matrix = XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: '', raw: true, blankrows: false });
    if (!matrix.length) continue;
    const result = parseMatrix(matrix, { sourceFile: file.name, sourceLocation: `ชีต ${name}` });
    output.rows.push(...result.rows); output.unclassified.push(...result.unclassified);
    output.sheets.push({ name, rows: result.totalNonEmptyRows, classified: result.rows.length });
  }
  return output;
}
function pdfLines(items) {
  const groups = new Map();
  for (const item of items) {
    const text = String(item.str || '').trim(); if (!text) continue;
    const y = Math.round(item.transform?.[5] || 0); if (!groups.has(y)) groups.set(y, []);
    groups.get(y).push({ x: item.transform?.[4] || 0, text });
  }
  return [...groups.entries()].sort((a,b) => b[0]-a[0]).map(([, parts]) => parts.sort((a,b) => a.x-b.x).map(p=>p.text).join(' '));
}
async function readPdf(file) {
  const pdf = await getDocument({ data: new Uint8Array(await file.arrayBuffer()), useSystemFonts: true }).promise;
  const allPages = []; const scanPages = [];
  for (let n=1; n<=pdf.numPages; n++) {
    const page = await pdf.getPage(n); const content = await page.getTextContent(); const lines = pdfLines(content.items);
    allPages.push({ n, page, lines }); if (lines.join(' ').length < 20) scanPages.push({ n, page });
  }
  let ocrText = '';
  if (scanPages.length) {
    const { createWorker } = await import('tesseract.js'); const worker = await createWorker('tha+eng');
    try {
      for (const item of scanPages) {
        const viewport = item.page.getViewport({ scale: 1.7 }); const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        await item.page.render({ canvasContext: ctx, viewport }).promise;
        const result = await worker.recognize(canvas); ocrText += `\nหน้า ${item.n}\n${result.data.text || ''}`;
        canvas.width = 0; canvas.height = 0;
      }
    } finally { await worker.terminate(); }
  }
  const text = allPages.map(p => `หน้า ${p.n}\n${p.lines.join('\n')}`).join('\n\n') + ocrText;
  return { rows: parseText(text, { sourceFile: file.name, sourceLocation: 'PDF' }), unclassified: [], sheets: allPages.map(p => ({ name: `หน้า ${p.n}`, rows: p.lines.length })), ocrPages: scanPages.map(p => p.n), errors: [] };
}
async function readImage(file) {
  const { createWorker } = await import('tesseract.js'); const worker = await createWorker('tha+eng');
  try {
    const result = await worker.recognize(file);
    return { rows: parseText(result.data.text || '', { sourceFile: file.name, sourceLocation: 'OCR ภาพ' }), unclassified: [], sheets: [{ name: 'OCR', rows: (result.data.text || '').split(/\r?\n/).filter(Boolean).length }], ocrConfidence: result.data.confidence, errors: [] };
  } finally { await worker.terminate(); }
}
export async function importFile(file) {
  if (!file) throw new Error('ไม่ได้เลือกไฟล์');
  const kind = ext(file.name);
  if (['xlsx','xls','xlsm','ods','csv'].includes(kind)) return readSpreadsheet(file);
  if (kind === 'docx') {
    const raw = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    const tableData = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
    const doc = new DOMParser().parseFromString(tableData.value, 'text/html');
    const matrix = [...doc.querySelectorAll('table tr')].map(tr => [...tr.querySelectorAll('th,td')].map(td => td.textContent.trim()));
    if (matrix.length) {
      const parsed = parseMatrix(matrix, { sourceFile: file.name, sourceLocation: 'ตาราง Word' });
      if (parsed.rows.length || parsed.unclassified.length) return { ...parsed, sheets: [], errors: raw.messages.map(m=>m.message) };
    }
    return { rows: parseText(raw.value, { sourceFile: file.name, sourceLocation: 'ข้อความ Word' }), unclassified: [], sheets: [], errors: raw.messages.map(m=>m.message) };
  }
  if (kind === 'pdf') return readPdf(file);
  if (IMAGE_EXT.has(kind)) return readImage(file);
  if (['txt','tsv'].includes(kind)) {
    const text = await file.text();
    if (text.includes('\t')) {
      const matrix = text.split(/\r?\n/).filter(Boolean).map(line=>line.split('\t'));
      return { ...parseMatrix(matrix, { sourceFile: file.name, sourceLocation: 'ข้อความตาราง' }), sheets: [], errors: [] };
    }
    return { rows: parseText(text, { sourceFile: file.name }), unclassified: [], sheets: [], errors: [] };
  }
  throw new Error('ไฟล์ชนิดนี้ยังไม่รองรับ รองรับ Excel, CSV, Word DOCX, PDF, TXT และภาพ');
}
export function toWorkbook(records, fileName = 'EMS-Management-Pro.xlsx') {
  const data = records.map(r => ({
    'วันที่ส่ง': r.date || '', 'บริษัท/ลูกค้า': r.company || '', 'เลข EMS': r.tracking || '', 'ชื่อผู้รับ': r.recipient || '', 'เบอร์โทรผู้รับ': r.recipientPhone || '', 'เบอร์โทรผู้ส่ง': r.senderPhone || '',
    'ที่อยู่ผู้รับ': r.recipientAddress || '', 'ที่อยู่ผู้ส่ง': r.senderAddress || '', 'ค่าส่ง (บาท)': r.cost ?? '',
    'ประเภทบริการ': r.service || '', 'สถานะ': r.status || '', 'เลขอ้างอิง': r.reference || '', 'หมายเหตุ': r.note || '',
    'แหล่งไฟล์': r.sourceFile || '', 'ตำแหน่งต้นฉบับ': r.sourceLocation || '', 'คำเตือน': (r.warnings || []).join(' | '), 'ข้อความต้นฉบับ': r.rawText || ''
  }));
  const sheet = XLSX.utils.json_to_sheet(data);
  sheet['!cols'] = [14,28,24,24,34,34,15,18,16,20,35,26,22,45,55].map(wch => ({ wch }));
  const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, 'ประวัติ EMS');
  return XLSX.write(book, { bookType: 'xlsx', type: 'array' });
}
