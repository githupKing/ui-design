// Serialize saves within the current document so repeated exports get different names.
export class ExportFolder {
 private tail=Promise.resolve();
 constructor(private dir:FileSystemDirectoryHandle){}
 get name(){return this.dir.name;}
 save(blob:Blob,name:string){
  const task=this.tail.then(()=>this.write(blob,name));
  this.tail=task.then(()=>{},()=>{});
  return task;
 }
 private async write(blob:Blob,name:string){
  const base=name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/[. ]+$/,'')||'export';
  const dot=base.lastIndexOf('.'),stem=dot>0?base.slice(0,dot):base,ext=dot>0?base.slice(dot):'';
  for(let i=1;i<=100;i++){
   const candidate=i===1?base:stem+' ('+i+')'+ext;
   try{await this.dir.getFileHandle(candidate);continue;}
   catch(e){if((e as Error).name==='TypeMismatchError')continue;if((e as Error).name!=='NotFoundError')throw e;}
   const file=await this.dir.getFileHandle(candidate,{create:true});
   if((await file.getFile()).size)continue;
   const stream=await file.createWritable();
   try{await stream.write(blob);await stream.close();return candidate;}
   catch(e){await stream.abort().catch(()=>{});throw e;}
  }
  throw Error('同名文件过多');
 }
}
