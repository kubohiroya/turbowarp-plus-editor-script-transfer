// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import {attachScriptTransfer} from '../dist/index.js';

// A window and a document with just enough of the capture phase: window first, then document, each in
// registration order.
function page () {
    const node = () => {
        const list = [];
        return {list, alert () {},
            addEventListener (type, listener, capture) { if (type === 'keydown' && capture) list.push(listener); },
            removeEventListener (type, listener) { const i = list.indexOf(listener); if (i >= 0) list.splice(i, 1); }};
    };
    const document = node();
    document.defaultView = node();
    const press = (init, target = null) => {
        const event = {ctrlKey: true, ...init, target, prevented: false, stopped: false,
            preventDefault () { this.prevented = true; }, stopImmediatePropagation () { this.stopped = true; }};
        for (const listener of [...document.defaultView.list, ...document.list]) {
            if (event.stopped) break;
            listener(event);
        }
        return event;
    };
    return {document, press};
}
function attach (document) {
    const pasted = [];
    const workspace = {getMetrics: () => ({viewLeft: 0, viewTop: 0}), scale: 1};
    const ScratchBlocks = {BlockSvg: {prototype: {showContextMenu_ () {}}}, WorkspaceSvg: {prototype: {showContextMenu_ () {}}},
        ContextMenu: {show () {}}, Msg: {}, getMainWorkspace: () => workspace, onKeyDown_ (event) { pasted.push(event.key); }};
    const attached = attachScriptTransfer({vm: {editingTarget: {blocks: {getBlock: () => null}}}, workspace, ScratchBlocks,
        document, projectTransfer: {async read () { return null; }, async copy () {}}});
    return {attached, pasted};
}
const settle = () => new Promise(resolve => setTimeout(resolve));

for (const addonFirst of [true, false]) {
    test(`Ctrl+V never reaches the add-on that drags the pasted block (add-on registered ${addonFirst ? 'first' : 'last'})`, async () => {
        const {document, press} = page();
        const addon = [];
        const listen = () => document.addEventListener('keydown', event => addon.push(event.key), true);
        if (addonFirst) listen();
        const {attached, pasted} = attach(document);
        if (!addonFirst) listen();
        press({key: 'v'});
        await settle();
        assert.deepEqual(pasted, ['v']);
        assert.deepEqual(addon, []);
        // Other keys still pass, and nothing is taken after dispose.
        press({key: 'x'});
        attached.dispose();
        press({key: 'v'});
        await settle();
        assert.deepEqual(addon, ['x', 'v']);
        assert.deepEqual(pasted, ['v']);
    });
}

test('Ctrl+V in a text field or an open dialog is left alone', async () => {
    const {document, press} = page();
    const {attached, pasted} = attach(document);
    for (const name of ['input', 'dialog']) {
        const event = press({key: 'v'}, {closest: selector => selector.split(', ').includes(name) ? {} : null});
        assert.equal(event.prevented, false, name);
    }
    await settle();
    assert.deepEqual(pasted, []);
    attached.dispose();
});
