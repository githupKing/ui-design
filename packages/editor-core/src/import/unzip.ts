/** Minimal ZIP reader for design files and plugin packages: STORE/deflate, UTF-8 names, no ZIP64/encryption. */
export async function unzip(bytes: Uint8Array, label='Sketch', maxMB=100) {
  if (bytes.length < 22) throw new Error(label + ' 文件为空或已损坏');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error(label + ' 不是有效的 ZIP 文件');
  const count = view.getUint16(eocd + 10, true);
  if (!count || count > 512) throw new Error(label + ' 文件条目过多');
  let offset = view.getUint32(eocd + 16, true), total = 0;
  const entries = new Map<string, Uint8Array>(), decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (offset + 46 > eocd || view.getUint32(offset, true) !== 0x02014b50) throw new Error(label + ' ZIP 目录损坏');
    const flags = view.getUint16(offset + 8, true), method = view.getUint16(offset + 10, true);
    const compressed = view.getUint32(offset + 20, true), length = view.getUint32(offset + 24, true);
    const nameSize = view.getUint16(offset + 28, true), extra = view.getUint16(offset + 30, true), comment = view.getUint16(offset + 32, true);
    const local = view.getUint32(offset + 42, true);
    if (flags & 1 || compressed === 0xffffffff || length === 0xffffffff) throw new Error('不支持加密或 ZIP64 ' + label + ' 文件');
    if (offset + 46 + nameSize > eocd) throw new Error(label + ' ZIP 条目损坏');
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameSize));
    offset += 46 + nameSize + extra + comment;
    if (!name || name.startsWith('__MACOSX/')) continue;
    if (entries.has(name)) throw new Error(label + ' ZIP 文件名重复');
    if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) throw new Error(label + ' ZIP 数据损坏');
    const localName = view.getUint16(local + 26, true), localExtra = view.getUint16(local + 28, true), start = local + 30 + localName + localExtra;
    if (start + compressed > bytes.length) throw new Error(label + ' ZIP 数据越界');
    total += length;
    if (total > maxMB * 1024 * 1024) throw new Error(label + ' 解压后超过 ' + maxMB + ' MB');
    const body = bytes.subarray(start, start + compressed);
    if (method === 0 && compressed !== length) throw new Error(label + ' ZIP 长度不符');
    if (method === 0) entries.set(name, body);
    else if (method === 8) entries.set(name, await inflate(body, length, label));
    else throw new Error(label + ' 使用了不支持的压缩方式');
  }
  return entries;
}

async function inflate(data: Uint8Array, length:number, label:string) {
  if (typeof DecompressionStream === 'undefined') throw new Error('当前浏览器不支持 ' + label + ' 解压，请使用最新版 Chrome');
  try {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const reader = stream.getReader(), result = new Uint8Array(length);
    let offset = 0;
    while (true) {
      const {value,done} = await reader.read();
      if (done) break;
      if (offset + value.length > length) { await reader.cancel(); throw new Error(); }
      result.set(value,offset);
      offset += value.length;
    }
    if (offset !== length) throw new Error();
    return result;
  } catch {
    throw new Error(label + ' 压缩数据无法解压');
  }
}
