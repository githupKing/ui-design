import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assertDocument,type DesignDocument} from '@design/document';
import {packNativeFile,unpackNativeFile,readNativeArchive,writeNativeArchive,type NativeAsset} from '../src/native-file';
import {makeNode} from '../src';

const png=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5KsAAAAASUVORK5CYII=','base64'));
function fixture(){const scene:DesignDocument=JSON.parse(readFileSync(new URL('../../../contracts/sample.workflow.document.json',import.meta.url),'utf8'));scene.schemaVersion=3;scene.slices={slice_test:{id:'slice_test',name:'点赞图标',pageId:scene.pages[0].id,x:10,y:20,width:16,height:16,exportSettings:[{scale:3,suffix:'@3x',format:'PNG'},{scale:1,suffix:'',format:'SVG'}]}};const image=makeNode('image',scene.pages[0].id,{x:10,y:10,width:120,height:80});image.imageFit='cover';image.assetId='11111111-1111-4111-8111-111111111111';scene.nodes[image.id]=image;scene.pages[0].children.push(image.id);const second=structuredClone(image);second.id='second_image';second.visible=false;scene.nodes[second.id]=second;scene.pages[0].children.push(second.id);assertDocument(scene);return {scene,assets:[{id:image.assetId,type:'image/png',bytes:png}] as NativeAsset[]};}
async function bytes(blob:Blob){return new Uint8Array(await blob.arrayBuffer());}
async function mutateManifest(blob:Blob,change:(value:any,files:Map<string,Uint8Array>)=>void){const files=readNativeArchive(await bytes(blob)),manifest=JSON.parse(new TextDecoder().decode(files.get('manifest.json')));change(manifest,files);files.set('manifest.json',new TextEncoder().encode(JSON.stringify(manifest)));return bytes(writeNativeArchive(files));}

test('native source is a complete editable package with image bytes, preview and all document features',async()=>{
 const {scene,assets}=fixture(),before=structuredClone(scene),blob=packNativeFile(scene,'社区页面设计',assets,png),data=await bytes(blob);
 assert.equal(blob.type,'application/vnd.design-workbench+zip');assert.deepEqual([...data.slice(0,4)],[80,75,3,4]);
 const entries=readNativeArchive(data);assert.deepEqual([...entries.keys()].sort(),['asset-0001.png','document.json','manifest.json','preview.png']);assert.deepEqual(entries.get('asset-0001.png'),png);
 const restored=unpackNativeFile(data);assert.equal(restored.title,'社区页面设计');assert.deepEqual(restored.scene,before);assert.deepEqual(restored.assets,assets);assert.deepEqual(restored.preview,png);assert.deepEqual(scene,before);
 assert.ok(Object.values(restored.scene.nodes).some(n=>n.instance));assert.ok(Object.values(restored.scene.nodes).some(n=>n.boolean));assert.ok(Object.values(restored.scene.nodes).some(n=>n.interactions?.length));assert.equal(restored.scene.slices?.slice_test.exportSettings.length,2);
 const again=unpackNativeFile(await bytes(packNativeFile(restored.scene,restored.title,restored.assets,restored.preview)));assert.deepEqual(again.scene,scene);assert.equal(again.assets.length,1);
});
test('native file rejects damaged bytes, truncation, unexpected data and compressed payloads',async()=>{
 const {scene,assets}=fixture(),data=await bytes(packNativeFile(scene,'完整性',assets,png));
 const corrupt=data.slice();corrupt[60]^=1;assert.throws(()=>unpackNativeFile(corrupt),/校验|损坏/);
 for(const length of [0,10,21,data.length-1,data.length-22])assert.throws(()=>unpackNativeFile(data.slice(0,length)));
 const trailing=new Uint8Array(data.length+1);trailing.set(data);assert.throws(()=>unpackNativeFile(trailing));
 const compressed=data.slice();new DataView(compressed.buffer).setUint16(8,8,true);assert.throws(()=>unpackNativeFile(compressed));
 assert.throws(()=>unpackNativeFile(new TextEncoder().encode(JSON.stringify(scene))));
 assert.throws(()=>writeNativeArchive(new Map([['../outside.png',png]])));
});
test('native manifest validates versions, asset identity, declared sizes, document references and extra entries',async()=>{
 const {scene,assets}=fixture(),blob=packNativeFile(scene,'校验清单',assets,png);
 for(const change of [
  (m:any)=>{m.version=2;},(m:any)=>{m.format='figma';},(m:any)=>{m.assets=[];},(m:any)=>{m.assets[0].size++;},
  (m:any)=>{m.assets.push({...m.assets[0]});},(m:any)=>{m.assets[0].path='../asset.png';},(m:any)=>{m.assets[0].type='image/svg+xml';},
  (m:any,f:Map<string,Uint8Array>)=>{f.delete('preview.png');},(m:any,f:Map<string,Uint8Array>)=>{f.set('secret.txt',png);},
  (m:any,f:Map<string,Uint8Array>)=>{const invalid=structuredClone(scene);invalid.pages[0].children.push('missing');f.set('document.json',new TextEncoder().encode(JSON.stringify(invalid)));},
 ]){const bad=await mutateManifest(blob,change);assert.throws(()=>unpackNativeFile(bad));}
 assert.throws(()=>packNativeFile(scene,'缺图片',[]));assert.throws(()=>packNativeFile(scene,'重复图片',[...assets,...assets]));
 assert.throws(()=>packNativeFile(scene,'假图片',[{...assets[0],bytes:new Uint8Array([1,2,3])}]));
});
test('empty editable documents are supported without inventing external resource URLs',async()=>{
 const scene:DesignDocument={schemaVersion:3,pages:[{id:'page',name:'第一页',children:[]}],nodes:{},styles:{},slices:{}};
 const result=unpackNativeFile(await bytes(packNativeFile(scene,'空白设计',[],png)));assert.deepEqual(result.scene,scene);assert.equal(result.assets.length,0);
});
