// SPDX-License-Identifier: MPL-2.0

import type {MenuItem} from './types.js';

/** The labels a block menu shows, each naming what the item acts on. */
export function blockMenuLabels (locale = 'en') {
    return String(locale).startsWith('ja') ? {
        cutBlock: 'ブロックを切り取り', copyBlock: 'ブロックをコピー', duplicateBlock: 'ブロックを複製',
        switchBlock: 'ブロックを切り替え', addComment: 'コメントを追加',
        removeComment: 'コメントを削除', help: 'ブロックのヘルプ', deleteBlock: 'ブロックを削除',
        svgBlock: 'ブロックをSVG画像で保存', pngBlock: 'ブロックをPNG画像で保存',
        below: 'ここから下', script: 'スクリプト全体',
        copy: 'コピー', duplicate: '複製', save: 'ファイルに保存…', svg: 'SVG画像で保存', png: 'PNG画像で保存',
        copyBelow: 'ここから下のブロックをコピー', duplicateBelow: 'ここから下のブロックを複製',
        svgBelow: 'ここから下のブロックをSVG画像で保存', pngBelow: 'ここから下のブロックをPNG画像で保存',
        copyScript: 'このスクリプトをコピー', duplicateScript: 'このスクリプトを複製',
        saveScript: 'このスクリプトをファイルに保存…',
        svgScript: 'このスクリプトをSVG画像で保存', pngScript: 'このスクリプトをPNG画像で保存',
        space: '下を空けて整列', fold: '折りたたむ', expand: '折りたたみを解除', lock: '変更をロック', unlock: 'ロックを解除',
        scriptEditor: '分割ペインで編集', scriptRelations: '呼び出し関係を開く',
        showDefinition: '関数の定義を表示', showFunction: '定義を分割ペインで開く', editFunction: '関数を編集…',
        toReporter: 'この関数を値ブロックにする', toStatement: 'この関数を命令ブロックにする',
        switchVariable: 'この変数を切り替え', switchList: 'このリストを切り替え',
        swapVariable: 'この変数をスプライト内で一括置き換え…', swapList: 'このリストをスプライト内で一括置き換え…'
    } : {
        cutBlock: 'Cut Block', copyBlock: 'Copy Block', duplicateBlock: 'Duplicate Block',
        switchBlock: 'Switch Block', addComment: 'Add Comment',
        removeComment: 'Remove Comment', help: 'Block Help', deleteBlock: 'Delete Block',
        svgBlock: 'Save Block as SVG', pngBlock: 'Save Block as PNG',
        below: 'From Here Down', script: 'Entire Script',
        copy: 'Copy', duplicate: 'Duplicate', save: 'Save to File…', svg: 'Save as SVG', png: 'Save as PNG',
        copyBelow: 'Copy Blocks From Here Down', duplicateBelow: 'Duplicate Blocks From Here Down',
        svgBelow: 'Save Blocks From Here Down as SVG', pngBelow: 'Save Blocks From Here Down as PNG',
        copyScript: 'Copy This Script', duplicateScript: 'Duplicate This Script',
        saveScript: 'Save This Script to File…',
        svgScript: 'Save This Script as SVG', pngScript: 'Save This Script as PNG',
        space: 'Leave Space Below', fold: 'Collapse', expand: 'Expand', lock: 'Lock Changes', unlock: 'Unlock Changes',
        scriptEditor: 'Edit in Split Pane', scriptRelations: 'Open Relationships',
        showDefinition: 'Show Function Definition', showFunction: 'Open Definition in Split Pane', editFunction: 'Edit Function…',
        toReporter: 'Change This Function to a Reporter', toStatement: 'Change This Function to a Stack Block',
        switchVariable: 'Switch This Variable', switchList: 'Switch This List',
        swapVariable: 'Replace This Variable Throughout the Sprite…', swapList: 'Replace This List Throughout the Sprite…'
    };
}
export type MenuLocaleLabels = ReturnType<typeof blockMenuLabels>;

/** Where the block the menu was opened on sits, to tell when two scopes hold the same blocks. */
export interface MenuBlockPlace {
    /** Nothing above or around it: “from here down” is the whole script. */
    top: boolean;
    /** Nothing below it: “from here down” is this block alone. */
    last: boolean;
    type?: string;
    canCut?: () => boolean;
    copyBlock?: () => void;
    cutBlock?: () => void;
    copyBelow?: (copy: () => void) => void;
}

