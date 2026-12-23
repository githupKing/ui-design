import test from 'node:test';
import assert from 'node:assert/strict';
import {exportArchive} from '../../renderer-konva/src/export-archive';
import {penNetwork,pathFromPenNetwork} from '../src/plugin-pen';
import {compatSnapshot} from '../src/plugin-compat';
import {importPlugin,importPackage,pluginOrigins,readPluginPackage,packageSource,packageWarnings,checkPublishSize} from '../src/plugin-package';
import {clearPluginStorage,pluginStorage} from '../src/plugin-storage';
import {makeNode} from '../src/designer-commands';
import {pluginSession} from '../src/plugin-host';
import type {DesignDocument} from '@design/document';
const manifest={name:'示例',main:'./dist/index.js',ui:'ui.html',networkAccess:{allowedDomains:['https://API.example.com/']}};
const pkg={name:'示例',target:'mastergo' as const,api:'1.0.0',main:'mg.showUI(__html__)',ui:'<b>hello</b>',origins:['https://api.example.com']};
const archive=(entries:Record<string,string>)=>new File([exportArchive(Object.entries(entries).map(([name,value])=>({name,body:new TextEncoder().encode(value)})))],'test.zip');
test('ZIP supports subdirectories, structured source roundtrip and optional network',async()=>{
 const zip=archive({'demo/manifest.json':JSON.stringify(manifest),'demo/dist/index.js':pkg.main,'demo/ui.html':pkg.ui});
 assert.deepEqual(await importPackage([zip]),pkg);
 assert.deepEqual(readPluginPackage(packageSource(pkg)),pkg);
 assert.equal(readPluginPackage('await jiezhou.result(2)'),undefined);
 assert.deepEqual(packageWarnings(pkg),[]);
 assert.ok(packageWarnings({...pkg,main:'mg.createVector();node.export()'}).includes('mg.createVector'));
 assert.throws(()=>checkPublishSize('x'.repeat(131073)),/128/);
 assert.throws(()=>checkPublishSize(packageSource({...pkg,main:'x'.repeat(1048576)})),/1 MB/);
});
test('multi-file Figma detection, reject missing, ambiguous and escaping entries',async()=>{
 const m=(main:string)=>new File([JSON.stringify({main,name:'F',editorType:['figma']})],'manifest.json');
 assert.equal((await importPackage([m('main.js'),new File(['figma.closePlugin()'],'main.js')])).target,'figma');
 await assert.rejects(importPackage([m('main.js')]),/缺少/);
 await assert.rejects(importPackage([m('../main.js')]),/越界/);
 await assert.rejects(importPackage([m('x.js'),m('y.js')]),/重复/);
 await assert.rejects(importPackage([new File(['oops'],'bad.zip')]),/损坏/);
});
test('refuse CSP injection, broad domains, non-TLS and non-origin values on all paths',()=>{
 for(const url of ['*','https://*.example.com','https://example.com;','http://example.com','https://127.0.0.1','https://a@evil.com','https://api.example.com/path','https://api.example.com "']){
   assert.throws(()=>pluginOrigins([url]));
   assert.throws(()=>readPluginPackage(packageSource(pkg).replace(pkg.origins[0],url)));
 }
});
test('persistent values are scoped to a trusted account and installation, with quotas',()=>{
 const values=new Map<string,string>();
 const storage={getItem:(k:string)=>values.get(k),setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)} as unknown as Storage;
 const a=pluginStorage(storage,'a','one'),get={op:'get',key:'__proto__'};
 a({...get,op:'set',value:{ok:true}});
 assert.deepEqual(pluginStorage(storage,'a','one')(get),{ok:true});
 assert.equal(pluginStorage(storage,'a','two')(get),undefined);
 assert.equal(pluginStorage(storage,'b','one')(get),undefined);
 assert.throws(()=>a({...get,op:'set',value:'a'.repeat(262145)}),/256/);
 a({...get,op:'delete'});assert.deepEqual(a({op:'keys'}),[]);
 a({...get,op:'set',value:3});clearPluginStorage(storage,'a','one');
 assert.equal(a(get),undefined);
});
test('snapshot permissions, transforms and export scale validation',async()=>{
 const a=makeNode('frame','p',{x:30}),b=makeNode('rect',a.id,{x:10});
 a.children.push(b.id);
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'p',name:'Page',children:[a.id]}],nodes:{[a.id]:a,[b.id]:b},styles:{}};
 assert.equal(compatSnapshot(doc,'p',[a.id],[],pkg).nodes.length,0);
 assert.equal(compatSnapshot(doc,'p',[a.id],['selection.read'],pkg).nodes.length,1);
 const snap=compatSnapshot(doc,'p',[a.id],['document.read'],pkg);
 assert.deepEqual(snap.selection,[]);assert.equal(snap.nodes[1].absoluteTransform[0][2],40);
 const session=pluginSession(doc,[],['document.read'],false,{exportNode:async(_id,_format,scale)=>'data:'+scale});
 assert.equal(await session.request('exportNode',{id:b.id,format:'PNG',scale:2}),'data:2');
 assert.throws(()=>session.request('exportNode',{id:b.id,format:'PNG',scale:10}),/倍率/);
});

