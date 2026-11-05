import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendComment,
  createCommentThread,
  deleteComment,
  deleteCommentThread,
  editComment,
  parseComments,
  reattachCommentThread,
  renumberComment,
  setCommentColor,
  setThreadStatus,
} from '@llingshu/loommark-core/pure';
import { buildCommentTree } from '../src/comment-view-model.ts';

test('keeps legacy annotations visible without rewriting their source', () => {
  const source = 'Target paragraph.\n<<<[1]7c3aed\nOld comment.\n<<<';
  const model = parseComments(source);
  const legacyThread = model.threads.find((thread) => thread.legacy);
  assert.ok(legacyThread);
  assert.equal(legacyThread.messages[0].body, 'Old comment.');
  const treeThread = buildCommentTree(model).find((node) => node.threadId === legacyThread.id);
  assert.ok(treeThread);
  assert.match(treeThread.children[0].label, /Old comment/);
  assert.equal(source, 'Target paragraph.\n<<<[1]7c3aed\nOld comment.\n<<<');
});

test('uses Core operations for the complete modern thread lifecycle', () => {
  let source = createCommentThread('Target text', 0, 11, {
    id: 'c1', thread: 't1', body: 'Initial note',
  });
  source = appendComment(source, { id: 'c2', thread: 't1', replyTo: 'c1', body: 'Reply' });
  source = editComment(source, 't1', 'c2', 'Edited reply');
  source = setThreadStatus(source, 't1', 'resolved');
  source = setCommentColor(source, 't1', '#2563eb');
  source = renumberComment(source, 't1', 7);

  const thread = parseComments(source).threads[0];
  assert.equal(thread.status, 'resolved');
  assert.equal(thread.color, '#2563eb');
  assert.equal(thread.displayNumber, 7);
  assert.equal(thread.messages[1].body, 'Edited reply');
  assert.equal(thread.messages[1].replyTo, 'c1');

  source = deleteComment(source, 't1', 'c2');
  assert.equal(parseComments(source).threads[0].messages.length, 1);
  source = deleteCommentThread(source, 't1');
  assert.equal(parseComments(source).threads.length, 0);
  assert.ok(source.includes('Target text'));
});

test('reattaches an orphaned thread without losing its messages', () => {
  const original = 'New target.\n\n<!-- @comment c1 thread=t1\nKeep this note\n-->';
  const orphan = parseComments(original).threads[0];
  assert.equal(orphan.orphan, true);

  const source = reattachCommentThread(original, 't1', 0, 10);
  const thread = parseComments(source).threads[0];
  assert.equal(thread.orphan, false);
  assert.equal(thread.quote, 'New target');
  assert.equal(thread.messages[0].body, 'Keep this note');
});
