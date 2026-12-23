import test from 'node:test';
import assert from 'node:assert/strict';
import {clientErrorDiagnostics,createRemoteClientErrorReporter,recentClientErrors,recordClientError,setClientErrorReporter} from '../src/client-errors';

function memoryStorage(){
 const map=new Map<string,string>();
 return {getItem:(key:string)=>map.get(key)??null,setItem:(key:string,value:string)=>{map.set(key,value);},removeItem:(key:string)=>{map.delete(key);},clear:()=>map.clear(),key:()=>null,length:0} as Storage;
}

test('client errors keep a bounded per-tab ring and can be copied as diagnostics',()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage'),error=console.error;
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:memoryStorage()});console.error=()=>{};
 try{
  for(let i=0;i<25;i++)recordClientError(new Error('boom '+i),'unit');
  const recent=recentClientErrors();assert.equal(recent.length,20);assert.equal(recent[0].message,'boom 24');assert.equal(recent[19].message,'boom 5');
  const diagnostics=JSON.parse(clientErrorDiagnostics(new Error('outer'),'at <Panel>'));
  assert.equal(diagnostics.error.message,'outer');assert.equal(diagnostics.componentStack,'at <Panel>');assert.equal(diagnostics.recent.length,20);
  let reported='';setClientErrorReporter(record=>{reported=record.message;});recordClientError('adapter','unit');assert.equal(reported,'adapter');
 }finally{console.error=error;setClientErrorReporter(undefined);if(original)Object.defineProperty(globalThis,'sessionStorage',original);else delete (globalThis as Record<string,unknown>).sessionStorage;}
});


test('remote client error reporter sends bounded, deduplicated JSON',async()=>{
 const calls:{input:RequestInfo|URL;init?:RequestInit}[]=[];
 const reporter=createRemoteClientErrorReporter('/api/v1/client-errors',async(input,init)=>{calls.push({input,init});return {};});
 const record={at:new Date().toISOString(),source:'runtime',message:'boom',stack:'stack',url:undefined};
 reporter(record);reporter(record);
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(calls.length,1);assert.equal(calls[0].input,'/api/v1/client-errors');assert.equal(calls[0].init?.method,'POST');
 const body=JSON.parse(String(calls[0].init?.body));assert.equal(body.source,'runtime');assert.equal(body.message,'boom');
 for(let i=0;i<30;i++)reporter({at:new Date().toISOString(),source:'unit',message:'msg-'+i});
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.ok(calls.length<=20);
});
