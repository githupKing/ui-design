export async function vectorTask<T>(request:unknown):Promise<T>{
 const worker=new Worker(new URL('./boolean.worker.ts',import.meta.url));let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await new Promise<T>((resolve,reject)=>{timer=setTimeout(()=>reject(new Error('矢量运算超过 4 秒，请减少图形复杂度')),4000);worker.onmessage=({data})=>data.error?reject(new Error(data.error)):resolve(data);worker.onerror=()=>reject(new Error('无法加载矢量运算模块'));worker.postMessage(request);});}
 finally{if(timer)clearTimeout(timer);worker.terminate();}
}
