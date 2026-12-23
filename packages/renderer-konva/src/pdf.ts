const encoder = new TextEncoder();
const ascii = (value: string) => encoder.encode(value);

/** Legacy JPEG-only PDF writer for raster callers. Design exports use vectorPDF. */
export function buildRasterPDF(jpeg: Uint8Array, pixelWidth: number, pixelHeight: number, pageWidth: number, pageHeight: number) {
  if (!jpeg.length || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('PDF 需要有效的 JPEG 图像');
  if (![pixelWidth, pixelHeight, pageWidth, pageHeight].every(Number.isFinite) || pixelWidth < 1 || pixelHeight < 1 || pageWidth <= 0 || pageHeight <= 0) throw new Error('PDF 页面尺寸无效');
  const parts: Uint8Array[] = [], offsets: number[] = [];
  let length = 0;
  const push = (value: Uint8Array) => { parts.push(value); length += value.length; };
  const object = (body: Uint8Array) => { offsets.push(length); push(body); };
  const dimension = (value: number) => Number(value.toFixed(2));
  push(ascii('%PDF-1.4\n%'));
  push(new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3]));
  push(ascii('\n'));
  object(ascii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'));
  object(ascii('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n'));
  object(ascii(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${dimension(pageWidth)} ${dimension(pageHeight)}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`));
  object(ascii(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${Math.round(pixelWidth)} /Height ${Math.round(pixelHeight)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`));
  push(jpeg);
  push(ascii('\nendstream\nendobj\n'));
  const content = ascii(`q\n${dimension(pageWidth)} 0 0 ${dimension(pageHeight)} 0 0 cm\n/Im0 Do\nQ\n`);
  object(ascii(`5 0 obj\n<< /Length ${content.length} >>\nstream\n`));
  push(content);
  push(ascii('endstream\nendobj\n'));
  const xref = length;
  let table = 'xref\n0 6\n0000000000 65535 f \n';
  for (const offset of offsets) table += String(offset).padStart(10, '0') + ' 00000 n \n';
  push(ascii(`${table}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const output = new Uint8Array(length);
  let at = 0;
  for (const part of parts) { output.set(part, at); at += part.length; }
  return output;
}

export function pdfFromDataURL(dataURL: string, pageWidth: number, pageHeight: number) {
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataURL);
  if (!match) throw new Error('PDF 导出需要 JPEG 图像，浏览器未返回有效数据');
  const binary = atob(match[1]);
  const jpeg = Uint8Array.from(binary, character => character.charCodeAt(0));
  const size = jpegSize(jpeg);
  return buildRasterPDF(jpeg, size.width, size.height, pageWidth, pageHeight);
}

/** Read the JPEG SOF dimensions so the PDF image dictionary matches the bytes. */
export function jpegSize(bytes: Uint8Array) {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) { offset++; continue; }
    const marker = bytes[offset + 1];
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
    const size = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (size < 2) break;
    if (marker >= 0xc0 && marker <= 0xc3 || marker >= 0xc5 && marker <= 0xc7 || marker >= 0xc9 && marker <= 0xcb || marker >= 0xcd && marker <= 0xcf) {
      return { height: (bytes[offset + 5] << 8) | bytes[offset + 6], width: (bytes[offset + 7] << 8) | bytes[offset + 8] };
    }
    offset += 2 + size;
  }
  throw new Error('无法读取 JPEG 尺寸');
}
