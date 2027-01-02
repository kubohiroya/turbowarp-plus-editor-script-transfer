// SPDX-License-Identifier: MPL-2.0

import test from 'node:test';
import assert from 'node:assert/strict';
import {blockMenuLabels, markCoreMenuItems} from '../dist/menu.js';
import {attachScriptTransfer, finalizeTransferMenu} from '../dist/index.js';

const blockly = {ADD_COMMENT: 'コメントを追加', DELETE_BLOCK: 'ブロックを削除', DELETE_X_BLOCKS: '%1 個のブロックを削除',
    EDIT_PROCEDURE: '編集', DUPLICATE: '複製', SHOW_PROCEDURE_DEFINITION: '定義へ移動', HELP: 'ヘルプ'};
const addonMessages = {'editor-devtools/make-space': 'スペースを確保', 'editor-devtools/copy-all': 'すべてコピー',
    'editor-devtools/copy-block': 'ブロックをコピー', 'editor-devtools/cut-block': 'ブロックを切り取り',
    'editor-devtools/swap': 'スプライト内の{var}を一括切り替え', 'editor-devtools/lists': 'リスト',
    'block-switching/operator_subtract': '−', 'block-switching/operator_multiply': '×',
    'blocks2image/export_selected_to_SVG': 'ブロックをSVGとして出力'};
const item = (text, extra = {}) => ({text, enabled: true, callback () {}, ...extra});
const middle = {top: false, last: false};
// The order a block menu reaches the GUI in: Blockly, this package, other packages, then editor-devtools.
const blockMenu = (core, place = middle, extra = []) => {
    const items = core.map(text => item(text));
    markCoreMenuItems(items, blockly);
    return [...items,
        item('このスクリプトをファイルに保存…', {_twPlusMenuRole: 'saveScript'}),
        item('このスクリプトをコピー', {_twPlusMenuRole: 'copyScript', _twPlusMenuLabels: blockMenuLabels('ja'),
            _twPlusMenuBlock: place}),
        ...extra,
        item('スペースを確保', {separator: true}), item('すべてコピー'), item('ブロックをコピー'), item('ブロックを切り取り')];
};
const shown = items => items.map(({text, separator}) => separator ? `--- ${text}` : text);

const child = (items, label) => items.find(entry => entry.text === label).twPlusSubmenu;

test('a block in the middle of a script groups this block, from here down, and this script', () => {
    const items = finalizeTransferMenu(blockMenu(['複製', 'コメントを追加', '3 個のブロックを削除']), {addonMessages});
    assert.deepEqual(shown(items), [
        'ブロックを切り取り', 'ブロックをコピー', 'コメントを追加', '--- ここから下', 'スクリプト全体'
    ]);
    assert.deepEqual(shown(child(items, 'ここから下')), ['コピー', '複製']);
    assert.deepEqual(shown(child(items, 'スクリプト全体')), ['コピー', 'ファイルに保存…', '--- 下を空けて整列']);
    assert.deepEqual(items.map(entry => entry.twPlusMenuIcon), ['cut', 'copy', 'addComment', 'below', 'script']);
});

test('cutting this block replaces deleting it, which stays only without the cut', () => {
    const menu = blockMenu(['ブロックを削除']).filter(entry => entry.text !== 'ブロックを切り取り');
    assert.equal(shown(finalizeTransferMenu(menu, {addonMessages})).at(-1), '--- ブロックを削除');
});

test('from the top of a script, from here down is the script', () => {
    const items = finalizeTransferMenu(blockMenu(['複製', 'ブロックを削除'], {top: true, last: false}), {addonMessages});
    assert.deepEqual(shown(items), ['ブロックを切り取り', 'ブロックをコピー', '--- スクリプト全体']);
    assert.deepEqual(shown(child(items, 'スクリプト全体')), ['コピー', '複製', 'ファイルに保存…', '--- 下を空けて整列']);
});

test('a locked hat or inner block cannot be cut, but can still be copied', () => {
    for (const top of [true, false]) {
        const raw = blockMenu(['ブロックを削除'], {top, last: false, canCut: () => false});
        raw.find(entry => entry.text === 'ブロックを切り取り').callback = () => assert.fail('cut a locked block');
        const items = finalizeTransferMenu(raw, {addonMessages});
        const cut = items.find(entry => entry.text === 'ブロックを切り取り');
        assert.equal(cut.enabled, false);
        cut.callback();
        assert.equal(items.find(entry => entry.text === 'ブロックをコピー').enabled, true);
        assert.equal(child(items, 'スクリプト全体')[0].enabled, true);
        assert.ok(!items.some(entry => entry.text === 'ブロックを削除'));
    }
});

