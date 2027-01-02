import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {serveEditorRuntime} from '@kubohiroya/turbowarp-plus-editor-test-runtime';

test('the product VM installs receipts from the host and commits one change only', async t => {
    const server = await serveEditorRuntime({script: fileURLToPath(new URL('./receipt-page.mjs', import.meta.url))});
    t.after(() => server.close());
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.goto(server.url);
    const result = await page.evaluate(async () => {
        const {vm} = await EditorRuntime.start(document.getElementById('workspace'), {project: {
            targets: [{isStage: true, name: 'Stage', variables: {}, lists: {}, broadcasts: {}, blocks: {},
                comments: {}, costumes: [], sounds: [], currentCostume: 0}],
            monitors: [], extensions: [], meta: {semver: '3.0.0'}
        }});
        const target = vm.editingTarget;
        const initial = typeof vm.shareBlocksToTargetWithReceipt;
        installReceipts(vm);
        const withoutParts = typeof vm.shareBlocksToTargetWithReceipt;
        const {sb3, newBlockIds} = EditorRuntime.vmModules;
        installReceipts(vm, {sb3, newBlockIds});
        const installed = vm.shareBlocksToTargetWithReceipt;
        installReceipts(vm, {sb3, newBlockIds});
        const existing = {shareBlocksToTargetWithReceipt: () => null};
        const prior = existing.shareBlocksToTargetWithReceipt;
        installReceipts(existing, {sb3, newBlockIds});

        const block = (id, parent, next) => ({id, opcode: 'looks_show', parent, next,
            topLevel: parent === null, shadow: false, fields: {}, inputs: {}, x: 0, y: 0});
        const input = [block('root', null, 'child'), block('child', 'root', null)];
        let changes = 0;
        vm.on('PROJECT_CHANGED', () => changes++);
        const cancelled = await installed(input, target.id, {prepare: () => false});
        const missing = await installed(input, 'gone');
        const afterCancel = [changes, target.blocks.getScripts().length];
        let committed;
        const receipt = await installed(input, target.id, {onCommitted: value => {committed = value;}});
        const [root, child] = receipt.blockIds;
        return {initial, withoutParts, registeredOnce: vm.shareBlocksToTargetWithReceipt === installed,
            preserved: existing.shareBlocksToTargetWithReceipt === prior, cancelled, missing, afterCancel, changes,
            exactReceipt: receipt === committed && receipt.blockIds.length === 2 && root !== 'root' && child !== 'child' &&
                receipt.rootBlockIds.length === 1 && receipt.rootBlockIds[0] === root &&
                target.blocks.getScripts()[0] === root && target.blocks.getBlock(root).next === child &&
                target.blocks.getBlock(child).parent === root};
    });
    assert.deepEqual(result, {initial: 'undefined', withoutParts: 'undefined', registeredOnce: true,
        preserved: true, cancelled: null, missing: null, afterCancel: [0, 0], changes: 1, exactReceipt: true});
});
