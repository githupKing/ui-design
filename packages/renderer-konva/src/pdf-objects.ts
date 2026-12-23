const utf8=new TextEncoder();
export function number(n:number){
 if(!Number.isFinite(n))throw Error('PDF 坐标无效');
 return String(+n.toFixed(5));
}
export const numbers=(...args:number[])=>args.map(number).join(' ');
export const ref=(id:number)=>id+' 0 R';

/** Serialize the cross-reference table from byte offsets, including compressed binary streams. */
export class PDFObjects{
 private parts:Uint8Array[]=[];
 private offsets=[0];
 private length=0;
 private push(data:string|Uint8Array){
  const bytes=typeof data==='string'?utf8.encode(data):data;
  this.parts.push(bytes);this.length+=bytes.length;
  if(this.length>50*1024*1024)throw Error('PDF 超过 50 MB，请缩小导出范围或倍率');
 }
 constructor(){this.push('%PDF-1.7\n%界舟\n');}
 reserve(){this.offsets.push(0);return this.offsets.length-1;}
 add(body:string,id=this.reserve(),stream?:Uint8Array){
  this.offsets[id]=this.length;
  this.push(id+' 0 obj\n'+body+'\n');
  if(stream){this.push('stream\n');this.push(stream);this.push('\nendstream\n');}
  this.push('endobj\n');return ref(id);
 }
 stream(data:Uint8Array|string,extra=''){
  const bytes=typeof data==='string'?utf8.encode(data):data;
  return this.add('<< '+extra+' /Length '+bytes.length+' >>',undefined,bytes);
 }
 async compressed(data:Uint8Array,extra=''){
  if(typeof CompressionStream==='undefined')return this.stream(data,extra);
  const stream=new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'));
  return this.stream(new Uint8Array(await new Response(stream).arrayBuffer()),extra+' /Filter /FlateDecode');
 }
 finish(width:number,height:number,resources:string,commands:string){
  const contents=this.stream(commands),pages=this.reserve();
  const page=this.add('<< /Type /Page /Parent '+ref(pages)+' /MediaBox [0 0 '+numbers(width,height)+'] /Resources << '+resources+' >> /Contents '+contents+' >>');
  const tree=this.add('<< /Type /Pages /Count 1 /Kids ['+page+'] >>',pages);
  const root=this.add('<< /Type /Catalog /Pages '+tree+' >>'),xref=this.length;
  this.push('xref\n0 '+this.offsets.length+'\n0000000000 65535 f \n');
  for(const offset of this.offsets.slice(1)){
   if(!offset)throw Error('PDF 对象缺失');
   this.push(String(offset).padStart(10,'0')+' 00000 n \n');
  }
  this.push('trailer\n<< /Size '+this.offsets.length+' /Root '+root+' >>\nstartxref\n'+xref+'\n%%EOF\n');
  const out=new Uint8Array(this.length);
  let cursor=0;for(const part of this.parts){out.set(part,cursor);cursor+=part.length;}
  return out;
 }
}

/** Internal geometry is already expanded into absolute M/L/H/V/C/Z segments. */
export function pdfPath(data:string){
 const tokens=data.match(/[+-]?(?:\d*\.?\d+)(?:e[+-]?\d+)?|[A-Za-z]/gi)||[];
 const commands:string[]=[];
 let i=0,x=0,y=0;
 const next=()=>Number(tokens[i++]);
 while(i<tokens.length){
  const op=tokens[i++];
  switch(op){
   case 'Z':commands.push('h');continue;
   case 'C':commands.push(numbers(next(),next(),next(),next(),x=next(),y=next())+' c');continue;
   case 'H':x=next();break;
   case 'V':y=next();break;
   case 'M':case 'L':x=next();y=next();break;
   default:throw Error('PDF 路径中存在未展开的命令');
  }
  commands.push(numbers(x,y)+(op==='M'?' m':' l'));
 }
 return commands.join('\n');
}
