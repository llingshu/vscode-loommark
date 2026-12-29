import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '@codemirror/state';
import { historyCommandOf, installHistoryKeys, StepHistory } from '../webview/undo.ts';

const key = (keyCode, modifiers = {}) => ({ keyCode, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...modifiers });
const Z = 90, Y = 89;

/** An editor whose sent steps are run by a model of VS Code's own undo history. */
function editor(initial = '') {
  const history = new StepHistory();
  const past = [], future = [];
  const vscode = { text: initial,
    edit(text) { if (text === vscode.text) return; past.push(vscode.text); future.length = 0; vscode.text = text; },
    undo() { if (past.length) { future.push(vscode.text); vscode.text = past.pop(); } },
    redo() { if (future.length) { past.push(vscode.text); vscode.text = future.pop(); } } };
  const e = {
    history, vscode, host: undefined,
    state: EditorState.create({ doc: initial }),
    dispatch(spec) {
      const transaction = e.state.update(spec);
      const update = { docChanged: transaction.docChanged, changes: transaction.changes, startState: e.state, state: transaction.state };
      e.state = transaction.state;
      history.record(update, e.host);
    },
    get text() { return e.state.doc.toString(); },
    insert(text, at = e.state.doc.length) { e.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + text.length } }); },
    remove(length) { const to = e.state.doc.length; e.dispatch({ changes: { from: to - length, to } }); },
    /** What the debounced sync does: hands the steps to VS Code. */
    send() {
      const steps = history.take(e.state.doc);
      for (const step of steps) { if (step.command) vscode[step.command](); else vscode.edit(step.text); }
      return steps;
    },
    type(text) { e.insert(text); e.send(); },
    /** A change that starts in VS Code: its text replaces the editor's. */
    fromHost(kind, change) {
      change();
      e.host = kind;
      e.dispatch({ changes: { from: 0, to: e.state.doc.length, insert: vscode.text } });
      e.host = undefined;
    },
    run: (command) => history.run(command, e),
  };
  return e;
}

test('recognises the undo and redo keys of each platform', () => {
  const ctrl = { ctrlKey: true }, meta = { metaKey: true };
  assert.equal(historyCommandOf(key(Z, ctrl), false), 'undo');
  assert.equal(historyCommandOf(key(Y, ctrl), false), 'redo');
  assert.equal(historyCommandOf(key(Z, { ...ctrl, shiftKey: true }), false), 'redo');
  assert.equal(historyCommandOf(key(Z, meta), true), 'undo');
  assert.equal(historyCommandOf(key(Z, { ...meta, shiftKey: true }), true), 'redo');
  assert.equal(historyCommandOf(key(Y, meta), true), undefined);
  assert.equal(historyCommandOf(key(Z, ctrl), true), undefined);
  assert.equal(historyCommandOf(key(Z), false), undefined);
  assert.equal(historyCommandOf(key(Z, { ...ctrl, altKey: true }), false), undefined, 'AltGr+Z types a letter');
});

test('undo shows at once and asks VS Code for the same step, not for a new edit', () => {
  const e = editor();
  e.type('one '); e.type('two ');
  assert.equal(e.run('undo'), true);
  assert.equal(e.text, 'one ');
  assert.deepEqual(e.send(), [{ command: 'undo', text: 'one ' }]);
  assert.equal(e.vscode.text, 'one ');
  assert.equal(e.run('redo'), true);
  e.send();
  assert.equal(e.text, 'one two ');
  assert.equal(e.vscode.text, 'one two ');
  assert.equal(e.state.selection.main.head, 8);
});

test('typing not sent yet becomes a step before the undo that takes it back', () => {
  const e = editor();
  e.type('one ');
  e.insert('two');
  e.run('undo');
  assert.deepEqual(e.send(), [{ text: 'one two' }, { command: 'undo', text: 'one ' }]);
  assert.equal(e.vscode.text, 'one ');
});

test('text typed and deleted again is no step, as VS Code never sees it', () => {
  const e = editor();
  e.type('one ');
  e.insert('x'); e.remove(1);
  assert.deepEqual(e.send(), []);
  e.run('undo');
  assert.equal(e.text, '');
});

test('undo from the menu and by key move through the same steps', () => {
  const e = editor();
  for (const word of ['one ', 'two ', 'three ', 'four ']) e.type(word);
  const byKey = (command) => { e.run(command); e.send(); };
  const byMenu = (command) => e.fromHost(command, () => e.vscode[command]());
  for (const [act, command, want] of [
    [byKey, 'undo', 'one two three '], [byMenu, 'undo', 'one two '], [byKey, 'undo', 'one '],
    [byMenu, 'redo', 'one two '], [byKey, 'redo', 'one two three '], [byMenu, 'undo', 'one two '],
  ]) {
    act(command);
    assert.equal(e.text, want);
    assert.equal(e.vscode.text, want);
  }
});

test('a change from outside is a step, as it is in VS Code', () => {
  const e = editor();
  e.type('mine');
  e.fromHost('edit', () => e.vscode.edit('outside mine'));
  for (const want of ['mine', '']) {
    e.run('undo'); e.send();
    assert.equal(e.text, want);
    assert.equal(e.vscode.text, want);
  }
});

test('steps only VS Code knows are left to it', () => {
  const e = editor('old');
  assert.equal(e.run('undo'), false, 'nothing to send along: ask VS Code on its own');
  e.type(' new');
  e.run('undo');
  assert.equal(e.run('undo'), true);
  assert.deepEqual(e.send(), [{ command: 'undo', text: 'old' }, { command: 'undo' }]);
});

test('when VS Code undoes something else, the known steps are dropped', () => {
  const e = editor();
  e.type('one ');
  e.fromHost('undo', () => { e.vscode.text = 'other'; });
  assert.equal(e.text, 'other');
  assert.equal(e.run('undo'), false);
  assert.equal(e.text, 'other');
});

function keys(run) {
  const listeners = { true: [], false: [] };
  const executed = [];
  const document = { addEventListener: (_, added, capture = false) => listeners[capture].push(added), execCommand: (command) => executed.push(command) };
  const content = { isContentEditable: true };
  installHistoryKeys({ document, mac: false, run, isDocumentEditor: (target) => target === content });
  const press = (target, keyCode) => {
    const event = { ...key(keyCode, { ctrlKey: true }), target, defaultPrevented: false, stopped: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } };
    for (const listener of listeners.true) listener(event);
    if (!event.stopped) for (const listener of listeners.false) listener(event);
    return event.stopped;
  };
  return { press, content, executed };
}

test('undo in the text or with a button focused runs in the document and never reaches VS Code as a key', () => {
  const ran = [];
  const { press, content, executed } = keys((command) => { ran.push(command); return true; });
  assert.equal(press(content, Z), true);
  assert.equal(press({ isContentEditable: false, matches: () => false }, Y), true);
  assert.deepEqual(ran, ['undo', 'redo']);
  assert.deepEqual(executed, []);
});

test('without a document editor the key stays with VS Code', () => {
  const { press, content } = keys(() => false);
  assert.equal(press(content, Z), false);
});

test('a table cell or search field undoes its own text', () => {
  const { press, executed } = keys(() => assert.fail('not the document'));
  assert.equal(press({ isContentEditable: true }, Z), true);
  assert.deepEqual(executed, ['undo']);
});
