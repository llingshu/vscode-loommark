import test from 'node:test';
import assert from 'node:assert/strict';
import { EditQueue } from '../src/edit-queue.ts';

const edit = (clientRevision, text, baseRevision = 5) => ({ clientRevision, text, baseRevision, steps: [{ text }] });
function queue() {
  const sent = [];
  return { sent, edits: new EditQueue((next) => sent.push(next)) };
}

test('an edit made before the acknowledgement waits and leaves with the new document revision', () => {
  const { sent, edits } = queue();
  edits.submit(edit(1, 'a'));
  edits.submit(edit(2, 'ab'));
  assert.deepEqual(sent, [edit(1, 'a')]);
  assert.deepEqual(edits.acknowledge({ clientRevision: 1, documentRevision: 6, text: 'a' }, 'ab'), { settled: [1], baseRevision: 6 });
  assert.deepEqual(sent.slice(1), [edit(2, 'ab', 6)]);
});

test('waiting edits leave as one that keeps every step, and its acknowledgement settles them all', () => {
  const { sent, edits } = queue();
  for (const [revision, text] of [[1, 'a'], [2, 'ab'], [3, 'abc']]) edits.submit(edit(revision, text));
  edits.acknowledge({ clientRevision: 1, documentRevision: 6, text: 'a' }, 'abc');
  assert.deepEqual(sent.map(({ clientRevision }) => clientRevision), [1, 3]);
  assert.deepEqual(sent[1].steps, [{ text: 'ab' }, { text: 'abc' }]);
  assert.deepEqual(edits.acknowledge({ clientRevision: 3, documentRevision: 7, text: 'abc' }, 'abc').settled, [2, 3]);
});

test('newer typing keeps the old base when the document changed under the acknowledged edit', () => {
  const { sent, edits } = queue();
  edits.submit(edit(1, 'a'));
  edits.submit(edit(2, 'ab'));
  const ack = { clientRevision: 1, documentRevision: 7, text: 'outside\na' };
  assert.equal(edits.acknowledge(ack, 'ab').baseRevision, 5, 'the host must be able to refuse the next edit');
  assert.equal(sent[1].baseRevision, 5);
});

test('an editor without newer typing takes the changed document and its revision', () => {
  const { edits } = queue();
  edits.submit(edit(1, 'a'));
  assert.equal(edits.acknowledge({ clientRevision: 1, documentRevision: 7, text: 'outside\na' }, 'a').baseRevision, 7);
});

test('a refused or unanswered edit does not hold back later ones, nor gain a newer base', () => {
  const { sent, edits } = queue();
  edits.submit(edit(1, 'a'));
  edits.submit(edit(2, 'ab'));
  edits.release(1);
  assert.deepEqual(sent[1], edit(2, 'ab'));
  edits.release(1);
  assert.equal(sent.length, 2);
  assert.deepEqual(edits.acknowledge({ clientRevision: 2, documentRevision: 6, text: 'ab' }, 'ab').settled, [1, 2]);
});

test('after a refused edit the next one carries its text, not an undo that counted on the refused one', () => {
  const { sent, edits } = queue();
  edits.submit(edit(1, 'ab'));
  edits.submit({ ...edit(2, 'a'), steps: [{ command: 'undo', text: 'a' }] });
  edits.release(1);
  assert.deepEqual(sent[1].steps, [{ text: 'a' }]);
});

test("the result of VS Code's own undo does not count as another program's change", () => {
  for (const [foreign, base] of [[false, 6], [true, 5]]) {
    const { edits } = queue();
    edits.submit({ ...edit(-1, 'ab'), steps: [{ command: 'undo' }] });
    const ack = { clientRevision: -1, documentRevision: 6, text: 'a', foreign };
    assert.deepEqual(edits.acknowledge(ack, 'abc'), { settled: [-1], baseRevision: base });
  }
});
