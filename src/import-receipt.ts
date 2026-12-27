// SPDX-License-Identifier: MPL-2.0
import type {BlockImportReceipt, BlocksPort, VMBlock, VMPort} from './types.js';

/** What this needs of a VM's getHostParts(). */
interface BlockParts {
    sb3: {
        deserializeStandaloneBlocks(blocks: unknown): {blocks: VMBlock[]; extensionURLs: Map<string, string>};
        getExtensionIdForOpcode(opcode: string): string | null;
    };
    newBlockIds(blocks: VMBlock[]): void;
}
/** The parts of the VM's blocks this writes to. */
interface WritableBlocks {
    createBlock(block: VMBlock, deferProjectChanged: boolean): void;
    updateTargetSpecificBlocks(isStage: boolean): void;
    emitProjectChanged(): void;
}
type ReceiptVM = VMPort & {
    getHostParts?(): BlockParts;
    extensionManager: {isExtensionLoaded(id: string): boolean};
};

/**
 * Give the VM shareBlocksToTargetWithReceipt(): install blocks and report the IDs assigned to them.
 * Both hooks run synchronously at the commit point, after extension loading. prepare receives the
 * decoded blocks and may return false to cancel before writing. The result is null when the
 * destination is gone or the import was cancelled.
 *
 * Install it before anything that wraps the VM's import methods.
 */
export function installBlockImportReceipts (host: VMPort) {
    const vm = host as ReceiptVM;
    if (vm.shareBlocksToTargetWithReceipt || !vm.getHostParts) return;
    const {sb3, newBlockIds} = vm.getHostParts();
    vm.shareBlocksToTargetWithReceipt = async (input, targetId, hooks) => {
        const {blocks, extensionURLs} = sb3.deserializeStandaloneBlocks(input);
        const target = vm.runtime.getTargetById(targetId);
        const missing = blocks.map(block => sb3.getExtensionIdForOpcode(block.opcode))
            .filter((id): id is string => Boolean(id) && !vm.extensionManager.isExtensionLoaded(id!));
        await vm._loadExtensions(new Set(missing), extensionURLs);
        const current = () => target && vm.runtime.getTargetById(targetId) === target;
        if (!current() || (hooks?.prepare && !hooks.prepare(blocks)) || !current()) return null;

        const container = target!.blocks as BlocksPort & WritableBlocks;
        newBlockIds(blocks);
        const blockIds = blocks.map(block => block.id);
        if (new Set(blockIds).size !== blockIds.length ||
            blockIds.some(id => id === '__proto__' || container.getBlock(id))) {
            throw new Error('Could not allocate unique IDs for copied blocks');
        }
        for (const block of blocks) container.createBlock(block, true);
        container.updateTargetSpecificBlocks(target!.isStage);
        const receipt: BlockImportReceipt = Object.freeze({
            blockIds: Object.freeze(blockIds),
            rootBlockIds: Object.freeze(blocks.filter(block => block.topLevel).map(block => block.id))
        });
        try {
            hooks?.onCommitted?.(receipt);
        } finally {
            if (blockIds.length) container.emitProjectChanged();
        }
        return receipt;
    };
}