test('cut rechecks the lock at invocation and respects the original enabled state after unlock', () => {
    let locked = false;
    let cuts = 0;
    const open = (enabled = true) => {
        const raw = blockMenu([], {...middle, canCut: () => !locked});
        const cut = raw.find(entry => entry.text === 'ブロックを切り取り');
        cut.enabled = enabled;
        cut.callback = () => { cuts++; };
        return finalizeTransferMenu(raw, {addonMessages})[0];
    };
    const stale = open();
    locked = true;
    stale.callback();
    assert.equal(cuts, 0);
    assert.equal(open().enabled, false);
    locked = false;
    assert.equal(open(false).enabled, false);
    const cut = open();
    assert.equal(cut.enabled, true);
    cut.callback();
    assert.equal(cuts, 1);
});

test('cut trims only the clipboard and asks Blockly to heal the intact stack in one undo group', t => {
    const workspace = {};
    const document = {defaultView: {addEventListener () {}, removeEventListener () {}}, addEventListener () {}, removeEventListener () {}};
    const steps = [];
    const ScratchBlocks = {
        BlockSvg: {prototype: {showContextMenu_ () { return ScratchBlocks.ContextMenu.show(null, []); }}},
        WorkspaceSvg: {prototype: {showContextMenu_ () {}}},
        ContextMenu: {show (event, items) {
            items.push(item('ブロックを切り取り', {callback: () => assert.fail('used the add-on cut')}));
            return finalizeTransferMenu(items, {addonMessages})[0];
        }},
        copy_ (block) {
            this.clipboardSource_ = workspace;
            this.clipboardXml_ = {id: block.id, next: block.getNextBlock().id};
        },
        Xml: {deleteNext (xml) { delete xml.next; }},
        Events: {getGroup: () => 'outer', setGroup (group) { steps.push(group); }}
    };
    const below = {id: 'below'};
    const block = {
        id: 'middle', workspace, isShadow: () => false, isDeletable: () => true,
        getParent: () => ({id: 'hat'}), getNextBlock: () => below,
        dispose (heal) {
            assert.deepEqual(ScratchBlocks.clipboardXml_, {id: 'middle'});
            assert.equal(this.getNextBlock(), below);
            assert.equal(heal, true);
            steps.push('dispose');
        }
    };
    const vm = {editingTarget: {blocks: {getBlock: () => block}}};
    const transfer = attachScriptTransfer({vm, workspace, ScratchBlocks, document, locale: 'ja',
        projectTransfer: {async read () { return null; }}});
    t.after(() => transfer.dispose());
    const cut = ScratchBlocks.BlockSvg.prototype.showContextMenu_.call(block);
    assert.equal(cut.text, 'ブロックを切り取り');
    cut.callback();
    assert.deepEqual(steps, [true, 'dispose', 'outer']);
});

test('at the end of a script, from here down is this block', () => {
    const extra = [item('ブロックをSVGとして出力', {separator: true})];
    const items = finalizeTransferMenu(blockMenu(['複製'], {top: false, last: true}, extra), {addonMessages});
    assert.deepEqual(shown(items).slice(0, 4),
        ['ブロックを切り取り', 'ブロックをコピー', 'ブロックを複製', 'ブロックをSVG画像で保存']);
    assert.ok(!shown(items).some(text => text.includes('ここから下')));
});

test('other blocks to switch to become one submenu of this block', () => {
    const extra = [item('−', {separator: true}), item('×')];
    const items = finalizeTransferMenu(blockMenu(['コメントを追加'], middle, extra), {addonMessages});
    const switching = items.find(entry => entry.twPlusSubmenu);
    assert.equal(switching.text, 'ブロックを切り替え');
    assert.deepEqual(shown(switching.twPlusSubmenu), ['−', '×']);
    assert.deepEqual(shown(items).slice(0, 4),
        ['ブロックを切り取り', 'ブロックをコピー', 'ブロックを切り替え', 'コメントを追加']);
});

test('the arguments of a function to switch to become a submenu by their names', () => {
    const extra = [item('x', {separator: true}), item('y')];
    const items = finalizeTransferMenu(blockMenu([], {top: false, last: true, type: 'argument_reporter_string_number'}, extra),
        {addonMessages});
    assert.deepEqual(shown(items.find(entry => entry.twPlusSubmenu).twPlusSubmenu), ['x', 'y']);
});

