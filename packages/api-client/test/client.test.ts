import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiClient, ApiError } from '../src';
test('share client cannot leak owner authorization and accepts empty success', async () => {
  const original = globalThis.fetch; let headers: Headers | undefined;
  globalThis.fetch = async (_input, options) => { headers = new Headers(options?.headers); return new Response(null, { status: 200 }); };
  try {
    const client = createApiClient('/api/v1', { kind: 'share', shareId: 's', token: () => 'share' });
    assert.equal(await client.request('/shares/s', { headers: { Authorization: 'Bearer owner' } }), undefined);
    assert.equal(headers!.get('Authorization'), null);
    assert.equal(headers!.get('X-Share-Token'), 'share');
  } finally { globalThis.fetch = original; }
});
test('non JSON gateway errors remain typed HTTP failures', async () => {
  const original = globalThis.fetch; globalThis.fetch = async () => new Response('<html>bad gateway</html>', { status: 502 });
  try { await assert.rejects(createApiClient('/api/v1').request('/files'), error => error instanceof ApiError && error.status === 502); }
  finally { globalThis.fetch = original; }
});
test('owner refresh retries authorization once while share clients never request renewal',async()=>{
 const original=globalThis.fetch,descriptor=Object.getOwnPropertyDescriptor(globalThis,'window');let token='expired',refreshes=0,requests=0;
 Object.defineProperty(globalThis,'window',{configurable:true,value:{designRenewSession:async(force:boolean)=>{if(force){refreshes++;token='renewed';}return true;}}});
 globalThis.fetch=async(_input,options)=>{requests++;const h=new Headers(options?.headers);if(h.has('X-Share-Token'))return new Response('{}',{status:200});return new Response('{}',{status:h.get('Authorization')==='Bearer renewed'?200:401});};
 try{await createApiClient('/api/v1',{kind:'owner',token:()=>token}).request('/me');assert.equal(requests,2);assert.equal(refreshes,1);await createApiClient('/api/v1',{kind:'share',shareId:'share',token:()=> 'secret'}).request('/document');assert.equal(refreshes,1);}finally{globalThis.fetch=original;if(descriptor)Object.defineProperty(globalThis,'window',descriptor);else Reflect.deleteProperty(globalThis,'window');}
});
