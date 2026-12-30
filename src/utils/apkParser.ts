export interface ParsedApkMetadata {
  packageName: string | null;
  mainActivity: string | null;
  activities: string[];
  versionName: string | null;
  permissions: string[];
  uiStringsSample: string[];
}

interface ZipCentralEntry {
  fileName: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

/**
 * Finds the End of Central Directory record and lists ZIP entries in an APK.
 */
function listZipEntries(bytes: Uint8Array): ZipCentralEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);

  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error("Fichier APK invalide (en-tête ZIP introuvable).");
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);
  const entries: ZipCentralEntry[] = [];
  let cursor = centralDirOffset;
  const decoder = new TextDecoder('utf-8');

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) {
      break;
    }
    const compressionMethod = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const fileNameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + fileNameLength);
    const fileName = decoder.decode(nameBytes);

    entries.push({
      fileName,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });

    cursor += 46 + fileNameLength + extraLength + commentLength;
  }

  return entries;
}

async function extractZipEntryBytes(
  apkBytes: Uint8Array,
  entry: ZipCentralEntry
): Promise<Uint8Array> {
  const view = new DataView(apkBytes.buffer, apkBytes.byteOffset, apkBytes.byteLength);
  const lh = entry.localHeaderOffset;
  if (view.getUint32(lh, true) !== 0x04034b50) {
    throw new Error(`En-tête local ZIP corrompu pour ${entry.fileName}`);
  }
  const fileNameLen = view.getUint16(lh + 26, true);
  const extraLen = view.getUint16(lh + 28, true);
  const dataStart = lh + 30 + fileNameLen + extraLen;
  const compressed = apkBytes.subarray(dataStart, dataStart + entry.compressedSize);

  if (entry.compressionMethod === 0) {
    return compressed;
  }
  if (entry.compressionMethod === 8) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('DecompressionStream deflate-raw indisponible dans cet environnement.');
    }
    const stream = new Blob([compressed.slice().buffer])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    const buffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  }
  throw new Error(`Méthode de compression ZIP non supportée (${entry.compressionMethod}).`);
}

function readUtf8PoolString(bytes: Uint8Array, offset: number): string {
  // Skip UTF-16 char length (1 or 2 bytes)
  let pos = offset;
  const charLenFirst = bytes[pos++];
  if (charLenFirst & 0x80) pos++;
  // Read UTF-8 byte length (1 or 2 bytes)
  let byteLen = bytes[pos++];
  if (byteLen & 0x80) {
    byteLen = ((byteLen & 0x7f) << 8) | bytes[pos++];
  }
  const slice = bytes.subarray(pos, pos + byteLen);
  return new TextDecoder('utf-8').decode(slice);
}

function readUtf16PoolString(bytes: Uint8Array, offset: number): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = offset;
  let charLen = view.getUint16(pos, true);
  pos += 2;
  if (charLen & 0x8000) {
    const low = view.getUint16(pos, true);
    pos += 2;
    charLen = ((charLen & 0x7fff) << 16) | low;
  }
  const slice = bytes.subarray(pos, pos + charLen * 2);
  return new TextDecoder('utf-16le').decode(slice);
}

function parseStringPool(bytes: Uint8Array, chunkStart: number): string[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const stringCount = view.getUint32(chunkStart + 8, true);
  const flags = view.getUint32(chunkStart + 16, true);
  const stringsStart = chunkStart + view.getUint32(chunkStart + 20, true);
  const isUtf8 = (flags & 0x100) !== 0;

  const result: string[] = [];
  for (let i = 0; i < stringCount; i++) {
    const strOffset = stringsStart + view.getUint32(chunkStart + 28 + i * 4, true);
    if (strOffset >= bytes.length) {
      result.push('');
      continue;
    }
    try {
      result.push(isUtf8 ? readUtf8PoolString(bytes, strOffset) : readUtf16PoolString(bytes, strOffset));
    } catch {
      result.push('');
    }
  }
  return result;
}

/**
 * Decodes Android binary AXML (AndroidManifest.xml) to extract packageName,
 * activities, launcher activity, permissions, and versionName.
 */
