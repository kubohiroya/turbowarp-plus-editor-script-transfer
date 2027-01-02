// SPDX-License-Identifier: MPL-2.0
export type TransferOperation = 'cut' | 'copyLocked' | 'copyBelow' | 'copyWhole';

/** A pending exercise may observe a completed operation in its original pane. */
export function transferAction (pane?: HTMLElement) {
    const token = pane?.getAttribute?.('data-tw-layout-practice');
    if (!pane || token == null) return;
    const requestId = pane.getAttribute('data-tw-layout-request');
    // Earlier hosts used an action name with an optional generation suffix.
    const requested = pane.getAttribute('data-tw-layout-action') ?? token.split('-')[0];
    const wants = (action: TransferOperation) => action === requested;
    return {
        wants,
        notify (action: TransferOperation, ids: string[]) {
            if (!wants(action) || pane.getAttribute('data-tw-layout-practice') !== token ||
                pane.getAttribute('data-tw-layout-request') !== requestId) return;
            const view = pane.ownerDocument.defaultView;
            const detail = requestId === null ? {action, ids} : {action, ids, requestId};
            if (view) pane.dispatchEvent(new view.CustomEvent('tw-plus-layout-action', {detail}));
        }
    };
}