test('direct actions precede ranges and the host split pane replaces the native definition', () => {
    const extra = [item('この関数を表示', {_twPlusMenuRole: 'showFunction'})];
    const items = finalizeTransferMenu(blockMenu(['定義へ移動', '編集', 'ヘルプ'], middle, extra), {addonMessages});
    assert.deepEqual(shown(items).slice(-4), ['--- 定義を分割ペインで開く', '関数を編集…', '--- ここから下', 'スクリプト全体']);
    assert.equal(items.find(entry => entry.text === '定義を分割ペインで開く'), extra[0]);
    assert.ok(!shown(items).some(label => label.includes('関数の定義を表示')));
    assert.ok(shown(items).includes('ブロックのヘルプ'));
});

test('direct navigation, relationship lists and selected deletion stay at the root', () => {
    const role = (_twPlusMenuRole, text, extra = {}) => item(text, {_twPlusMenuRole, ...extra});
    const choices = [item('1'), item('2')];
    const jump = role('scriptRelations', 'ジャンプ', {twPlusMenuIcon: 'locate', twPlusSubmenu: choices});
    const links = role('scriptRelations', '一覧', {twPlusMenuIcon: 'calls', twPlusSubmenu: choices});
    const extra = [
        role('deleteSelection', '選択した2本を削除'), role('breakpoint', 'ブレークポイントを設定'),
        role('fold', 'fold'), role('scriptEditor', 'edit'), role('lock', 'lock'),
        links, role('scriptRelations', 'graph'), jump, role('unknown', 'アドオン')
    ];
    const items = finalizeTransferMenu(blockMenu([], middle, extra), {addonMessages});
    assert.deepEqual(shown(items), ['ブロックを切り取り', 'ブロックをコピー', 'ブレークポイントを設定',
        '--- ジャンプ', '--- ここから下', 'スクリプト全体', '--- 一覧', '--- アドオン', '--- 選択した2本を削除']);
    assert.deepEqual(shown(child(items, 'スクリプト全体')), ['コピー', 'ファイルに保存…', '--- 下を空けて整列',
        '折りたたむ', '変更をロック', '--- 分割ペインで編集', '呼び出し関係を開く']);
    assert.equal(child(items, '一覧'), choices);
    assert.equal(child(items, 'ジャンプ'), choices);
});

test('nested commands preserve callbacks, disabled states, and the reverse fold and lock actions', () => {
    let copied = '';
    const raw = blockMenu([], middle, [
        item('lock', {_twPlusMenuRole: 'lock', twPlusMenuIcon: 'unlock', enabled: false}),
        item('fold', {_twPlusMenuRole: 'fold', twPlusMenuIcon: 'expand'})
    ]);
    raw.find(entry => entry.text === 'すべてコピー').callback = () => { copied = 'below'; };
    raw.find(entry => entry._twPlusMenuRole === 'copyScript').callback = () => { copied = 'script'; };
    const items = finalizeTransferMenu(raw, {addonMessages});
    const script = child(items, 'スクリプト全体');
    assert.deepEqual(shown(script).slice(-2), ['折りたたみを解除', 'ロックを解除']);
    assert.equal(script.at(-1).enabled, false);
    child(items, 'ここから下')[0].callback();
    assert.equal(copied, 'below');
    script[0].callback();
    assert.equal(copied, 'script');
});

test('variables to switch to and the sprite-wide replacement form the variable group', () => {
    const extra = [item('スプライト内のリストを一括切り替え', {separator: true}),
        item('スコア', {_twPlusMenuRole: 'switchVariableChoice', _twPlusMenuKind: 'list'}),
        item('残り時間', {_twPlusMenuRole: 'switchVariableChoice', _twPlusMenuKind: 'list'})];
    const items = finalizeTransferMenu(blockMenu([], {top: true, last: true}, extra), {addonMessages});
    assert.deepEqual(shown(items).slice(2, 4), ['--- このリストを切り替え', 'このリストをスプライト内で一括置き換え…']);
    assert.deepEqual(shown(child(items, 'このリストを切り替え')), ['スコア', '残り時間']);
});

test('items no package names keep their order after the known groups', () => {
    const extra = [item('PNG として保存', {separator: true}), item('別の項目', {separator: true})];
    assert.deepEqual(shown(finalizeTransferMenu(blockMenu([], middle, extra), {addonMessages})).slice(-2),
        ['--- PNG として保存', '別の項目']);
});

test('without the GUI addon strings, editor-devtools items keep their labels after the known groups', () => {
    const items = finalizeTransferMenu(blockMenu(['ブロックを削除']));
    assert.deepEqual(shown(items).slice(-5),
        ['--- スペースを確保', 'すべてコピー', 'ブロックをコピー', 'ブロックを切り取り', '--- ブロックを削除']);
});

