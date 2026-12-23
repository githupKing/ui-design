import test from 'node:test';
import assert from 'node:assert/strict';
import {makeNode,DocumentStore,DesignerCommands} from '../src';
import {documentFonts} from '../src/fonts';
import type {DesignDocument} from '@design/document';
function fixture():DesignDocument{const text={...makeNode('text','page'),id:'text',textStyleId:'style'};text.text!.fontFamily='raw';text.text!.content='ABC';text.text!.runs=[{start:1,end:3,style:{fontFamily:'Missing Bold'}}];return {schemaVersion:3,pages:[{id:'page',name:'Page',children:['text']}],nodes:{text},styles:{style:{kind:'text',name:'Body',value:{...text.text!,fontFamily:'Missing Body'}}}};}
test('font inventory includes resolved styles and rich ranges with no double counted layers',()=>{const d=fixture();delete (d.styles.style as any).value.content;delete (d.styles.style as any).value.runs;const fonts=documentFonts(d);assert.equal(fonts.has('raw'),false);assert.deepEqual([...fonts.keys()],['Missing Body','Missing Bold']);assert.equal(fonts.get('Missing Bold')!.size,1);});
test('batch font replacement updates text styles and rich runs in one undo',()=>{const d=fixture();delete (d.styles.style as any).value.content;delete (d.styles.style as any).value.runs;const s=new DocumentStore(d),c=new DesignerCommands(s);c.replaceFonts({'Missing Body':'Arial','Missing Bold':'Georgia'});assert.deepEqual([...documentFonts(s.getSnapshot()).keys()],['Arial','Georgia']);s.undo();assert.deepEqual(s.getSnapshot(),d);});
test('locked missing-font text prevents partial replacement',()=>{const d=fixture();delete (d.styles.style as any).value.content;delete (d.styles.style as any).value.runs;d.nodes.text.locked=true;const s=new DocumentStore(d),c=new DesignerCommands(s);assert.throws(()=>c.replaceFonts({'Missing Body':'Arial'}),/锁定/);assert.deepEqual(s.getSnapshot(),d);});

import {fontInventory,fontOrigin} from '../src/fonts';
import {bundledFamilies,fontFamilyCSS} from '@design/document';
import {prepareBundledFonts} from '../../shared-ui/src/font-loading';

test('font preflight groups mixed inline weights by layer, identifies availability and keeps fallbacks explicit',()=>{
 const d=fixture();
 d.nodes.text.text!.runs!.push({start:0,end:1,style:{fontFamily:'Missing Bold',fontWeight:700,italic:true}});
 delete (d.styles.style as any).value.runs;
 const usage=fontInventory(d).get('Missing Bold')!;
 assert.equal(usage.ids.size,1);assert.equal(usage.italic,true);assert.deepEqual([...usage.weights].sort(),[400,700]);
 assert.equal(fontOrigin(bundledFamilies[0],[],[],true),'内置');
 assert.equal(fontOrigin('Picnic',['Picnic'],[],true),'团队');
 assert.equal(fontOrigin('User Sans',[],['User Sans'],true),'临时');
 assert.equal(fontOrigin('User Sans',[],[],false),'缺失');
 assert.match(fontFamilyCSS(bundledFamilies[0]),/Microsoft YaHei/);
 assert.match(fontFamilyCSS(bundledFamilies[1]),/Arial/);
});

test('loading a replacement prepares only required bundled subsets and is side-effect free',async()=>{
 const d=fixture(),before=structuredClone(d),calls:string[]=[];
 const old=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{fonts:{load:async (_:string,glyphs:string)=>{calls.push(glyphs);return [{status:'loaded'}];}}}});
 try{
  await prepareBundledFonts(d);assert.equal(calls.length,0);
  await prepareBundledFonts(d,new Map([['Missing Bold',bundledFamilies[0]]]));
  assert.deepEqual(calls,['ABC']);assert.deepEqual(d,before);
 }finally{if(old)Object.defineProperty(globalThis,'document',old);else Reflect.deleteProperty(globalThis,'document');}
});

test('replacing an inherited font keeps future master edits linked and avoids changing bound variables silently',()=>{
 const store=new DocumentStore({schemaVersion:3,pages:[{id:'pg',name:'测试',children:[]}],nodes:{},styles:{}});
 const c=new DesignerCommands(store),main=makeNode('frame','pg'),text=makeNode('text',main.id);
 c.add(main);c.add(text);c.createComponent([main.id]);const id=c.insertInstance(main.id,'pg');
 const doc=store.getSnapshot;
 c.replaceFonts({Arial:bundledFamilies[0]});
 const copy=doc().nodes[id].instance!.mapping[text.id];
 assert.equal(doc().nodes[copy].text!.fontFamily,bundledFamilies[0]);
 c.patch([text.id],{text:{...text.text!,fontFamily:'Georgia'}});
 assert.equal(doc().nodes[copy].text!.fontFamily,'Georgia');
 const d=makeNode('text','pg');c.add(d);
 c.commit(draft=>{
   draft.variables={mode:'base',modes:['base'],items:{family:{name:'Typography',type:'string',values:{base:'Body'}}}};
   draft.nodes[d.id].variableBindings={fontFamily:'family'};
 });
 const prior=doc();
 assert.throws(()=>c.replaceFonts({Georgia:'Helvetica',Body:'Arial'}),/绑定变量/);
 assert.equal(doc(),prior);
});
