export type * from './generated';
export { syncPeers, mergePeer } from './presence';
export type Credential = { kind: 'owner'; token: () => string | null } | { kind: 'share'; shareId: string; token: () => string | null } | { kind: 'none' };
declare global{interface Window{designRenewSession?:(force?:boolean)=>Promise<boolean>}}
export async function renewSession(force=false){return typeof window!=='undefined'&&window.designRenewSession?window.designRenewSession(force):false;}
export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string,
    public readonly requestId = '', public readonly details?: unknown, public readonly retryAfterSeconds?:number) { super(message); this.name = 'ApiError'; }
}
export function createApiClient(base: string, credential: Credential = { kind: 'none' }) {
  return {
    async request<T>(path: string, options: RequestInit = {}): Promise<T> {
      if (!path.startsWith('/') || path.startsWith('//')) throw new Error('API path must be relative');
      if(credential.kind==='owner')await renewSession();
      const headers = new Headers(options.headers);
      headers.set('Accept', 'application/json');
      if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
      // Credential branches are exclusive; a viewer never receives the owner token.
      headers.delete('Authorization'); headers.delete('X-Share-Token'); headers.delete('X-Share-Id');
      if (credential.kind === 'owner' && credential.token()) headers.set('Authorization', 'Bearer ' + credential.token());
      if (credential.kind === 'share' && credential.token()) {
        headers.set('X-Share-Token', credential.token()!); headers.set('X-Share-Id', credential.shareId);
      }
      let response = await fetch(base + path, { ...options, headers, cache: 'no-store' });
      if(response.status===401&&credential.kind==='owner'&&(headers.get('Authorization')!=='Bearer '+credential.token()||await renewSession(true))){
        if(credential.token())headers.set('Authorization','Bearer '+credential.token());
        response=await fetch(base+path,{...options,headers,cache:'no-store'});
      }
      const text = await response.text();
      let body: any;
      try { body = text ? JSON.parse(text) : undefined; } catch { body = undefined; }
      if (!response.ok) throw new ApiError(response.status, body?.code || 'HTTP_ERROR',
        body?.message || '服务请求失败 (' + response.status + ')', body?.requestId, body?.details, Number(response.headers.get('Retry-After'))||undefined);
      if (text && body === undefined) throw new ApiError(response.status, 'INVALID_RESPONSE', '服务返回了非 JSON 内容');
      return body as T;
    },
  };
}
export function newRequestId(){const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const h=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;}
