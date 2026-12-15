// The .xlsx writer produces a valid zip with the expected parts and cell values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildXlsx } from '../js/xlsx.js';

function readZip(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  assert.equal(dv.getUint32(end, true), 0x06054b50, 'end of central directory');
  const count = dv.getUint16(end + 10, true);
  let p = dv.getUint32(end + 16, true);
  const files = {};
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    assert.equal(dv.getUint32(p, true), 0x02014b50);
    const size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const off = dv.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    const lnl = dv.getUint16(off + 26, true);
    files[name] = dec.decode(bytes.subarray(off + 30 + lnl, off + 30 + lnl + size));
    p += 46 + nameLen;
  }
  return files;
}

test('writes a workbook with sheets, numbers and escaped text', () => {
  const bytes = buildXlsx([{ name: 'Allowances', rows: [['Name', 'Amount'], ['A & B <x>', 250.5], ['C', 100]] }, { name: 'Notes/Info', rows: [['x']] }]);
  const files = readZip(bytes);
  for (const f of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']) assert.ok(files[f], f);
  assert.match(files['xl/worksheets/sheet1.xml'], /<c r="B2" s="2"><v>250.5<\/v><\/c>/);
  assert.match(files['xl/worksheets/sheet1.xml'], /A &amp; B &lt;x&gt;/);
  assert.match(files['xl/workbook.xml'], /name="Notes Info"/);
});
