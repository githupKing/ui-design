import test from 'node:test';import assert from 'node:assert/strict';import {loginDestination} from '../src/login-destination';
test('sign in preserves permitted design deep links but rejects redirect tricks',()=>{const path='/editor/00000000-0000-4000-8000-000000000001';assert.equal(loginDestination(path+'?mode=dev&compare=1&fromVersion=2&toVersion=4&node=frame&evil=x'),path+'?mode=dev&node=frame&compare=1&fromVersion=2&toVersion=4');for(const bad of [null,'https://evil.test', '//evil.test', '/editor/../files',path+'\\evil',path+'\n'])assert.equal(loginDestination(bad),'/files');});

test('sign in returns to local design or a known console page without redirect injection',()=>{
 assert.equal(loginDestination('/editor/draft_00000000-0000-4000-8000-000000000001?mode=edit'),'/editor/draft_00000000-0000-4000-8000-000000000001?mode=edit');
 assert.equal(loginDestination('/files?scope=drafts&storage=local'),'/files?scope=drafts&storage=local');
 assert.equal(loginDestination('/editor/local'),'/editor/local');
 assert.equal(loginDestination('/editor/demo'),'/editor/demo');
 assert.equal(loginDestination('/billing?order=order-1&redirect=https://evil.test'),'/billing?order=order-1');
 assert.equal(loginDestination('/teams?create=1'),'/teams?create=1');
 assert.equal(loginDestination('/files?team=team-1&scope=shared&next=//evil.test'),'/files?scope=shared&team=team-1');
 for(const bad of ['/login?next=/login','/operations/orders','/editor/../billing','/%2f%2fevil.test','//evil.test/files','/files#//evil.test'])assert.equal(loginDestination(bad),'/files');
});
