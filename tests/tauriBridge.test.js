jest.mock('@tauri-apps/api/core', () => ({ invoke: jest.fn() }));
jest.mock('@tauri-apps/api/event', () => ({ listen: jest.fn() }));
jest.mock('@tauri-apps/plugin-updater', () => ({ check: jest.fn() }));
jest.mock('@tauri-apps/plugin-dialog', () => ({ ask: jest.fn(), message: jest.fn() }));
jest.mock('@tauri-apps/plugin-process', () => ({ relaunch: jest.fn() }));

import { invoke } from '@tauri-apps/api/core';
import { check } from '@tauri-apps/plugin-updater';
import { ask, message } from '@tauri-apps/plugin-dialog';
import { relaunch } from '@tauri-apps/plugin-process';
import { UPDATE_CHECK, setUpdateCheck } from '../src/js/UserPreferences.js';
import {
    checkForUpdates,
    describeUpdateStatus,
    isCurrentVersionAtLeastUpdate,
    parseReleaseVersion,
    printWebview
} from '../src/js/tauri-bridge.js';

describe('tauri-bridge printing', () => {
    const platform = Object.getOwnPropertyDescriptor(window.navigator, 'platform');
    const originalPrint = window.print;

    beforeEach(() => {
        window.print = jest.fn();
        invoke.mockReset();
        const pageMargins = document.createElement('style');
        pageMargins.id = 'printPageMargins';
        pageMargins.textContent = '@media print { @page { margin: 15mm; } }';
        document.head.appendChild(pageMargins);
        pageMargins.sheet.disabled = false;
        Object.defineProperty(window.navigator, 'platform', {
            configurable: true,
            value: 'MacIntel'
        });
    });

    afterEach(() => {
        delete window.__TAURI_INTERNALS__;
        window.print = originalPrint;
        document.getElementById('printPageMargins')?.remove();
        if (platform) {
            Object.defineProperty(window.navigator, 'platform', platform);
        } else {
            delete window.navigator.platform;
        }
    });

    test('web printing keeps CSS page margins and uses the browser dialog', async () => {
        await printWebview();

        expect(window.print).toHaveBeenCalledTimes(1);
        expect(invoke).not.toHaveBeenCalled();
        expect(document.getElementById('printPageMargins').sheet.disabled).toBe(false);
    });

    test('macOS removes CSS margins before requesting native pagination', async () => {
        window.__TAURI_INTERNALS__ = {};
        invoke.mockImplementation(() => {
            expect(document.getElementById('printPageMargins').sheet.disabled).toBe(true);
            return Promise.resolve();
        });

        await printWebview();
        await printWebview();

        expect(invoke).toHaveBeenCalledWith('print_message');
        expect(window.print).not.toHaveBeenCalled();
        // The native sheet opens asynchronously and still needs CSS margins disabled.
        expect(document.getElementById('printPageMargins').sheet.disabled).toBe(true);
    });

    test('restores CSS page margins when native printing cannot start', async () => {
        window.__TAURI_INTERNALS__ = {};
        invoke.mockRejectedValue(new Error('Print panel unavailable'));

        await expect(printWebview()).rejects.toThrow('Print panel unavailable');

        expect(document.getElementById('printPageMargins').sheet.disabled).toBe(false);
    });

    test('other desktop platforms retain their existing print implementation', async () => {
        window.__TAURI_INTERNALS__ = {};
        Object.defineProperty(window.navigator, 'platform', { value: 'Win32' });

        await printWebview();

        expect(window.print).toHaveBeenCalledTimes(1);
        expect(invoke).not.toHaveBeenCalled();
    });
});