test('mg metadata, style lookup and rich text are limited to the authorized snapshot',()=>{
 const n=makeNode('text','p');
 n.text={...n.text!,content:'欢迎使用',fontSize:14,verticalAlign:'middle',runs:[{start:1,end:3,style:{fontSize:24,decoration:'underline'}}]};
 n.textStyleId='body';
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'p',name:'Page',children:[n.id]}],nodes:{[n.id]:n},
   styles:{body:{kind:'text',name:'正文',value:n.text}}};
 const ctx={documentId:128,title:'合成稿',viewport:{zoom:2,bound:{x:10,y:20,width:300,height:400}}};
 const restricted=compatSnapshot(doc,'p',[],['selection.read'],pkg,ctx);
 assert.equal(restricted.context,undefined);
 assert.deepEqual(restricted.styles,[]);
 const snap=compatSnapshot(doc,'p',[],['document.read'],pkg,ctx);
 assert.deepEqual(snap.context,ctx);
 assert.deepEqual(snap.styles,[{id:'body',name:'正文',type:'TEXT'}]);
 assert.equal(snap.nodes[0].textAlignVertical,'CENTER');
 assert.deepEqual(snap.nodes[0].textStyles?.map(r=>[r.start,r.end,r.textStyle.fontSize,r.textStyle.textDecoration]),
   [[0,1,14,'NONE'],[1,3,24,'UNDERLINE'],[3,4,14,'NONE']]);
 assert.deepEqual(packageWarnings({...pkg,main:'mg.getStyleById(mg.documentId);mg.viewport.bound'}),[]);
});
test('single-file native scripts, native ZIP, and compiled mg entry with escaped UI',async()=>{
 const native='await jiezhou.notify("你好")';
 assert.deepEqual(await importPlugin([new File([native],'检查.js')]),{name:'检查',source:native});
 assert.deepEqual(await importPlugin([archive({'manifest.json':JSON.stringify({name:'检查',main:'main.js',editorType:['jiezhou']}),'main.js':native})]),{name:'检查',source:native});
 const ui='<div title="测试">\\</div>\n<script>parent.postMessage(1,"*")</script>';
 const main='mg.showUI(__html__)';
 const compiled='const __html__ = '+JSON.stringify(ui)+';'+main;
 assert.deepEqual(await importPackage([new File([compiled],'示例.js')]),{...pkg,main,ui,origins:[]});
 await assert.rejects(importPlugin([new File(['x'.repeat(131073)],'big.js')]),/128 KB/);
 await assert.rejects(importPlugin([new File(['const __html__ = "open;mg.closePlugin()'],'bad.js')]),/HTML/);
 for(const raw of ['https://mastergo.com','https://API.MasterGo.com./','https://static.mastergo.com:8443']){
   assert.throws(()=>pluginOrigins([raw]),/MasterGo/);
 }
});

