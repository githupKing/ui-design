import test from 'node:test';
import assert from 'node:assert/strict';
import {svgArchive} from '../src/svg-archive';

test('SVG archive preserves bytes and Unicode filename in a CRC-checked ZIP entry',async()=>{
  const name='交互起点.svg',blob=svgArchive('123456789',name),data=new Uint8Array(await blob.arrayBuffer()),view=new DataView(data.buffer),nameLength=view.getUint16(26,true);
  assert.equal(blob.type,'application/zip');assert.equal(view.getUint32(0,true),0x04034b50);assert.equal(view.getUint16(6,true),0x800);
  assert.equal(view.getUint32(14,true),0xcbf43926);assert.equal(new TextDecoder().decode(data.slice(30,30+nameLength)),name);
  assert.equal(new TextDecoder().decode(data.slice(30+nameLength,39+nameLength)),'123456789');
  const end=data.length-22,central=view.getUint32(end+16,true);assert.equal(view.getUint32(end,true),0x06054b50);assert.equal(view.getUint32(central,true),0x02014b50);assert.equal(view.getUint32(central+16,true),0xcbf43926);
  assert.equal(view.getUint32(central+42,true),0);assert.equal(view.getUint32(end+12,true),end-central);
});
test('SVG archive rejects paths and oversized payloads before packaging',()=>{
  for(const name of ['../file.svg','dir/file.svg','dir\\file.svg','file.svg\0','.zip','画'.repeat(100)+'.svg'])assert.throws(()=>svgArchive('<svg/>',name));
  assert.throws(()=>svgArchive('x'.repeat(50*1024*1024+1),'file.svg'));
});