describe('tauri-bridge version helpers', () => {
    test('parses release and git-describe versions', () => {
        expect(parseReleaseVersion('1.8.0')).toEqual({ major: 1, minor: 8, patch: 0 });
        expect(parseReleaseVersion('v1.8.0')).toEqual({ major: 1, minor: 8, patch: 0 });
        expect(parseReleaseVersion('v1.8.0-4-g5e7b327b')).toEqual({
            major: 1,
            minor: 8,
            patch: 0
        });
    });

    test('treats git-describe builds at the offered release as current', () => {
        expect(isCurrentVersionAtLeastUpdate('v1.8.0-4-g5e7b327b', '1.8.0')).toBe(true);
        expect(isCurrentVersionAtLeastUpdate('v1.8.1-1-g5e7b327b', '1.8.0')).toBe(true);
        expect(isCurrentVersionAtLeastUpdate('v1.7.9-4-g5e7b327b', '1.8.0')).toBe(false);
    });

    test('falls back to showing updates for unparseable versions', () => {
        expect(isCurrentVersionAtLeastUpdate('dev', '1.8.0')).toBe(false);
        expect(isCurrentVersionAtLeastUpdate('v1.8.0-rc.1', '1.8.0')).toBe(false);
    });
});

describe('tauri-bridge updates', () => {
    let update;

    beforeEach(() => {
        window.__TAURI_INTERNALS__ = {};
        localStorage.clear();
        jest.spyOn(console, 'error').mockImplementation(() => {});
        update = { version: '99.0.0', downloadAndInstall: jest.fn() };
        check.mockReset().mockResolvedValue(update);
        ask.mockReset().mockResolvedValue(true);
        message.mockReset();
        relaunch.mockReset();
    });

    afterEach(() => {
        delete window.__TAURI_INTERNALS__;
        console.error.mockRestore();
    });

    test('installs and relaunches when the user accepts', async () => {
        await checkForUpdates();

        expect(update.downloadAndInstall).toHaveBeenCalled();
        expect(relaunch).toHaveBeenCalled();
        expect(message).not.toHaveBeenCalled();
    });

    test('tells the user when the install fails', async () => {
        update.downloadAndInstall.mockRejectedValue(
            'unsupported Zip archive: Compression method not supported'
        );

        await checkForUpdates();

        expect(relaunch).not.toHaveBeenCalled();
        expect(message).toHaveBeenCalledWith(
            expect.stringContaining('Compression method not supported'),
            expect.objectContaining({ title: 'Update failed', kind: 'error' })
        );
    });

    test('skips the check when the user turned it off', async () => {
        setUpdateCheck(UPDATE_CHECK.OFF);

        await checkForUpdates();

        expect(check).not.toHaveBeenCalled();
    });

    test('a manual check runs even when automatic checks are off', async () => {
        setUpdateCheck(UPDATE_CHECK.OFF);

        const result = await checkForUpdates({ manual: true });

        expect(check).toHaveBeenCalled();
        expect(result).toEqual({ status: 'available', version: '99.0.0' });
    });

    test('reports when no newer version exists', async () => {
        check.mockResolvedValue(null);

        await expect(checkForUpdates({ manual: true })).resolves.toEqual({ status: 'current' });
        expect(ask).not.toHaveBeenCalled();
    });

    test('reports a failed check to the caller', async () => {
        check.mockRejectedValue(new Error('offline'));

        const result = await checkForUpdates({ manual: true });

        expect(result.status).toBe('error');
    });

    test('stays silent when the update check itself fails', async () => {
        check.mockRejectedValue(new Error('offline'));

        await checkForUpdates();

        expect(ask).not.toHaveBeenCalled();
        expect(message).not.toHaveBeenCalled();
    });
});

describe('describeUpdateStatus', () => {
    test('describes each check result for the status card', () => {
        expect(describeUpdateStatus(null, 'v1.12.4')).toEqual({
            state: 'idle',
            title: 'Version v1.12.4',
            detail: 'Not checked for updates yet'
        });
        expect(describeUpdateStatus({ status: 'current' }, 'v1.12.4', '10:15')).toMatchObject({
            state: 'current',
            detail: 'Version v1.12.4 · checked at 10:15'
        });
        expect(
            describeUpdateStatus({ status: 'available', version: '1.12.6' }, 'v1.12.4', '10:15')
        ).toMatchObject({ state: 'available', title: 'Version 1.12.6 is available' });
        expect(describeUpdateStatus({ status: 'error' }, 'v1.12.4')).toMatchObject({
            state: 'error'
        });
    });

    test('treats a skipped check as not checked', () => {
        expect(describeUpdateStatus({ status: 'disabled' }, 'v1.12.4').state).toBe('idle');
    });
});
