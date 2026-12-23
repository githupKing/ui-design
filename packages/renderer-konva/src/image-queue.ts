/** Bound simultaneous decodes by asset, not by the number of layer instances. */
export function imageQueue(load:(id:string)=>Promise<HTMLImageElement>,limit=6){
 type Subscriber={valid:()=>boolean;resolve:(image:HTMLImageElement|undefined)=>void;reject:(reason:unknown)=>void};
 const waiting=new Set<string>(),requests=new Map<string,Subscriber[]>();
 let active=0,closed=false;
 const settle=(id:string,image?:HTMLImageElement,error?:unknown)=>{
   const jobs=requests.get(id);
   requests.delete(id);
   for(const job of jobs||[]){
     if(closed||!job.valid())job.resolve(undefined);
     else if(image)job.resolve(image);
     else job.reject(error);
   }
 };
 const pump=()=>{
   while(!closed&&active<limit&&waiting.size){
     const id=waiting.values().next().value!;
     waiting.delete(id);
     if(!requests.get(id)!.some(job=>job.valid())){settle(id);continue;}
     active++;
     void Promise.resolve().then(()=>closed?undefined:load(id))
       .then(image=>settle(id,image),error=>settle(id,undefined,error))
       .finally(()=>{active--;pump();});
   }
 };
 return {
   load:(id:string,valid:()=>boolean)=>new Promise<HTMLImageElement|undefined>((resolve,reject)=>{
     if(closed||!valid()){resolve(undefined);return;}
     const existing=requests.get(id);
     if(existing){existing.push({valid,resolve,reject});return;}
     requests.set(id,[{valid,resolve,reject}]);waiting.add(id);pump();
   }),
   close(){
     closed=true;waiting.clear();
     for(const id of requests.keys())settle(id);
   }
 };
}
