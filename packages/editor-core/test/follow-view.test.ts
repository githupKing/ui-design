import test from 'node:test';
import assert from 'node:assert/strict';
import {followView,shareView} from '../src/follow-view';
test('peer viewport is centred across different canvas sizes and ignores legacy or invalid clients',()=>{
 const wide={clientWidth:1240,clientHeight:760},small={clientWidth:780,clientHeight:570};
 const source={x:-230,y:580,zoom:.5},shared=shareView(source,wide);
 assert.deepEqual(shared,{viewX:1700,viewY:-400,zoom:.5});
 assert.deepEqual(shareView(followView(shared,small)!,small),shared);
 assert.deepEqual(followView(shared,wide),source);
 for(const patch of [{zoom:0},{zoom:201},{viewX:NaN},{viewY:Infinity},{viewX:undefined}])
  assert.equal(followView({...shared,...patch},small),undefined);
});
