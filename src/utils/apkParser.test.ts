import test from 'node:test';
import assert from 'node:assert/strict';
import { parseApkFileBuffer, parseBinaryAndroidManifest } from './apkParser';

function buildMinimalBinaryAxml(packageName: string, activityName: string): Uint8Array {
  const strings = [
    'manifest',
    'package',
    packageName,
    'versionName',
    '1.4.2',
    'activity',
    'name',
    activityName,
    'intent-filter',
    'action',
    'android.intent.action.MAIN',
    'category',
    'android.intent.category.LAUNCHER',
  ];

  const encoder = new TextEncoder();
  const encodedStrings: Uint8Array[] = strings.map((s) => {
    const utf8 = encoder.encode(s);
    const buf = new Uint8Array(2 + utf8.length + 1);
    buf[0] = s.length;
    buf[1] = utf8.length;
    buf.set(utf8, 2);
    buf[buf.length - 1] = 0;
    return buf;
  });

  const offsetsSize = strings.length * 4;
  const stringsDataLen = encodedStrings.reduce((a, b) => a + b.length, 0);
  const stringsStartInPool = 28 + offsetsSize;
  const rawPoolSize = stringsStartInPool + stringsDataLen;
  const paddedPoolSize = Math.ceil(rawPoolSize / 4) * 4;

  const pool = new Uint8Array(paddedPoolSize);
  const pv = new DataView(pool.buffer);
  pv.setUint16(0, 0x0001, true); // RES_STRING_POOL_TYPE
  pv.setUint16(2, 28, true);
  pv.setUint32(4, paddedPoolSize, true);
  pv.setUint32(8, strings.length, true);
  pv.setUint32(12, 0, true);
  pv.setUint32(16, 0x100, true); // UTF-8
  pv.setUint32(20, stringsStartInPool, true);
  pv.setUint32(24, 0, true);

  let strCursor = 0;
  for (let i = 0; i < encodedStrings.length; i++) {
    pv.setUint32(28 + i * 4, strCursor, true);
    pool.set(encodedStrings[i], stringsStartInPool + strCursor);
    strCursor += encodedStrings[i].length;
  }

  function makeStartElement(
    tagIdx: number,
    attrs: { nameIdx: number; valIdx: number }[]
  ): Uint8Array {
    const size = 36 + attrs.length * 20;
    const buf = new Uint8Array(size);
    const v = new DataView(buf.buffer);
    v.setUint16(0, 0x0102, true); // RES_XML_START_ELEMENT_TYPE
    v.setUint16(2, 16, true);
    v.setUint32(4, size, true);
    v.setInt32(8, 1, true);
    v.setInt32(12, -1, true);
    v.setInt32(16, -1, true);
    v.setInt32(20, tagIdx, true);
    v.setUint16(24, 20, true);
    v.setUint16(26, 20, true);
    v.setUint16(28, attrs.length, true);
    for (let i = 0; i < attrs.length; i++) {
      const base = 36 + i * 20;
      v.setInt32(base + 0, -1, true);
      v.setInt32(base + 4, attrs[i].nameIdx, true);
      v.setInt32(base + 8, attrs[i].valIdx, true);
      v.setUint16(base + 12, 8, true);
      buf[base + 15] = 0x03; // TYPE_STRING
      v.setInt32(base + 16, attrs[i].valIdx, true);
    }
    return buf;
  }

  const elements = [
    makeStartElement(0, [
      { nameIdx: 1, valIdx: 2 },
      { nameIdx: 3, valIdx: 4 },
    ]),
    makeStartElement(5, [{ nameIdx: 6, valIdx: 7 }]),
    makeStartElement(9, [{ nameIdx: 6, valIdx: 10 }]),
    makeStartElement(11, [{ nameIdx: 6, valIdx: 12 }]),
  ];

  const totalBody = pool.length + elements.reduce((a, b) => a + b.length, 0);
  const out = new Uint8Array(8 + totalBody);
  const ov = new DataView(out.buffer);
  ov.setUint16(0, 0x0003, true); // RES_XML_TYPE
  ov.setUint16(2, 8, true);
  ov.setUint32(4, out.length, true);

  let off = 8;
  out.set(pool, off);
  off += pool.length;
  for (const el of elements) {
    out.set(el, off);
    off += el.length;
  }
  return out;
}

function buildMinimalZipWithBytes(files: { path: string; data: Uint8Array }[]): ArrayBuffer {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.path);
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(18, file.data.length, true);
    lv.setUint32(22, file.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    localParts.push(local, file.data);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(20, file.data.length, true);
    cv.setUint32(24, file.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length + file.data.length;
  }

  const centralSize = centralParts.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + 22);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out.buffer;
}

test('parseBinaryAndroidManifest extracts packageName, versionName, and launcher activity', () => {
  const axml = buildMinimalBinaryAxml('com.audit.videoapp', '.VideoAuditActivity');
  const parsed = parseBinaryAndroidManifest(axml);
  assert.equal(parsed.packageName, 'com.audit.videoapp');
  assert.equal(parsed.versionName, '1.4.2');
  assert.equal(parsed.mainActivity, '.VideoAuditActivity');
});

test('parseApkFileBuffer extracts manifest metadata and layout sample from APK archive', async () => {
  const axml = buildMinimalBinaryAxml('com.audit.daily', '.LauncherActivity');
  const apkBuffer = buildMinimalZipWithBytes([
    { path: 'AndroidManifest.xml', data: axml },
    { path: 'res/layout/activity_video_audit.xml', data: new Uint8Array([1, 2, 3]) },
  ]);

  const result = await parseApkFileBuffer(apkBuffer);
  assert.equal(result.packageName, 'com.audit.daily');
  assert.equal(result.mainActivity, '.LauncherActivity');
  assert.deepEqual(result.uiStringsSample, ['activity_video_audit']);
});