test('English labels name what each item acts on', () => {
    const labels = blockMenuLabels('en');
    const raw = blockMenu(['複製']);
    raw.find(entry => entry._twPlusMenuLabels)._twPlusMenuLabels = labels;
    const items = finalizeTransferMenu(raw, {addonMessages});
    assert.deepEqual(shown(child(items, 'From Here Down')), ['Copy', 'Duplicate']);
    assert.deepEqual(shown(child(items, 'Entire Script')), ['Copy', 'Save to File…', '--- Leave Space Below']);
    assert.equal(labels.showDefinition, 'Show Function Definition');
});

test('a workspace menu keeps its order and the host paste replaces the addon one of the same name', () => {
    const items = [item('整理する'), item('貼り付け'), item('ファイルから読み込み…'), item('貼り付け', {_twPlusTransfer: true})];
    assert.deepEqual(shown(finalizeTransferMenu(items, {addonMessages})), ['整理する', 'ファイルから読み込み…', '貼り付け']);
});

test('a practice hook observes the add-on copy only in From Here Down', () => {
    const events = [];
    const menu = blockMenu(['複製'], {...middle, copyBelow (perform) {
        events.push('before');
        perform();
        events.push('after');
    }});
    menu.find(entry => entry.text === 'すべてコピー').callback = () => events.push('copied');
    const items = finalizeTransferMenu(menu, {addonMessages});
    child(items, 'スクリプト全体').find(entry => entry.text === 'コピー').callback();
    assert.deepEqual(events, []);
    child(items, 'ここから下').find(entry => entry.text === 'コピー').callback();
    assert.deepEqual(events, ['before', 'copied', 'after']);
});

test('locked copy leaves the live stack intact, strips lock flags and observes only the current wait', t => {
    const events = [];
    let token = 'copyLocked-1';
    const document = {defaultView: {addEventListener () {}, removeEventListener () {}, CustomEvent}, addEventListener () {}, removeEventListener () {}};
    const pane = {ownerDocument: document, getAttribute: key => key === 'data-tw-layout-practice' ? token : null,
        dispatchEvent: event => events.push(event.detail)};
    const workspace = {};
    const removed = [];
    const node = {removeAttribute: name => removed.push(name)};
    const ScratchBlocks = {
        BlockSvg: {prototype: {showContextMenu_ (event) {return ScratchBlocks.ContextMenu.show(event, []);}}},
        WorkspaceSvg: {prototype: {showContextMenu_ () {}}},
        ContextMenu: {show (event, items) {
            items.push(item('ブロックをコピー', {callback: () => assert.fail('used Ctrl+C')}));
            return finalizeTransferMenu(items, {addonMessages})[0];
        }},
        copy_ (block) {
            this.clipboardSource_ = workspace;
            this.clipboardXml_ = {...node, id: block.id, next: 'call', querySelectorAll: () => [node]};
        },
        Xml: {deleteNext (xml) {delete xml.next;}},
        Events: {}
    };
    const block = {id: 'position', workspace, isShadow: () => false, isDeletable: () => false,
        getParent: () => ({id: 'key'}), getNextBlock: () => ({id: 'call'}), dispose: () => assert.fail('cut')};
    const hat = {...block, id: 'key', getParent: () => null, getNextBlock: () => block};
    hat.getRootBlock = block.getRootBlock = () => hat;
    workspace.getBlockById = id => id === 'position' ? block : null;
    const vm = {editingTarget: {blocks: {getBlock: () => block}}};
    const transfer = attachScriptTransfer({vm, workspace, ScratchBlocks, document, locale: 'ja',
        projectTransfer: {async read () {return null;}}});
    t.after(() => transfer.dispose());
    workspace.getInjectionDiv = () => pane;
    const copy = ScratchBlocks.BlockSvg.prototype.showContextMenu_.call(hat,
        {target: {closest: () => ({getAttribute: () => 'position'})}});
    copy.callback();
    assert.deepEqual(removed, ['deletable', 'movable', 'editable', 'deletable', 'movable', 'editable']);
    assert.equal(ScratchBlocks.clipboardXml_.id, 'position');
    assert.equal(ScratchBlocks.clipboardXml_.next, undefined);
    assert.equal(block.getNextBlock().id, 'call');
    token = 'copyLocked-2';
    copy.callback();
    assert.deepEqual(events, [{action: 'copyLocked', ids: ['position']}]);
});
