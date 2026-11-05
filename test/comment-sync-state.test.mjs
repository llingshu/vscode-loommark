import test from 'node:test';
import assert from 'node:assert/strict';
import { CommentSyncState, isCurrentDocumentRevision } from '../src/comment-sync-state.ts';

test('waits for the newest local edit and its host acknowledgement before a comment mutation', () => {
  const sync = new CommentSyncState();
  sync.markLocalChange();
  assert.equal(sync.isClean, false);
  sync.beginSync(1);
  sync.acknowledge(1);
  assert.equal(sync.isClean, true);

  sync.markLocalChange();
  sync.beginSync(2);
  sync.markLocalChange();
  sync.acknowledge(2);
  assert.equal(sync.isClean, false);
  sync.beginSync(3);
  sync.acknowledge(3);
  assert.equal(sync.isClean, true);
});

test('keeps the barrier closed while any overlapping sync request is pending', () => {
  const sync = new CommentSyncState();
  sync.markLocalChange();
  sync.beginSync(1);
  sync.beginSync(2);
  sync.acknowledge(2);
  assert.equal(sync.isClean, false);
  sync.acknowledge(1);
  assert.equal(sync.isClean, true);
});

test('rejects a Webview snapshot based on an older host document revision', () => {
  assert.equal(isCurrentDocumentRevision(4, 4), true);
  assert.equal(isCurrentDocumentRevision(4, 5), false);
});