const coreMessages: [string, string][] = [
    ['EDIT_PROCEDURE', 'editFunction'], ['ADD_COMMENT', 'addComment'], ['REMOVE_COMMENT', 'removeComment'],
    ['DUPLICATE', 'duplicateBelow'], ['DELETE_BLOCK', 'delete'], ['DELETE_X_BLOCKS', 'delete'],
    ['SHOW_PROCEDURE_DEFINITION', 'showDefinition'], ['PROCEDURES_TO_REPORTER', 'toReporter'],
    ['PROCEDURES_TO_STATEMENT', 'toStatement'], ['HELP', 'help']
];
const addonRoles: [string, string][] = [
    ['editor-devtools/make-space', 'space'], ['editor-devtools/copy-all', 'copyBelow'],
    ['editor-devtools/copy-block', 'copyBlock'], ['editor-devtools/cut-block', 'cutBlock'],
    ['blocks2image/export_selected_to_SVG', 'svgBelow'], ['blocks2image/export_selected_to_PNG', 'pngBelow']
];
/** Where in the order a role with more than one label goes. */
const slots: Record<string, string> = {addComment: 'comment', removeComment: 'comment',
    toReporter: 'functionShape', toStatement: 'functionShape', showFunction: 'showDefinition'};

function slotOf (role: string, item: MenuItem) {
    // A shortcut may itself have multiple destinations. Keep it separate from the full lists.
    if (role === 'scriptRelations') {
        if (item.twPlusMenuIcon === 'locate') return 'jump';
        if (item.twPlusSubmenu?.length) return 'links';
    }
    return slots[role] ?? role;
}

function sections<T extends MenuItem> (...groups: T[][]): T[] {
    const result: T[] = [];
    for (const group of groups) {
        group.forEach((item, index) => {
            item.separator = result.length > 0 && index === 0;
            result.push(item);
        });
    }
    return result;
}

function submenu<T extends MenuItem> (text: string, entries: T[], icon?: string): T[] {
    return entries.length ? [{text, enabled: true, callback () {}, twPlusMenuIcon: icon,
        twPlusSubmenu: entries} as MenuItem as T] : [];
}

const icons: Record<string, string> = {
    cutBlock: 'cut', copyBlock: 'copy', copyBelow: 'copy', copyScript: 'copy',
    duplicateBlock: 'duplicate', duplicateBelow: 'duplicate', duplicateScript: 'duplicate',
    switchBlock: 'switch', switchVariable: 'switch', swapVariable: 'switch', toReporter: 'switch', toStatement: 'switch',
    addComment: 'addComment', removeComment: 'removeComment', help: 'help', delete: 'delete',
    svgBlock: 'export', pngBlock: 'export', svgBelow: 'export', pngBelow: 'export', svgScript: 'export', pngScript: 'export',
    saveScript: 'export', space: 'space', showDefinition: 'locate', showFunction: 'paletteVertical', editFunction: 'edit'
};

const matches = (text: string, message: unknown, placeholder = '%1') => {
    if (typeof message !== 'string') return false;
    if (text === message) return true;
    const [prefix, suffix] = message.split(placeholder);
    return suffix !== undefined && text.length > prefix.length + suffix.length &&
        text.startsWith(prefix) && text.endsWith(suffix);
};

/** Name Blockly's own block items while their labels are still Blockly's. */
export function markCoreMenuItems (items: MenuItem[], messages: Record<string, unknown> = {}): void {
    for (const item of items) {
        if (item._twPlusMenuRole || typeof item.text !== 'string') continue;
        const role = coreMessages.find(([id]) => matches(item.text, messages[id]))?.[1];
        if (role) item._twPlusMenuRole = role;
    }
}

function roleOf (item: MenuItem, addonMessages: Record<string, unknown>, place: MenuBlockPlace): string | undefined {
    if (typeof item._twPlusMenuRole === 'string') return item._twPlusMenuRole;
    if (typeof item.text !== 'string') return undefined;
    const role = addonRoles.find(([id]) => matches(item.text, addonMessages[id]))?.[1];
    if (role) return role;
    if (matches(item.text, addonMessages['editor-devtools/swap'], '{var}')) return 'swapVariable';
    if (Object.keys(addonMessages).some(id => id.startsWith('block-switching/') && addonMessages[id] === item.text)) {
        return 'switchBlockChoice';
    }
    // block-switching offers the other arguments of a function by their own names.
    return /^argument_reporter_/.test(place.type ?? '') ? 'switchBlockChoice' : undefined;
}

