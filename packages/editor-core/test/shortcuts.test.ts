import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveShortcut,textInputStart,type ShortcutKey} from '../src/shortcuts';
import {DocumentStore,DesignerCommands,makeNode} from '../src';
const key=(key:string,extra:Partial<ShortcutKey>={})=>resolveShortcut({key,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,...extra});
test('selected text can start typing without stealing navigation, pan or modified shortcuts',()=>{
 const input=(key:string,extra:Partial<ShortcutKey>={})=>textInputStart({key,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,...extra});
 for(const key of ['b','中','😀','!'])assert.deepEqual(input(key),{kind:'text',value:key});
 for(const key of [' ','Enter','Tab','Escape','ArrowRight','Backspace'])assert.equal(input(key),undefined);
 for(const modifier of [{metaKey:true},{ctrlKey:true},{altKey:true}])assert.equal(input('r',modifier),undefined);
 for(const [key,extra] of [['Process',{}],['Dead',{}],['a',{isComposing:true}],['a',{keyCode:229}]] as [string,Partial<ShortcutKey>][])assert.deepEqual(input(key,extra),{kind:'composition'});
});

test('shifted physical keys work on browsers that report punctuation',()=>{
 assert.equal(key('!',{code:'Digit1',shiftKey:true}),'fit');
 assert.equal(key('@',{code:'Digit2',shiftKey:true}),'fitSelection');
 assert.equal(key(')',{code:'Digit0',shiftKey:true}),'actualSize');
 assert.equal(key('{',{code:'BracketLeft',shiftKey:true,metaKey:true}),'back');
 assert.equal(key('}',{code:'BracketRight',shiftKey:true,ctrlKey:true}),'front');
 assert.equal(key('?',{code:'Slash',shiftKey:true}),'help');
});
test('save/export and editing commands honor modifiers, IME and held keys',()=>{
 for(const modifier of [{metaKey:true},{ctrlKey:true}]){
  assert.equal(key('s',modifier),'save');assert.equal(key('s',{...modifier,shiftKey:true}),'export');
  assert.equal(key('v',{...modifier,shiftKey:true}),'pasteInPlace');
  assert.equal(key('g',{...modifier,shiftKey:true}),'ungroup');
  assert.equal(key('G',{...modifier,shiftKey:true,altKey:true}),'ungroupVector');
  assert.equal(key('˝',{...modifier,shiftKey:true,altKey:true,code:'KeyG'}),'ungroupVector');
  assert.equal(key('s',{...modifier,altKey:true}),undefined);
 }
 assert.equal(key('a'),'frame');assert.equal(key('f'),'frame');assert.equal(key('k'),'scale');assert.equal(key('a',{metaKey:true}),'selectAll');
 assert.equal(key('Enter'),'editText');assert.equal(key('Enter',{shiftKey:true}),'parentSelection');
 assert.equal(key('r',{isComposing:true}),undefined);assert.equal(key('r',{keyCode:229}),undefined);
 assert.equal(key('d',{ctrlKey:true,repeat:true}),undefined);assert.equal(key('ArrowRight',{repeat:true}),'nudge');
 assert.equal(key('ArrowLeft',{ctrlKey:true}),'resizeNudge');assert.equal(key('r',{shiftKey:true}),'rulers');
});
test('paste in place retains geometry and is a single undo operation; normal duplicate offsets',()=>{
 const store=new DocumentStore({schemaVersion:1,pages:[{id:'p',name:'页面',children:[]}],nodes:{},styles:{}}),commands=new DesignerCommands(store);
 const rect=makeNode('rect','p',{x:90,y:120,width:80,height:40});commands.add(rect);const clipboard=commands.capture([rect.id]);
 commands.remove([rect.id]);const [id]=commands.paste(clipboard,'p',true);
 assert.equal(store.getSnapshot().nodes[id].x,90);assert.equal(store.getSnapshot().nodes[id].y,120);
 store.undo();assert.equal(Object.keys(store.getSnapshot().nodes).length,0);
 store.redo();const [duplicate]=commands.duplicate([id]);assert.equal(store.getSnapshot().nodes[duplicate].x,114);
});

test('registered Shift shortcuts and their repeats never start text replacement',()=>{
 for(const [key,code] of [['D','KeyD'],['@','Digit2'],['!','Digit1'],['A','KeyA'],['R','KeyR'],['?','Slash']]){
   const e={key,code,metaKey:false,ctrlKey:false,altKey:false,shiftKey:true};
   assert.equal(textInputStart(e),undefined);assert.equal(textInputStart({...e,repeat:true}),undefined);
   // Browser KeyboardEvent properties live on its prototype, not its enumerable own properties.
   assert.equal(textInputStart(Object.create({...e,repeat:true})),undefined);
   assert.deepEqual(textInputStart({...e,isComposing:true}),{kind:'composition'});
 }
 assert.deepEqual(textInputStart({key:'B',metaKey:false,ctrlKey:false,altKey:false,shiftKey:true}),{kind:'text',value:'B'});
});

test('compatible keys are optional and leave clipboard commands, IME and repeat handling intact',()=>{
 for(const [letter,action] of [['m','assets'],['q','region'],['x','connector'],['s','slice']]){
  const e={key:letter,metaKey:false,ctrlKey:false,altKey:false,shiftKey:false};
  assert.deepEqual(textInputStart(e,false,true),{kind:'text',value:letter});
  assert.equal(textInputStart(e,true),undefined);
  assert.equal(resolveShortcut(e,false,true),action);
  assert.equal(resolveShortcut({...e,repeat:true},false,true),undefined);
  assert.equal(resolveShortcut({...e,isComposing:true},false,true),undefined);
  assert.deepEqual(textInputStart({...e,keyCode:229},true),{kind:'composition'});
  if(letter==='m')assert.equal(resolveShortcut({...e,shiftKey:true},false,true),'marquee');
  if(letter==='x')assert.equal(resolveShortcut({...e,metaKey:true},false,true),'cut');
 }
 assert.equal(key('m'),'marquee');assert.equal(key('x'),undefined);assert.equal(key('q'),undefined);
});

test('idle text honors all registered tools before replacement unless typing is explicitly preferred',()=>{
 for(const letter of 'vkmhfaroltps'){
  const e={key:letter,metaKey:false,ctrlKey:false,altKey:false,shiftKey:false};
  for(const compatible of [false,true]){
   assert.ok(resolveShortcut(e,false,compatible));
   assert.equal(textInputStart(e,compatible),undefined);
   assert.equal(textInputStart({...e,repeat:true},compatible),undefined);
   assert.deepEqual(textInputStart({...e,keyCode:229},compatible),{kind:'composition'});
  }
  assert.deepEqual(textInputStart(e,false,true),{kind:'text',value:letter});
  assert.equal(textInputStart(e,true,true),undefined);
 }
});