test('host image downloads validate local content, cap size and discard unsafe names',async()=>{
 const {pluginDownload}=await import('../../../apps/editor/src/plugin-download');
 await assert.rejects(pluginDownload({name:'file.ico',blob:new Blob(['plain text'])}),/图片/);
 await assert.rejects(pluginDownload({blob:new Blob([new Uint8Array(8*1024*1024+1)])}),/8 MB/);
 await assert.rejects(pluginDownload({name:'test.png',blob:'https://example.org/test.png'}),/图片/);
 const image=new Blob([new Uint8Array([137,80,78,71,13,10,26,10])]);
 const file=await pluginDownload({name:'../图标.exe',blob:image});
 assert.equal(file.name,'图标.png');
 assert.equal(file.blob.type,'application/octet-stream');
});

test('MasterGo pen networks retain curves, contour boundaries and SVG permissions',()=>{
 const shape=makeNode('path','p');
 const anchor=(x:number,y:number)=>({x,y,inX:0,inY:0,outX:0,outY:0});
 shape.path={fillRule:'evenodd',contours:[
   {closed:true,anchors:[{...anchor(10,20),outX:4},{...anchor(90,10),inY:-6},anchor(80,90)]},
   {closed:true,anchors:[anchor(40,30),anchor(45,32),anchor(49,35)]}]};
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'p',name:'Page',children:[shape.id]}],nodes:{[shape.id]:shape},styles:{}};
 const [n]=compatSnapshot(doc,'p',[],['document.read'],pkg).nodes;
 assert.equal(n.type,'PEN');
 assert.deepEqual(n.penNetwork?.ctrlNodes,[[14,20],[90,4]]);
 assert.deepEqual(n.penNetwork?.paths[0],[0,0,1,1]);
 assert.deepEqual(n.penNetwork?.regions,[{windingRule:'Evenodd',loops:[[0,1,2],[3,4,5]]}]);
 assert.match(n.pathSvg!,/fill-rule="evenodd"/);
 assert.equal(compatSnapshot(doc,'p',[shape.id],['selection.read'],pkg).nodes[0].pathSvg,undefined);
 const [other]=compatSnapshot(doc,'p',[],['document.read'],{...pkg,target:'figma'}).nodes;
 assert.equal(other.type,'VECTOR');
 assert.equal(other.penNetwork,undefined);
});

test('network import resolves quadratic controls, shared edges and reversed region loops',()=>{
 const p=makeNode('path','p');
 const net={nodes:[[0,0],[100,0],[100,100],[0,100]].map(([x,y])=>({x,y,strokeCap:'NONE',cornerRadius:0})),
  ctrlNodes:[[60,30]],paths:[[0,-1,-1,1],[1,-1,-1,2],[2,-1,-1,3],[3,-1,-1,0],[0,0,-1,2]],
  regions:[{windingRule:'Evenodd',loops:[[0,1,4]]},{windingRule:'Evenodd',loops:[[2,3,4]]}]};
 const path=pathFromPenNetwork(net,p);
 assert.equal(path.contours[1].anchors[0].outX,40);
 assert.equal(path.contours[1].anchors[0].outY,20);
 assert.equal(path.regions?.[0].loops[0].at(-1)?.reversed,true);
 assert.deepEqual(penNetwork(path).regions,net.regions);
 assert.throws(()=>pathFromPenNetwork({...net,regions:[{windingRule:'Evenodd',loops:[[0,2,3]]}]},p),/未闭合/);
 assert.throws(()=>pathFromPenNetwork({...net,paths:[[0,0,-1,5]]},p));
});
test('plugin snapshots include bindings only for the exact program and authorized layers',()=>{
 const n=makeNode('text','p'),key='1'.repeat(64);
 n.pluginData={[key]:{index:'2'},['2'.repeat(64)]:{other:'private'}};
 const doc:DesignDocument={schemaVersion:3,pages:[{id:'p',name:'Page',children:[n.id]}],nodes:{[n.id]:n},styles:{}};
 const context={documentId:1,title:'File',viewport:{zoom:1,bound:{x:0,y:0,width:1,height:1}},namespace:key};
 const data=compatSnapshot(doc,'p',[n.id],['selection.read'],pkg,context);
 assert.deepEqual(data.nodes[0].layerData,{index:'2'});
 assert.ok(!JSON.stringify(data).includes('private'));
 assert.equal(compatSnapshot(doc,'p',[n.id],[],pkg,context).nodes.length,0);
});
