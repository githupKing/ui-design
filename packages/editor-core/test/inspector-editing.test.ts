import test from 'node:test';
import assert from 'node:assert/strict';
import {DesignerCommands,DocumentStore} from '../src';
import {designerSample} from '../src/sample';
import {selectionTypography,typographyChanges} from '../src/typography';
import {numericExpression} from '../src/numeric-expression';
import {editorMenu} from '../src/context-menu';

test('property arithmetic supports unary signs, decimal pixels, whitespace and precedence',()=>{
  for(const [s,value] of Object.entries({'50+8':58,' (2 + 2.5) × 3 ÷ 2':6.75,'1--.5':1.5,'-.5*(4-10)':3,'0.1+0.2':0.3,'9-6/3*2':5,'7−12':-5})){
    assert.equal(numericExpression(s),value,s);
  }
});
test('bad numeric drafts are rejected entirely',()=>{
  for(const s of ['','   ','+','50/0','1/(1-1)','2**2','(2','1 2','1,2','2..1','2px','NaN','Infinity','1+alert(1)','1;foo','='.repeat(130),'5'.repeat(129)])assert.equal(numericExpression(s),undefined,s);
});

function pair(){
  const doc=designerSample();doc.schemaVersion=3;
  const [a,b]=Object.values(doc.nodes).filter(n=>n.text);
  Object.assign(a.text!,{content:'文本与链接',fontSize:15,fontWeight:400,color:'#112233FF',runs:[{start:3,end:5,style:{fontWeight:700,fontSize:14,color:'#443322CC'}}]});
  Object.assign(b.text!,{fontSize:12,fontWeight:400,color:'#919293FF'});
  return {doc,a,b,ids:[a.id,b.id]};
}
test('different text sizes and run weights show mixed; one edit and undo preserve unrelated styles',()=>{
  const {doc,ids,a,b}=pair();
  const store=new DocumentStore(doc),commands=new DesignerCommands(store);
  const before=store.getSnapshot(),common=selectionTypography(before,ids);
  assert.equal(common.fontSize,undefined);
  assert.equal(common.fontWeight,undefined);
  assert.equal(common.fontFamily,'Arial');
  commands.patchMany(typographyChanges(before,ids,{fontSize:16}));
  const after=store.getSnapshot();
  assert.equal(selectionTypography(after,ids).fontSize,16);
  assert.deepEqual(after.nodes[a.id].text!.runs,[{start:3,end:5,style:{fontWeight:700,color:'#443322CC'}}]);
  assert.equal(after.nodes[b.id].text!.color,b.text!.color);
  store.undo();assert.deepEqual(store.getSnapshot(),before);
});
test('a locked text layer rejects the batch atomically; a full range override has no phantom base',()=>{
  const {doc,ids,a,b}=pair();
  a.text!.runs![0].start=0;b.text!.fontWeight=700;b.locked=true;
  const store=new DocumentStore(doc),commands=new DesignerCommands(store),before=store.getSnapshot();
  assert.equal(selectionTypography(doc,ids).fontWeight,700);
  assert.throws(()=>commands.patchMany(typographyChanges(doc,ids,{lineHeight:30})));
  assert.deepEqual(store.getSnapshot(),before);
});
test('plain text copy appears only for one text target',()=>{
  const {doc,a,ids}=pair();
  const has=(keys:string[])=>editorMenu(doc,keys,{canEdit:true,clipboard:false,properties:false}).some(row=>row.children?.some(c=>c.id==='copyText'));
  assert.equal(has([a.id]),true);assert.equal(has(ids),false);assert.equal(has([a.parentId]),false);
});
