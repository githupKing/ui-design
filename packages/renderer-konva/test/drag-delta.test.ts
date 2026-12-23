import test from 'node:test';
import assert from 'node:assert/strict';
import {dragDelta} from '../src/drag-delta';

test('shift horizontal and vertical movement cannot be pulled off axis by snapping',()=>{
 for(const [delta,locked,result] of [[{x:37,y:2},'y',{x:40,y:0}],[{x:2,y:37},'x',{x:0,y:40}]] as const){
  assert.deepEqual(dragDelta(delta,true,(value,axis)=>{assert.equal(axis,locked);assert.equal(value[locked],0);return {x:40,y:40};}),result);
 }
 assert.deepEqual(dragDelta({x:-20,y:1},true),{x:-20,y:0});
 assert.deepEqual(dragDelta({x:3,y:-22},true),{x:0,y:-22});
});
test('ordinary dragging snaps both axes; bypassing snap still honors the shift constraint',()=>{
 assert.deepEqual(dragDelta({x:19,y:7},false,()=>({x:20,y:10})),{x:20,y:10});
 assert.deepEqual(dragDelta({x:19,y:7},false),{x:19,y:7});
 assert.deepEqual(dragDelta({x:19,y:7},true),{x:19,y:0});
});
