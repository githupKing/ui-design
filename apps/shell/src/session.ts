import {ApiError,createApiClient,type LoginResp} from '@design/api-client';
export function saveSession(value:LoginResp){sessionStorage.setItem('design.accessToken',value.accessToken);sessionStorage.setItem('design.refreshToken',value.refreshToken);sessionStorage.setItem('design.expiresAt',value.expiresAt);sessionStorage.setItem('design.user',JSON.stringify(value.user));}
export function installSessionRenewal(){let pending:Promise<boolean>|undefined;
 const renew=(force=false):Promise<boolean>=>{
  const refresh=sessionStorage.getItem('design.refreshToken');if(!refresh)return Promise.resolve(false);
  if(!force&&Date.parse(sessionStorage.getItem('design.expiresAt')||'')>Date.now()+60000)return Promise.resolve(true);
  if(pending)return pending;
  pending=(async()=>{try{const result=await createApiClient('/api/v1').request<LoginResp>('/auth/refresh',{method:'POST',body:JSON.stringify({refreshToken:refresh}),signal:AbortSignal.timeout(15000)});if(sessionStorage.getItem('design.refreshToken')!==refresh)return false;saveSession(result);return true;}catch(e){if(e instanceof ApiError&&e.status===401&&sessionStorage.getItem('design.refreshToken')===refresh){sessionStorage.removeItem('design.refreshToken');}throw e;}finally{pending=undefined;}})();return pending;
 };window.designRenewSession=renew;return()=>{if(window.designRenewSession===renew)delete window.designRenewSession;};
}
