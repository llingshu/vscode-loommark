import test from 'node:test';
import assert from 'node:assert/strict';
import { isWebviewMessage } from '../src/protocol.ts';

test('accepts a current-source selection response for a comment target', () => {
  assert.equal(isWebviewMessage({ type: 'commentSelection', requestId: 1, from: 3, to: 8, source: '0123456789' }), true);
});

test('rejects invalid or out-of-source selection offsets', () => {
  for (const candidate of [
    { requestId: 1, from: -1, to: 2, source: 'abc' },
    { requestId: 1, from: 3, to: 2, source: 'abc' },
    { requestId: 1, from: 1.5, to: 3, source: 'abc' },
    { requestId: 1, from: 3, to: 9, source: 'abc' },
    { requestId: 0, from: 1, to: 2, source: 'abc' },
    { requestId: 1, from: 1, to: 2, source: 12 },
  ]) {
    assert.equal(isWebviewMessage({ type: 'commentSelection', ...candidate }), false);
  }
});

test('accepts an open-comment event only with a non-empty thread ID', () => {
  assert.equal(isWebviewMessage({ type: 'commentOpen', threadId: 't1' }), true);
  assert.equal(isWebviewMessage({ type: 'commentOpen', threadId: ' ' }), false);
  assert.equal(isWebviewMessage({ type: 'commentOpen', threadId: '' }), false);
});

test('accepts only valid sidebar selection requests', () => {
  assert.equal(isWebviewMessage({ type: 'sidebarSelectionRequest', requestId: 1 }), true);
  assert.equal(isWebviewMessage({ type: 'sidebarSelectionRequest', requestId: 0 }), false);
  assert.equal(isWebviewMessage({ type: 'sidebarSelectionRequest', requestId: '1' }), false);
  assert.equal(isWebviewMessage({ type: 'openDiscussionView' }), true);
  assert.equal(isWebviewMessage({ type: 'openOutlineView' }), true);
  assert.equal(isWebviewMessage({ type: 'openDiscussionComposer' }), true);
});

test('accepts edits with steps and refuses malformed ones', () => {
  const edit = (steps) => ({ type: 'edit', text: 'a', baseRevision: 1, clientRevision: 1, steps });
  assert.equal(isWebviewMessage(edit([{ text: 'a' }, { command: 'undo', text: '' }, { command: 'redo' }])), true);
  assert.equal(isWebviewMessage(edit([{}])), false);
  assert.equal(isWebviewMessage(edit([{ command: 'workbench.action.quit' }])), false);
});
