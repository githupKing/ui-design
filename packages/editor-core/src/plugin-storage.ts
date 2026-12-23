// Only the host chooses the namespace. A manifest ID must never grant access to
// another installed plugin's data, even if both packages have the same name.
const storageKey=(user:string,id:string)=>'jiezhou.plugin:'+JSON.stringify([user,id]);
export function pluginStorage(storage:Storage,user:string,id:string){
  if(!user||!id)throw new Error('请先登录后使用插件本地存储');
  const namespace=storageKey(user,id);
  return (arg:unknown)=>{
    if(!arg||typeof arg!=='object')throw new Error('插件存储参数无效');
    const {op,key,value}=arg as Record<string,unknown>;
    const entries=new Map<string,unknown>(JSON.parse(storage.getItem(namespace)||'[]'));
    if(op==='keys')return [...entries.keys()];
    if(typeof key!=='string'||!key||key.length>128)throw new Error('插件存储键无效');
    if(op==='get')return entries.get(key);
    if(op==='delete')entries.delete(key);
    else if(op==='set'&&value!==undefined)entries.set(key,value);
    else throw new Error('插件存储操作无效');
    const text=JSON.stringify([...entries]);
    if(entries.size>128||new TextEncoder().encode(text).length>256*1024)throw new Error('插件存储上限为 128 项、256 KB');
    if(entries.size)storage.setItem(namespace,text);
    else storage.removeItem(namespace);
  };
}
export function clearPluginStorage(storage:Storage,user:string,id:string){
 storage.removeItem(storageKey(user,id));
}
