const crcTable=Uint32Array.from({length:256},(_,index)=>{
  let value=index;for(let bit=0;bit<8;bit++)value=value&1?0xedb88320^(value>>>1):value>>>1;return value>>>0;
});

/** A single UTF-8 SVG entry in a standard ZIP (STORE), without external assets or ZIP64. */
export function svgArchive(code:string,name:string):Blob{
  const encoder=new TextEncoder(),filename=encoder.encode(name),limit=50*1024*1024;
  if(!name.endsWith('.svg')||/[\\/\u0000-\u001f]/.test(name)||filename.length>255)throw new Error('SVG 文件名无效');
  if(code.length>limit)throw new Error('SVG 超过 50 MB');
  const body=encoder.encode(code);if(body.length>limit)throw new Error('SVG 超过 50 MB');
  let checksum=0xffffffff;for(const byte of body)checksum=crcTable[(checksum^byte)&255]^(checksum>>>8);checksum=(checksum^0xffffffff)>>>0;
  const local=new Uint8Array(30),central=new Uint8Array(46),end=new Uint8Array(22);
  const a=new DataView(local.buffer),b=new DataView(central.buffer),c=new DataView(end.buffer);
  a.setUint32(0,0x04034b50,true);a.setUint16(4,20,true);a.setUint16(6,0x0800,true);a.setUint16(12,33,true);
  a.setUint32(14,checksum,true);a.setUint32(18,body.length,true);a.setUint32(22,body.length,true);a.setUint16(26,filename.length,true);
  b.setUint32(0,0x02014b50,true);b.setUint16(4,20,true);b.setUint16(6,20,true);b.setUint16(8,0x0800,true);b.setUint16(14,33,true);
  b.setUint32(16,checksum,true);b.setUint32(20,body.length,true);b.setUint32(24,body.length,true);b.setUint16(28,filename.length,true);
  c.setUint32(0,0x06054b50,true);c.setUint16(8,1,true);c.setUint16(10,1,true);c.setUint32(12,central.length+filename.length,true);c.setUint32(16,local.length+filename.length+body.length,true);
  return new Blob([local,filename,body,central,filename,end],{type:'application/zip'});
}
