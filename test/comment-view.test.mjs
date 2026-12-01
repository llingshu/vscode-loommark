import test from 'node:test';
import assert from 'node:assert/strict';
import { parseComments } from '@llingshu/loommark-core/pure';
import { buildCommentParentMap, buildCommentTree, commentTreeContextValue, commentTreeTooltip } from '../src/comment-view-model.ts';

const threadedSource = `<!-- @anchor t1 -->important text<!-- @end t1 -->
<!-- @thread t1 status="open" -->
<!-- @comment c1 thread="t1" author="Ada"
Please clarify this sentence.
-->
<!-- @comment c2 thread="t1" replyTo="c1" author="Lin"
I will update it.
-->`;

test('projects Core threads and nests replies by replyTo', () => {
  const [thread] = buildCommentTree(parseComments(threadedSource));
  assert.equal(thread.kind, 'thread');
  assert.equal(thread.status, 'open');
  assert.match(thread.label, /1/);
  assert.equal(thread.children.length, 1);
  assert.equal(thread.children[0].kind, 'message');
  assert.equal(thread.children[0].children[0].messageId, 'c2');
});

test('shows orphan threads and resolved state without changing the model', () => {
  const source = `<!-- @thread t2 status="resolved" -->
<!-- @comment c3 thread="t2"
Unanchored note
-->`;
  const model = parseComments(source);
  const [thread] = buildCommentTree(model);
  assert.equal(thread.status, 'resolved');
  assert.equal(thread.orphan, true);
  assert.equal(commentTreeContextValue(thread), 'orphanThread');
  assert.match(thread.description, /unanchored|orphan/i);
  assert.equal(model.diagnostics.length, 0);
});

test('surfaces Core diagnostics and leaves duplicate IDs represented safely', () => {
  const source = `<!-- @thread t3 status="open" -->
<!-- @thread t3 status="resolved" -->
<!-- @comment c4 thread="t3"
Body
-->`;
  const model = parseComments(source);
  const tree = buildCommentTree(model);
  assert.ok(model.diagnostics.length > 0);
  assert.equal(tree[0].kind, 'diagnostics');
  assert.equal(tree[0].children.length, model.diagnostics.length);
});

test('returns an empty tree for a document without comments', () => {
  assert.deepEqual(buildCommentTree(parseComments('# No comments')), []);
});

test('provides parents for nested Tree View reveal and keeps full comment bodies available', () => {
  const body = `First line of a comment that exceeds the visible row label.\n${'More detail. '.repeat(12)}`;
  const source = `<!-- @anchor t1 -->target<!-- @end t1 -->\n<!-- @thread t1 -->\n<!-- @comment c1 thread=t1\n${body}\n-->`;
  const roots = buildCommentTree(parseComments(source));
  const parentMap = buildCommentParentMap(roots);
  const message = roots[0].children[0];
  assert.equal(parentMap.get(message.id), roots[0]);
  assert.equal(roots[0].fullText, undefined);
  assert.equal(message.fullText, body);
  assert.match(message.label, /…$/);
  assert.notEqual(message.fullText, message.label);
  assert.equal(commentTreeTooltip(message), `${message.label}\n\n${body}`);
});
