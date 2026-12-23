const crcTable=Uint32Array.from({length:256},(_,i)=>{let n=i;for(let bit=0;bit<8;bit++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
export interface ExportFile {name:string;body:Uint8Array}
/** One download for all export presets. STORE preserves the original PNG/SVG bytes. */
export function exportArchive(files:ExportFile[]):Blob{
  if(!files.length||files.length>256)throw new Error('一次最多打包 256 个文件');
  const local:BlobPart[]=[],central:BlobPart[]=[],names=new Set<string>(),encoder=new TextEncoder();let offset=0,centralSize=0,total=0;
  for(const {name,body} of files){
    const filename=encoder.encode(name),key=name.toLowerCase();
    const segments=name.split('/');
    if(!name||name.startsWith('/')||name.includes('\\')||/[\u0000-\u001f]/.test(name)||segments.some(part=>!part||part==='.'||part==='..')||filename.length>65535)throw new Error('导出文件名无效');
    if(names.has(key))throw new Error('导出文件名重复，请调整后缀');names.add(key);
    total+=body.length;if(body.length>50*1024*1024||total>100*1024*1024)throw new Error('单文件上限 50 MB，打包总大小上限 100 MB');
    let crc=0xffffffff;for(const byte of body)crc=crcTable[(crc^byte)&255]^(crc>>>8);crc=(crc^0xffffffff)>>>0;
    const a=new Uint8Array(30),b=new Uint8Array(46),av=new DataView(a.buffer),bv=new DataView(b.buffer);
    av.setUint32(0,0x04034b50,true);av.setUint16(4,20,true);av.setUint16(6,0x800,true);av.setUint16(12,33,true);av.setUint32(14,crc,true);av.setUint32(18,body.length,true);av.setUint32(22,body.length,true);av.setUint16(26,filename.length,true);
    bv.setUint32(0,0x02014b50,true);bv.setUint16(4,20,true);bv.setUint16(6,20,true);bv.setUint16(8,0x800,true);bv.setUint16(14,33,true);bv.setUint32(16,crc,true);bv.setUint32(20,body.length,true);bv.setUint32(24,body.length,true);bv.setUint16(28,filename.length,true);bv.setUint32(42,offset,true);
    local.push(a,filename,body);central.push(b,filename);offset+=a.length+filename.length+body.length;centralSize+=b.length+filename.length;
  }
  const end=new Uint8Array(22),view=new DataView(end.buffer);view.setUint32(0,0x06054b50,true);view.setUint16(8,files.length,true);view.setUint16(10,files.length,true);view.setUint32(12,centralSize,true);view.setUint32(16,offset,true);
  return new Blob([...local,...central,end],{type:'application/zip'});
}
