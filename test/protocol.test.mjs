import test from 'node:test';
import assert from 'node:assert/strict';
import { isWebviewMessage } from '../src/protocol.ts';

test('accepts CodeMirror selection offsets for a comment target', () => {
  assert.equal(isWebviewMessage({ type: 'commentSelectionChanged', from: 3, to: 8 }), true);
});

test('rejects invalid CodeMirror selection offsets', () => {
  for (const [from, to] of [[-1, 2], [3, 2], [1.5, 3], [Number.MAX_SAFE_INTEGER + 1, 4]]) {
    assert.equal(isWebviewMessage({ type: 'commentSelectionChanged', from, to }), false);
  }
});

test('accepts an open-comment event only with a non-empty thread ID', () => {
  assert.equal(isWebviewMessage({ type: 'commentOpen', threadId: 't1' }), true);
  assert.equal(isWebviewMessage({ type: 'commentOpen', threadId: ' ' }), false);
  assert.equal(isWebviewMessage({ type: 'commentOpen', threadId: '' }), false);
});
