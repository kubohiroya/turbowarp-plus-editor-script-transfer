import test from 'node:test';
import assert from 'node:assert';
import {createRequire} from 'node:module';
import {installBlockImportReceipts} from '../dist/index.js';

const require = createRequire(import.meta.url);
const VirtualMachine = require('scratch-vm/src/virtual-machine.js');
const Sprite = require('scratch-vm/src/sprites/sprite.js');
const parts = {
    sb3: require('scratch-vm/src/serialization/sb3.js'), newBlockIds: require('scratch-vm/src/util/new-block-ids.js')
};

test('shareBlocksToTargetWithReceipt identifies only the committed tree and leaves selection alone', async () => {
    const vm = new VirtualMachine();
    installBlockImportReceipts(vm, parts);
    const front = new Sprite(null, vm.runtime).createClone();
    const back = new Sprite(null, vm.runtime).createClone();
    vm.runtime.addTarget(front);
    vm.runtime.addTarget(back);
    vm.editingTarget = front;
    vm.runtime.setEditingTarget(front);
    const block = (id, parent, next) => ({
        id,
        opcode: 'looks_show',
        parent,
        next,
        topLevel: parent === null,
        shadow: false,
        fields: {},
        inputs: {},
        x: 0,
        y: 0
    });
    back.blocks.createBlock(block('existing', null, null));
    const input = [block('root', null, 'child'), block('child', 'root', null)];
    let committed;
    const receipt = await vm.shareBlocksToTargetWithReceipt(input, back.id, {
        prepare: () => true,
        onCommitted (value) {
            assert.strictEqual(back.blocks.getScripts().length, 2);
            committed = value;
        }
    });
    assert.strictEqual(receipt, committed);
    const [root, child] = receipt.blockIds;
    assert.deepStrictEqual(receipt.rootBlockIds, [root]);
    assert.strictEqual(back.blocks.getBlock(root).next, child);
    assert.strictEqual(back.blocks.getBlock(child).parent, root);
    assert.deepStrictEqual(back.blocks.getScripts(), ['existing', root]);
    assert.strictEqual(vm.editingTarget, front);
    assert.strictEqual(vm.runtime.getEditingTarget(), front);
    assert.deepStrictEqual(front.blocks.getScripts(), []);
    assert.notStrictEqual(root, 'root');

    assert.strictEqual(await vm.shareBlocksToTargetWithReceipt(input, back.id, {prepare: () => false}), null);
    let resume;
    vm._loadExtensions = () => new Promise(resolve => {
        resume = resolve;
    });
    const pending = vm.shareBlocksToTargetWithReceipt(input, back.id);
    const replacement = new Sprite(null, vm.runtime).createClone();
    replacement.id = back.id;
    vm.runtime.targets.splice(vm.runtime.targets.indexOf(back), 1, replacement);
    resume();
    assert.strictEqual(await pending, null);
    assert.deepStrictEqual(replacement.blocks.getScripts(), []);
    assert.deepStrictEqual(back.blocks.getScripts(), ['existing', root]);
});

test('an import reports one change of the project, with the modules a host passes where the VM gives none', async () => {
    const vm = new VirtualMachine();
    vm.getHostParts = () => ({});
    installBlockImportReceipts(vm);
    assert.strictEqual(vm.shareBlocksToTargetWithReceipt, undefined);
    installBlockImportReceipts(vm, parts);
    const sprite = new Sprite(null, vm.runtime).createClone();
    vm.runtime.addTarget(sprite);
    let changes = 0;
    vm.runtime.emitProjectChanged = () => changes++;
    const block = (id, parent, next) => ({id, opcode: 'looks_show', parent, next, topLevel: parent === null,
        shadow: false, fields: {}, inputs: {}, x: 0, y: 0});
    const input = [block('root', null, 'child'), block('child', 'root', null)];
    const {blockIds} = await vm.shareBlocksToTargetWithReceipt(input, sprite.id);
    assert.strictEqual(blockIds.length, 2);
    assert.strictEqual(changes, 1);
    sprite.blocks.createBlock(block('later', null, null));
    assert.strictEqual(changes, 2);

    const createBlock = sprite.blocks.createBlock;
    sprite.blocks.createBlock = () => { throw new Error('VM failure'); };
    await assert.rejects(vm.shareBlocksToTargetWithReceipt(input, sprite.id), /VM failure/);
    sprite.blocks.createBlock = createBlock;
    sprite.blocks.createBlock(block('after failure', null, null));
    assert.strictEqual(changes, 3);
});

for (const step of ['before', 'second', 'update', 'callback', 'notice']) {
    test(`reports durable IDs and restores glow after failure at ${step}`, async () => {
        const vm = new VirtualMachine();
        installBlockImportReceipts(vm, parts);
        const target = new Sprite(null, vm.runtime).createClone();
        vm.runtime.addTarget(target);
        const container = target.blocks;
        const before = container.forceNoGlow;
        const create = container.createBlock.bind(container);
        const cause = new Error(step);
        let notices = 0, writes = 0, calls = 0;
        container.createBlock = block => {
            if (step === 'before') throw cause;
            create(block);
            if (++writes === 2 && step === 'second') throw cause;
        };
        container.updateTargetSpecificBlocks = () => { if (step === 'update') throw cause; };
        vm.runtime.emitProjectChanged = () => { notices++; if (step === 'notice') throw cause; };
        const input = ['a', 'b', 'c'].map(id => ({id, opcode: 'looks_show', parent: null, next: null,
            topLevel: true, shadow: false, fields: {}, inputs: {}, x: 0, y: 0}));
        const pending = vm.shareBlocksToTargetWithReceipt(input, target.id, {
            onCommitted() { calls++; if (step === 'callback') throw cause; }
        });
        const completed = step === 'callback' || step === 'notice';
        await assert.rejects(pending, error => {
            if (step === 'before') return error === cause;
            assert.equal(error.cause, cause);
            assert.equal(error.phase, completed ? 'committed' : 'partial');
            assert.equal(error.retryable, false);
            assert.deepEqual(error.blockIds, container.getScripts());
            assert.equal(error.blockIds.length, step === 'second' ? 2 : 3);
            return true;
        });
        assert.equal(container.forceNoGlow, before);
        assert.equal(notices, step === 'before' ? 0 : 1);
        assert.equal(calls, completed ? 1 : 0);
    });
}
