import test from 'node:test';
import assert from 'node:assert/strict';
import { mergePeer, syncPeers, type Presence } from '../src';

function tab(userId: string, clientId: string, active = false): Presence {
  return { userId, clientId, displayName: '同名', pageId: 'p1', active, selection: [], x: 0, y: 0 };
}

test('ignore echoes, count accounts including idle viewers and never count own tabs', () => {
  const self = tab('owner', '1', true);
  const inactive = tab('viewer', '2');
  const other = tab('editor', '2', true);
  const initial: Presence[] = [];
  assert.equal(mergePeer(initial, self, 'owner'), initial);
  assert.equal(syncPeers(initial, [self, tab('owner', '3')], 'owner'), initial);
  const result = mergePeer(initial, inactive, 'owner');
  assert.deepEqual(result, [inactive]);
  const legacy = JSON.parse(JSON.stringify({ ...inactive, selection: null }));
  assert.equal(mergePeer(result, legacy, 'owner'), result);
  assert.deepEqual(mergePeer(result, other, 'owner'), [inactive, other]);
  assert.deepEqual(syncPeers(result, [self, other, inactive], 'owner'), [other, inactive]);
  assert.deepEqual(syncPeers(result, [], 'owner'), []);
});

test('another tab or reconnect replaces a cursor without adding a follower option', () => {
  const active = { ...tab('one', 'old', true), zoom: 1, viewX: 100, viewY: 120 };
  const background = tab('one', 'other');
  const peers = [active];
  for (const values of [[active, background], [background, active]]) {
    assert.equal(syncPeers(peers, values, 'me'), peers);
  }
  assert.equal(mergePeer(peers, background, 'me'), peers);
  assert.equal(mergePeer(peers, { ...active, selection: [] }, 'me'), peers);
  const resumed = { ...active, clientId: 'new', selection: ['layer'] };
  assert.deepEqual(mergePeer(peers, resumed, 'me'), [resumed]);
  assert.deepEqual(syncPeers(peers, [background], 'me'), [background]);
  assert.deepEqual(mergePeer(peers, { ...active, active: false }, 'me'), [{ ...active, active: false }]);
});
