import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDate, parseMatrix, normalizeTracking, normalizeCompanyKey, groupByCompany, makeRecord, summarize } from '../src/core.js';

test('converts Buddhist calendar dates to ISO dates', () => {
  assert.equal(parseDate('1/2/2569'), '2026-02-01');
  assert.equal(parseDate('2026-02-02'), '2026-02-02');
  assert.equal(parseDate('31/02/2569'), '');
});

test('normalizes tracking numbers but preserves long tracking values', () => {
  assert.equal(normalizeTracking('EE 555 555 5'), 'EE5555555');
  assert.equal(normalizeTracking(' th 123-456-789 '), 'TH123456789');
});

test('reads Thai EMS spreadsheet headers and every shipment row', () => {
  const matrix = [
    ['วัน เดือน ปี', 'ชื่อบริษัท/ลูกค้า', 'เลขEMS', 'ค่าส่ง'],
    ['1/2/2569', 'logisticdigital', 'EE 555 555 5', '45'],
    ['2/2/2569', 'oilion', 'EE 666 666 6', '50']
  ];
  const result = parseMatrix(matrix, { sourceFile: 'sample.xlsx' });
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].date, '2026-02-01');
  assert.equal(result.rows[0].company, 'logisticdigital');
  assert.equal(result.rows[0].tracking, 'EE 555 555 5');
  assert.equal(result.rows[0].cost, '45');
  assert.equal(result.rows[1].company, 'oilion');
});

test('groups spelling variations conservatively and retains separate shipments', () => {
  const records = [
    makeRecord({ id: '1', company: 'บริษัท B.R.A. Trading จำกัด', tracking: 'EE 111 111 1', cost: '20' }),
    makeRecord({ id: '2', company: 'BRA Trading', tracking: 'EE 222 222 2', cost: '25' })
  ];
  assert.equal(normalizeCompanyKey('บริษัท B.R.A. Trading จำกัด'), normalizeCompanyKey('BRA Trading'));
  const groups = groupByCompany(records);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].count, 2);
  assert.equal(groups[0].trackings.length, 2);
  assert.equal(groups[0].totalCost, 45);
});

test('dashboard summary totals shipments, companies and postage', () => {
  const records = [makeRecord({ id: '1', company: 'Alpha', date: '2026-12-01', cost: 10 }), makeRecord({ id: '2', company: 'Alpha', date: '2026-12-01', cost: 15 })];
  const summary = summarize(records, new Date('2026-12-01T12:00:00Z'));
  assert.equal(summary.total, 2);
  assert.equal(summary.companyCount, 1);
  assert.equal(summary.monthCount, 2);
  assert.equal(summary.totalCost, 25);
});

test('parses labeled unstructured EMS text with company, date and price', async () => {
  const { parseText } = await import('../src/core.js');
  const rows = parseText('วันที่ส่ง: 1/2/2569\nบริษัท: B.R.A. Trading จำกัด\nเลข EMS: EE 555 555 5\nค่าส่ง: 45 บาท');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].date, '2026-02-01');
  assert.equal(rows[0].company, 'B.R.A. Trading จำกัด');
  assert.equal(rows[0].tracking, 'EE5555555');
  assert.equal(rows[0].cost, '45');
});

test('does not count blank company names as separate companies', () => {
  const records = [makeRecord({ id: '1', tracking: 'EE 111 111 1' }), makeRecord({ id: '2', company: 'Known Ltd.', tracking: 'EE 222 222 2' })];
  const groups = groupByCompany(records);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].name, 'Known Ltd.');
  assert.equal(summarize(records).companyCount, 1);
});

test('does not mistake a 10-digit recipient phone number for a second tracking code', () => {
  const matrix = [
    ['วันที่ส่ง','บริษัท','เลข EMS','ชื่อผู้รับ','เบอร์โทรผู้รับ','ค่าส่ง'],
    ['1/12/2569','Alpha Ltd.','EE 123 456 789 TH','Somchai','0812345678','45 บาท']
  ];
  const parsed = parseMatrix(matrix);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].tracking, 'EE 123 456 789 TH');
  assert.equal(parsed.rows[0].warnings.length, 0);
  assert.equal(parsed.rows[0].cost, '45');
});