/** The role an item takes when “from here down” holds the same blocks as this block or this script. */
function placeRole (role: string, place: MenuBlockPlace): string | undefined {
    if (!/Below$/.test(role) || (!place.top && !place.last)) return role;
    // Copying from here down is then the block copy or the script copy the menu already has.
    if (role === 'copyBelow') return undefined;
    return role.replace(/Below$/, place.top ? 'Script' : 'Block');
}

/**
 * Keep block edits and direct navigation at the root. Group the wider scopes only once,
 * leaving the relationship lists at the root so their actions stay within three levels.
 */
export function orderBlockMenu<T extends MenuItem> (items: T[], addonMessages: Record<string, unknown> = {}): T[] {
    const owner = items.find(item => item._twPlusMenuLabels);
    if (!owner) return items;
    const labels = owner._twPlusMenuLabels as MenuLocaleLabels;
    const place = (owner._twPlusMenuBlock ?? {top: false, last: false}) as MenuBlockPlace;
    const lists = addonMessages['editor-devtools/lists'];
    const placed = new Map<string, T[]>();
    const take = (...keys: string[]) => keys.flatMap(key => {
        const entries = placed.get(key) ?? [];
        placed.delete(key);
        return entries;
    });
    const others: T[] = [];
    let deletion: T | undefined;
    for (const item of items) {
        const found = roleOf(item, addonMessages, place);
        if (!found) {
            others.push(item);
            continue;
        }
        if (found === 'delete') {
            deletion = item;
            continue;
        }
        const role = placeRole(found, place);
        if (!role) continue;
        if (role === 'cutBlock' && place.canCut) {
            // Recheck the lock before writing to the clipboard or changing the stack.
            const canCut = place.canCut;
            const cut = place.cutBlock ?? item.callback.bind(item);
            item.enabled &&= canCut();
            item.callback = () => {
                if (item.enabled && canCut()) cut();
            };
        }
        if (role === 'copyBlock' && place.copyBlock) item.callback = place.copyBlock;
        if (role === 'copyBelow' && place.copyBelow) {
            const observe = place.copyBelow;
            const copy = item.callback.bind(item);
            item.callback = () => observe(copy);
        }
        const slot = slotOf(role, item);
        if (slot === 'showDefinition' && placed.has(slot)) {
            if (role !== 'showFunction') continue;
            placed.delete(slot);
        }
        const key = role === 'swapVariable' && typeof lists === 'string' && lists && item.text.includes(lists) ? 'swapList' :
            role === 'fold' && item.twPlusMenuIcon === 'expand' ? 'expand' :
            role === 'lock' && item.twPlusMenuIcon === 'unlock' ? 'unlock' :
            role === 'scriptRelations' ? slot : role.replace(/(Below|Script)$/, '');
        if (Object.hasOwn(labels, key)) item.text = labels[key as keyof MenuLocaleLabels];
        if (role === 'scriptEditor') item.twPlusMenuIcon = 'paletteVertical';
        else item.twPlusMenuIcon ??= icons[role];
        if (!placed.has(slot)) placed.set(slot, []);
        placed.get(slot)!.push(item);
    }
    const variables = take('switchVariableChoice');
    const variableLabel = variables.some(entry => entry._twPlusMenuKind === 'list') ? labels.switchList : labels.switchVariable;
    const hasCut = placed.has('cutBlock');
    const block = [...take('cutBlock', 'copyBlock', 'duplicateBlock', 'switchBlock'),
        ...submenu(labels.switchBlock, sections(take('switchBlockChoice')), 'switch'),
        ...take('comment', 'breakpoint', 'svgBlock', 'pngBlock', 'help')];
    const direct = take('jump', 'showDefinition', 'editFunction', 'functionShape');
    const variable = [...take('switchVariable'), ...submenu(variableLabel, sections(variables), 'switch'), ...take('swapVariable')];
    const below = sections(take('copyBelow', 'duplicateBelow', 'svgBelow', 'pngBelow'));
    const script = sections(take('copyScript', 'duplicateScript', 'saveScript', 'svgScript', 'pngScript'),
        take('space', 'fold', 'lock'), take('scriptEditor', 'scriptRelations'));
    const ranges = [...submenu(labels.below, below, 'below'), ...submenu(labels.script, script, 'script')];
    const links = take('links');
    const removal = take('deleteSelection');
    if (deletion && !hasCut) {
        deletion.text = labels.deleteBlock;
        deletion.twPlusMenuIcon ??= icons.delete;
        removal.unshift(deletion);
    }
    for (const entries of placed.values()) others.push(...entries);
    return sections(block, direct, variable, ranges, links, others, removal);
}
