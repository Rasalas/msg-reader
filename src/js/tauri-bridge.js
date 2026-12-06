/**
 * Tauri Bridge Module
 * Handles communication between Tauri backend and frontend
 * This module is designed to work in both browser and Tauri environments.
 */

import { updateChecksEnabled } from './UserPreferences.js';

/**
 * Check if running in Tauri environment
 * @returns {boolean} True if running in Tauri
 */
export function isTauri() {
    return typeof window !== 'undefined' && window.__TAURI_INTERNALS__ !== undefined;
}

// Lazy-loaded Tauri APIs to avoid errors in browser context
let tauriApis = null;

/**
 * Get Tauri APIs (lazy loaded)
 * @returns {Promise<{invoke: Function, listen: Function}|null>}
 */
async function getTauriApis() {
    if (!isTauri()) return null;
    if (tauriApis) return tauriApis;

    const [{ invoke }, { listen }] = await Promise.all([
        import('@tauri-apps/api/core'),
        import('@tauri-apps/api/event')
    ]);

    tauriApis = { invoke, listen };
    return tauriApis;
}

/**
 * Prints the current webview with native page margins on macOS.
 * WebKit's print panel can paginate before applying CSS @page margins,
 * so those margins must be set on NSPrintInfo instead.
 * @returns {Promise<void>}
 */
export async function printWebview() {
    if (!isTauri() || !navigator.platform.startsWith('Mac')) {
        return window.print();
    }

    const apis = await getTauriApis();
    const pageMargins = document.getElementById('printPageMargins')?.sheet;
    const marginsWereDisabled = pageMargins?.disabled;
    if (pageMargins) pageMargins.disabled = true;

    try {
        await apis.invoke('print_message');
    } catch (error) {
        if (pageMargins) pageMargins.disabled = marginsWereDisabled;
        throw error;
    }
}

/**
 * Read a file from the filesystem using Tauri
 * @param {string} filePath - Absolute path to the file
 * @returns {Promise<ArrayBuffer>} File contents as ArrayBuffer
 */
export async function readFileFromPath(filePath) {
    const apis = await getTauriApis();
    if (!apis) {
        throw new Error('Tauri API not available');
    }

    // Call Rust command to read file bytes
    const bytes = await apis.invoke('read_file_as_bytes', { path: filePath });
    // Convert array to ArrayBuffer
    return new Uint8Array(bytes).buffer;
}

/**
 * Get files that were passed to app on startup
 * @returns {Promise<string[]>} Array of file paths
 */
export async function getPendingFiles() {
    const apis = await getTauriApis();
    if (!apis) return [];

    return await apis.invoke('get_pending_files');
}

/**
 * Listen for file open events from Tauri
 * @param {function(string): void} callback - Called with file path
 * @returns {Promise<function(): void>} Unlisten function
 */
export async function onFileOpen(callback) {
    const apis = await getTauriApis();
    if (!apis) return () => {};

    return await apis.listen('file-open', (event) => {
        if (event.payload) {
            callback(event.payload);
        }
    });
}

/**
 * Extract filename from a file path
 * @param {string} filePath - Full file path
 * @returns {string} Just the filename
 */
export function getFileName(filePath) {
    // Handle both Windows and Unix paths
    const parts = filePath.split(/[/\\]/);
    return parts[parts.length - 1];
}

/**
 * Open a PDF attachment with the system's default PDF viewer (Tauri only)
 * The backend always stores it with a .pdf extension in a private temp directory
 * @param {string} base64Data - Base64 data URL (data:mime/type;base64,...)
 * @param {string} fileName - Original filename
 * @returns {Promise<void>}
 */
export async function openWithSystemViewer(base64Data, fileName) {
    if (!isTauri()) {
        throw new Error('openWithSystemViewer is only available in Tauri');
    }

    const { invoke } = await import('@tauri-apps/api/core');

    // Extract the base64 content (remove data:mime/type;base64, prefix)
    const base64Content = base64Data.split(',')[1];

    await invoke('open_pdf_with_system', {
        base64Content,
        fileName
    });
}

/**
 * Save a file with a "Save As" dialog (Tauri only)
 * @param {string} base64Data - Base64 data URL (data:mime/type;base64,...)
 * @param {string} fileName - Suggested filename
 * @returns {Promise<boolean>} True if file was saved, false if user cancelled
 */
export async function saveFileWithDialog(base64Data, fileName) {
    if (!isTauri()) {
        throw new Error('saveFileWithDialog is only available in Tauri');
    }

    const { invoke } = await import('@tauri-apps/api/core');

    // Extract the base64 content (remove data:mime/type;base64, prefix)
    const base64Content = base64Data.split(',')[1];

    // Call Rust command to show save dialog and save file
    return await invoke('save_file_with_dialog', {
        base64Content,
        fileName
    });
}

/**
 * Parses a release-style semantic version from tags and git-describe strings.
 * Examples: "1.8.0", "v1.8.0", "v1.8.0-4-g5e7b327b"
 * @param {string} version - Version string to parse
 * @returns {{major: number, minor: number, patch: number}|null}
 */
export function parseReleaseVersion(version) {
    const match = String(version || '').match(
        /^v?(\d+)\.(\d+)\.(\d+)(?:$|-\d+-g[0-9a-f]+(?:-dirty)?$)/i
    );
    if (!match) return null;

    return {
        major: Number(match[1]),
        minor: Number(match[2]),
        patch: Number(match[3])
    };
}

