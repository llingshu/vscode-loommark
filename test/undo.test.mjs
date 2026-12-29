import test from 'node:test';
import assert from 'node:assert/strict';
import { history, historyKeymap, undo, undoDepth } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { historyCommandOf, hostChangeHistory, installHistoryKeys } from '../webview/undo.ts';

const key = (keyCode, modifiers = {}) => ({ keyCode, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...modifiers });
const Z = 90, Y = 89;

/** An editor state holder with the undo history the Core editor has. */
function view(hostChange = () => undefined) {
  const editor = {
    state: EditorState.create({ doc: '', extensions: [history({ newGroupDelay: 0 }), hostChangeHistory(hostChange)] }),
    dispatch(transaction) { editor.state = transaction.state; },
    insert(text, at = editor.state.doc.length) { editor.dispatch(editor.state.update({ changes: { from: at, insert: text } })); },
    get text() { return editor.state.doc.toString(); },
  };
  return editor;
}

/** Presses a key: CodeMirror first when `target` is its text, then the installed listener. */
function setup(editor) {
  let listener;
  const executed = [];
  const document = { addEventListener: (_, added) => { listener = added; }, execCommand: (command) => executed.push(command) };
  const content = { isContentEditable: true };
  installHistoryKeys({ document, mac: false, getView: () => editor, isDocumentEditor: (target) => target === content });
  const press = (target, keyCode, modifiers = { ctrlKey: true }) => {
    const event = { ...key(keyCode, modifiers), target, defaultPrevented: false, reachesVsCode: true,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.reachesVsCode = false; } };
    if (target === content && keyCode === Z) {
      historyKeymap.find((binding) => binding.key === 'Mod-z').run(editor);
      event.preventDefault();
    }
    listener(event);
    return event.reachesVsCode;
  };
  return { press, content, executed };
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

test('an undo the editor handled does not reach VS Code, down to and past the first edit', () => {
  const editor = view();
  editor.insert('one '); editor.insert('two ');
  const { press, content } = setup(editor);
  for (const want of ['one ', '', '']) {
    assert.equal(press(content, Z), false);
    assert.equal(editor.text, want);
  }
});

test('an editor without a history of its own leaves the key to VS Code', () => {
  const { press, content } = setup(view());
  assert.equal(press(content, Z), true);
});

test('with a button focused, undo and redo still run in the editor and only there', () => {
  const editor = view();
  editor.insert('one ');
  const { press } = setup(editor);
  const button = { isContentEditable: false, matches: () => false };
  assert.equal(press(button, Z), false);
  assert.equal(editor.text, '');
  assert.equal(press(button, Y), false);
  assert.equal(editor.text, 'one ');
});

test('a table cell or search field undoes its own text', () => {
  const editor = view();
  editor.insert('one ');
  const { press, executed } = setup(editor);
  assert.equal(press({ isContentEditable: true }, Z), false);
  assert.deepEqual(executed, ['undo']);
  assert.equal(editor.text, 'one ');
});

test('undo does not take back text another program wrote', () => {
  let change;
  const editor = view(() => change);
  editor.insert('mine');
  change = { undoable: false }; editor.insert('outside ', 0); change = undefined;
  undo(editor);
  assert.equal(editor.text, 'outside ');
  assert.equal(undoDepth(editor.state), 0);
});

test('a comment edit from the comments view is one undo step of its own', () => {
  let change;
  const editor = view(() => change);
  editor.insert('mine');
  change = { undoable: true }; editor.insert(' comment'); change = undefined;
  undo(editor);
  assert.equal(editor.text, 'mine');
});
