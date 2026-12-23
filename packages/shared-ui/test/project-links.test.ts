import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {copyFileSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const {loadProjectLinks} = createRequire(import.meta.url)('../../../config/project-links.cjs');
const logo = new URL('../../../assets/brand/jiezhou/jiezhou-logo-256.png', import.meta.url);

test('project links are optional and only configured images become public assets', t => {
  const dir = mkdtempSync(join(tmpdir(), 'jiezhou-support-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  writeFileSync(join(dir,'private.txt'),'test');
  assert.deepEqual(loadProjectLinks(undefined,dir), {sourceUrl:'',codes:[],assets:new Map()});
  copyFileSync(logo,join(dir,'wechat.png'));
  const first = loadProjectLinks('https://example.org/design/src/v1',dir);
  assert.equal(first.sourceUrl,'https://example.org/design/src/v1');
  assert.equal(first.assets.size,1);
  assert.match(first.codes[0].file,/^support\/wechat-[a-f0-9]{16}\.png$/);
  copyFileSync(logo,join(dir,'alipay.png'));
  const pair = loadProjectLinks('',dir);
  assert.deepEqual(pair.codes.map((c:{label:string})=>c.label), ['微信','支付宝']);
  assert.equal(pair.assets.size,2);
  copyFileSync(logo,join(dir,'alipay.jpg'));
  assert.throws(()=>loadProjectLinks('',dir), /one image/);
});

test('project links reject unsafe destinations and accidental data files', t => {
  const dir = mkdtempSync(join(tmpdir(), 'jiezhou-support-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  for (const url of ['javascript:alert(1)','http://example.org','https://example.org/?secret=fixture','https://example.org/#private','https://user@example.org/'])
    assert.throws(()=>loadProjectLinks(url,dir));
  writeFileSync(join(dir,'wechat.png'),'not an image');
  assert.throws(()=>loadProjectLinks('',dir),/content/);
  writeFileSync(join(dir,'wechat.png'),Buffer.alloc(2*1024*1024+1));
  assert.throws(()=>loadProjectLinks('',dir),/2 MiB/);
});