/**
 * Compares two release versions.
 * @param {string} currentVersion - Current app/build version
 * @param {string} updateVersion - Offered update version
 * @returns {boolean} True when currentVersion is equal to or newer than updateVersion
 */
export function isCurrentVersionAtLeastUpdate(currentVersion, updateVersion) {
    const current = parseReleaseVersion(currentVersion);
    const update = parseReleaseVersion(updateVersion);
    if (!current || !update) return false;

    for (const key of ['major', 'minor', 'patch']) {
        if (current[key] > update[key]) return true;
        if (current[key] < update[key]) return false;
    }

    return true;
}

/**
 * Gets the UI build version generated by Vite from git describe.
 * @returns {string} Displayed app version
 */
export function getDisplayedAppVersion() {
    return document.querySelector('.version-tag')?.textContent?.trim() || '';
}

/**
 * Check for app updates and prompt user to install
 * @param {Object} [options]
 * @param {boolean} [options.manual] - Started by the user; runs even when automatic checks are off
 * @returns {Promise<{status: 'unsupported'|'disabled'|'current'|'available'|'error', version?: string, error?: unknown}>}
 */
export async function checkForUpdates({ manual = false } = {}) {
    if (!isTauri()) return { status: 'unsupported' };
    if (!manual && !updateChecksEnabled()) return { status: 'disabled' };

    try {
        const { check } = await import('@tauri-apps/plugin-updater');
        const { ask } = await import('@tauri-apps/plugin-dialog');

        const update = await check();

        if (!update || isCurrentVersionAtLeastUpdate(getDisplayedAppVersion(), update.version)) {
            return { status: 'current' };
        }

        const yes = await ask(
            `Version ${update.version} is available!\n\nWould you like to update now?`,
            {
                title: 'Update available',
                kind: 'info',
                okLabel: 'Update',
                cancelLabel: 'Later'
            }
        );

        if (yes) {
            await installUpdate(update);
        }
        return { status: 'available', version: update.version };
    } catch (error) {
        console.error('Update check failed:', error);
        return { status: 'error', error };
    }
}

/**
 * Text for the update status card in the settings
 * @param {{status: string, version?: string}|null} result - Last checkForUpdates() result, or null
 * @param {string} installed - Installed version label
 * @param {string} [checkedAt] - Formatted time of the last check
 * @returns {{state: 'idle'|'current'|'available'|'error', title: string, detail: string}}
 */
export function describeUpdateStatus(result, installed, checkedAt) {
    const checked = checkedAt ? ` · checked at ${checkedAt}` : '';
    switch (result?.status) {
        case 'current':
            return {
                state: 'current',
                title: 'msgReader is up to date',
                detail: `Version ${installed}${checked}`
            };
        case 'available':
            return {
                state: 'available',
                title: `Version ${result.version} is available`,
                detail: `You have ${installed}${checked}`
            };
        case 'error':
            return {
                state: 'error',
                title: "Couldn't check for updates",
                detail: 'Check your internet connection and try again.'
            };
        default:
            return {
                state: 'idle',
                title: `Version ${installed}`,
                detail: 'Not checked for updates yet'
            };
    }
}

const RELEASES_URL = 'https://github.com/Rasalas/msg-reader/releases/latest';

/**
 * Downloads and installs an update, telling the user when it fails
 * @param {Object} update - Update returned by the updater plugin's check()
 * @returns {Promise<void>}
 */
async function installUpdate(update) {
    try {
        // On Windows this exits the app once the installer starts
        await update.downloadAndInstall();
        const { relaunch } = await import('@tauri-apps/plugin-process');
        await relaunch();
    } catch (error) {
        console.error('Update install failed:', error);
        const { message } = await import('@tauri-apps/plugin-dialog');
        await message(
            `The update could not be installed.\n\n${error}\n\n` +
                `You can download the new version from ${RELEASES_URL}`,
            { title: 'Update failed', kind: 'error' }
        );
    }
}

/**
 * Listen for file drop events from Tauri (drag & drop)
 * @param {Object} callbacks - Callback functions for drag events
 * @param {function(string[]): void} callbacks.onDrop - Called with array of file paths when dropped
 * @param {function(number=): void} [callbacks.onEnter] - Called while dragging over the window, with the file count when known
 * @param {function(): void} [callbacks.onLeave] - Called when drag leaves the window
 * @returns {Promise<function(): void>} Unlisten function
 */
export async function onFileDrop(callbacks) {
    if (!isTauri()) return () => {};

    const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const webview = getCurrentWebviewWindow();

    return await webview.onDragDropEvent((event) => {
        switch (event.payload.type) {
            case 'enter':
            case 'over':
                if (callbacks.onEnter) {
                    // Only 'enter' carries the dragged paths
                    callbacks.onEnter(event.payload.paths?.length);
                }
                break;
            case 'leave':
                if (callbacks.onLeave) {
                    callbacks.onLeave();
                }
                break;
            case 'drop': {
                if (callbacks.onLeave) {
                    callbacks.onLeave(); // Hide overlay on drop
                }
                const paths = event.payload.paths;
                if (paths && paths.length > 0 && callbacks.onDrop) {
                    callbacks.onDrop(paths);
                }
                break;
            }
        }
    });
}
