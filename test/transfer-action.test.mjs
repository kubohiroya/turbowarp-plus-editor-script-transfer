// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {transferAction} from '../dist/transfer-action.js';

test('menu results only reach the pending operation and preserve the previous event shape', () => {
    const attributes = new Map();
    const seen = [];
    const pane = {
        getAttribute: key => attributes.get(key) ?? null,
        ownerDocument: {defaultView: {CustomEvent}},
        dispatchEvent: event => seen.push(event.detail)
    };
    assert.equal(transferAction(pane), undefined);
    attributes.set('data-tw-layout-practice', 'cut-4');
    transferAction(pane).notify('cut', ['a']);
    assert.deepEqual(seen.pop(), {action: 'cut', ids: ['a']});
    attributes.set('data-tw-layout-practice', 'opaque');
    attributes.set('data-tw-layout-action', 'copyBelow');
    attributes.set('data-tw-layout-request', '5');
    const old = transferAction(pane);
    old.notify('copyWhole', ['a']);
    attributes.set('data-tw-layout-request', '6');
    old.notify('copyBelow', ['a']);
    assert.equal(seen.length, 0);
    transferAction(pane).notify('copyBelow', ['a', 'b']);
    assert.deepEqual(seen.pop(), {requestId: '6', action: 'copyBelow', ids: ['a', 'b']});
});