export function parseBinaryAndroidManifest(axml: Uint8Array): Omit<ParsedApkMetadata, 'uiStringsSample'> {
  const view = new DataView(axml.buffer, axml.byteOffset, axml.byteLength);
  if (axml.length < 16 || view.getUint16(0, true) !== 0x0003) {
    throw new Error('AndroidManifest.xml binaire invalide.');
  }

  let strings: string[] = [];
  let cursor = view.getUint16(2, true); // header size (usually 8)

  let packageName: string | null = null;
  let versionName: string | null = null;
  const activities: string[] = [];
  const permissions: string[] = [];
  let currentActivity: string | null = null;
  let mainActivity: string | null = null;
  let hasMainAction = false;
  let hasLauncherCat = false;

  const getStr = (idx: number): string | null =>
    idx >= 0 && idx < strings.length ? strings[idx] : null;

  while (cursor + 8 <= axml.length) {
    const chunkType = view.getUint16(cursor, true);
    const headerSize = view.getUint16(cursor + 2, true);
    const chunkSize = view.getUint32(cursor + 4, true);
    if (chunkSize < 8 || cursor + chunkSize > axml.length) {
      break;
    }

    if (chunkType === 0x0001) {
      // RES_STRING_POOL_TYPE
      strings = parseStringPool(axml, cursor);
    } else if (chunkType === 0x0102) {
      // RES_XML_START_ELEMENT_TYPE
      const nameIdx = view.getInt32(cursor + 20, true);
      const attrCount = view.getUint16(cursor + 28, true);
      const attrStart = cursor + 16 + view.getUint16(cursor + 24, true);
      const tagName = getStr(nameIdx);

      const attrs: Record<string, string> = {};
      for (let a = 0; a < attrCount; a++) {
        const attrOffset = attrStart + a * 20;
        if (attrOffset + 20 > cursor + chunkSize) break;
        const attrNameIdx = view.getInt32(attrOffset + 4, true);
        const rawValueIdx = view.getInt32(attrOffset + 8, true);
        const dataType = axml[attrOffset + 15];
        const dataVal = view.getInt32(attrOffset + 16, true);

        const attrName = getStr(attrNameIdx) ?? '';
        let attrVal: string | null = getStr(rawValueIdx);
        if (attrVal === null && dataType === 0x03) {
          attrVal = getStr(dataVal);
        }
        if (attrVal !== null) {
          attrs[attrName] = attrVal;
        }
      }

      if (tagName === 'manifest') {
        if (attrs.package) packageName = attrs.package;
        if (attrs.versionName) versionName = attrs.versionName;
      } else if (tagName === 'uses-permission' && attrs.name) {
        permissions.push(attrs.name);
      } else if ((tagName === 'activity' || tagName === 'activity-alias') && attrs.name) {
        currentActivity = attrs.name;
        hasMainAction = false;
        hasLauncherCat = false;
        activities.push(attrs.name);
      } else if (tagName === 'action' && attrs.name === 'android.intent.action.MAIN') {
        hasMainAction = true;
      } else if (tagName === 'category' && attrs.name === 'android.intent.category.LAUNCHER') {
        hasLauncherCat = true;
      }

      if (currentActivity && hasMainAction && hasLauncherCat && !mainActivity) {
        mainActivity = currentActivity;
      }
    } else if (chunkType === 0x0103) {
      // RES_XML_END_ELEMENT_TYPE
      const nameIdx = view.getInt32(cursor + 20, true);
      const tagName = getStr(nameIdx);
      if (tagName === 'activity' || tagName === 'activity-alias') {
        if (currentActivity && hasMainAction && hasLauncherCat && !mainActivity) {
          mainActivity = currentActivity;
        }
        currentActivity = null;
        hasMainAction = false;
        hasLauncherCat = false;
      }
    }

    cursor += Math.max(headerSize, chunkSize);
  }

  return {
    packageName,
    mainActivity: mainActivity ?? activities[0] ?? null,
    activities,
    versionName,
    permissions,
  };
}

export async function parseApkFileBuffer(buffer: ArrayBuffer): Promise<ParsedApkMetadata> {
  const bytes = new Uint8Array(buffer);
  const entries = listZipEntries(bytes);
  const manifestEntry = entries.find((e) => e.fileName === 'AndroidManifest.xml');

  if (!manifestEntry) {
    throw new Error('AndroidManifest.xml introuvable dans cette archive APK.');
  }

  const manifestBytes = await extractZipEntryBytes(bytes, manifestEntry);
  const manifest = parseBinaryAndroidManifest(manifestBytes);

  // Extract a small sample of readable layout names from res/layout*
  const layoutNames = entries
    .filter((e) => e.fileName.startsWith('res/layout') && e.fileName.endsWith('.xml'))
    .slice(0, 12)
    .map((e) => e.fileName.replace(/^res\/layout[^/]*\//, '').replace(/\.xml$/, ''));

  return {
    ...manifest,
    uiStringsSample: layoutNames,
  };
}
