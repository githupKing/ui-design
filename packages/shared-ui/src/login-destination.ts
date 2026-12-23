/** Preserve known console destinations after sign-in, without external redirects. */
export function loginDestination(next:string|null):string {
 if(!next?.startsWith('/')||next.startsWith('//')||/[\\\r\n]/.test(next))return '/files';
 try{
  const url=new URL(next,'https://design.invalid');
  if(url.origin!=='https://design.invalid'||url.pathname!==next.split(/[?#]/)[0])return '/files';
  const editor=/^\/editor\/(?:[a-f\d-]{36}|local|demo|draft_[a-f\d-]{36}|recovery_[a-f\d_-]{36,160})$/i.test(url.pathname);
  const allowed:Record<string,string[]>={'/files':['scope','storage','team','folder','search'],'/teams':['create'],'/billing':['order'],'/settings':[]};
  const keys=editor?['mode','page','node','comments','thread','compare','fromVersion','toVersion']:allowed[url.pathname];
  if(!keys)return '/files';
  const query=new URLSearchParams();for(const key of keys)for(const value of url.searchParams.getAll(key))if(value.length<=128)query.append(key,value);
  return url.pathname+(query.size?'?'+query:'');
 }catch{return '/files';}
}
