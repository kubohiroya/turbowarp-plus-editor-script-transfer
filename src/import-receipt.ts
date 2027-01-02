// SPDX-License-Identifier: MPL-2.0
import type {BlockImportReceipt, BlocksPort, VMBlock, VMPort} from './types.js';

/** An import with durable changes must not be replayed, even when a listener failed. */
export class BlockImportError extends Error {
    readonly retryable = false;
    readonly blockIds: readonly string[];
    readonly variableIds: readonly string[];

    constructor (readonly phase: 'partial' | 'committed', cause: unknown, ids: readonly string[], variables: readonly string[] = []) {
        super(phase === 'partial' ? 'Some changes were applied. Inspect the destination before retrying.' :
            'The import completed but notification failed. Do not import again.', {cause});
        this.name = 'BlockImportError';
        this.blockIds = Object.freeze([...ids]);
        this.variableIds = Object.freeze([...variables]);
    }

    recovery (locale?: string) {
        if (!/^ja(\b|_)/i.test(locale ?? '')) return this.message;
        return this.phase === 'partial' ?
            '一部だけ取り込まれました。再試行する前に取り込み先を確認してください。' :
            '取り込みは完了しましたが通知に失敗しました。再度取り込まず、取り込み先を確認してください。';
    }
}

/** The VM's own modules this needs: `serialization/sb3` and `util/new-block-ids`. */
export interface BlockParts {
    sb3: {
        deserializeStandaloneBlocks(blocks: unknown): {blocks: VMBlock[]; extensionURLs: Map<string, string>};
        getExtensionIdForOpcode(opcode: string): string | null;
    };
    newBlockIds(blocks: VMBlock[]): void;
}
/** The parts of the VM's blocks this writes to. */
interface WritableBlocks {
    /** While this is set, the VM reports no change of the project. */
    forceNoGlow: boolean;
    createBlock(block: VMBlock): void;
    updateTargetSpecificBlocks(isStage: boolean): void;
    emitProjectChanged(): void;
}
type ReceiptVM = VMPort & {
    getHostParts?(): Partial<BlockParts>;
    extensionManager: {isExtensionLoaded(id: string): boolean};
};

/**
 * Give the VM shareBlocksToTargetWithReceipt(): install blocks and report the IDs assigned to them.
 * Both hooks run synchronously at the commit point, after extension loading. prepare receives the
 * decoded blocks and may return false to cancel before writing. The result is null when the
 * destination is gone or the import was cancelled.
 *
 * Install it before anything that wraps the VM's import methods. The host passes `parts` where the VM does not give them
 * itself. A VM that has neither is left as it is.
 */
export function installBlockImportReceipts (host: VMPort, parts?: BlockParts) {
    const vm = host as ReceiptVM;
    if (vm.shareBlocksToTargetWithReceipt) return;
    const {sb3, newBlockIds} = parts ?? vm.getHostParts?.() ?? {};
    if (!sb3 || !newBlockIds) return;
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
        const receipt: BlockImportReceipt = Object.freeze({
            blockIds: Object.freeze(blockIds),
            rootBlockIds: Object.freeze(blocks.filter(block => block.topLevel).map(block => block.id))
        });
        let failure: BlockImportError | undefined;
        let written = 0;
        try {
            const silent = container.forceNoGlow;
            container.forceNoGlow = true;
            try {
                for (const block of blocks) {
                    container.createBlock(block);
                    written++;
                }
            } finally {
                container.forceNoGlow = silent;
            }
            container.updateTargetSpecificBlocks(target!.isStage);
        } catch (cause) {
            // A write may throw after insertion. Only report IDs reserved by this import.
            const installed = blockIds.filter((id, index) => index < written || container.getBlock(id));
            if (!installed.length) throw cause;
            failure = new BlockImportError('partial', cause, installed);
        }
        if (!failure) {
            try {
                hooks?.onCommitted?.(receipt);
            } catch (cause) {
                failure = cause instanceof BlockImportError ? cause : new BlockImportError('committed', cause, blockIds);
            }
        }
        // An incomplete write also dirties the project. Never mask its failure with a listener error.
        try {
            if (blockIds.length) container.emitProjectChanged();
        } catch (cause) {
            failure ??= new BlockImportError('committed', cause, blockIds);
        }
        if (failure) throw failure;
        return receipt;
    };
}
