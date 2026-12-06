/**
 * Tests for UI modules
 * Tests UIManager facade and sub-managers
 */

// Mock the tauri-bridge module
jest.mock('../src/js/tauri-bridge.js', () => ({
    isTauri: jest.fn(() => false),
    printWebview: (...args) =>
        jest.requireActual('../src/js/tauri-bridge.js').printWebview(...args),
    saveFileWithDialog: jest.fn(() => Promise.resolve(true)),
    openWithSystemViewer: jest.fn(() => Promise.resolve())
}));

// Mock DOMPurify
jest.mock('dompurify', () => {
    // DOMPurify is both an instance and a factory for further instances
    const purifier = jest.fn(() => purifier);
    purifier.sanitize = jest.fn((html) => html);
    purifier.addHook = jest.fn();
    return purifier;
});

import UIManager from '../src/js/UIManager.js';
import { ToastManager } from '../src/js/ui/ToastManager.js';
import { AttachmentModalManager } from '../src/js/ui/AttachmentModalManager.js';
import { MessageListRenderer } from '../src/js/ui/MessageListRenderer.js';
import { MessageContentRenderer } from '../src/js/ui/MessageContentRenderer.js';
import { isTauri, openWithSystemViewer, saveFileWithDialog } from '../src/js/tauri-bridge.js';
import { setPdfAttachmentOpenMode } from '../src/js/UserPreferences.js';

/**
 * Creates a mock message object for testing
 */
function createMockMessage(overrides = {}) {
    return {
        subject: 'Test Subject',
        senderName: 'John Doe',
        senderEmail: 'john@example.com',
        recipients: [
            { name: 'Jane Doe', email: 'jane@example.com', recipType: 'to' },
            { name: 'Bob Smith', email: 'bob@example.com', recipType: 'cc' }
        ],
        timestamp: new Date('2024-06-15T10:30:00Z'),
        bodyContent: 'Plain text body',
        bodyContentHTML: '<p>HTML body content</p>',
        fileName: 'test.msg',
        messageHash: 'hash123',
        attachments: [],
        ...overrides
    };
}

/**
 * Sets up the DOM structure required by UIManager
 */
function setupDOM() {
    document.body.innerHTML = `
        <div id="welcomeScreen" style="display: flex;"></div>
        <div id="appContainer" style="display: none;"></div>
        <div class="app-logo">
            <div class="app-actions">
                <div id="bulkMenu" class="bulk-menu">
                    <button id="bulkActionsToggle" class="theme-toggle bulk-toggle" aria-label="Download emails" aria-haspopup="dialog" aria-expanded="false" title="Download emails"></button>
                    <div id="bulkActions" class="bulk-actions-menu" aria-live="polite"></div>
                </div>
                <div id="themeMenu" class="theme-menu">
                    <button id="themeToggle" class="theme-toggle" aria-label="Settings" title="Settings"></button>
                    <div id="themeMenuDropdown" class="theme-menu-dropdown"></div>
                </div>
            </div>
        </div>
        <div id="selectionToolbar" class="selection-toolbar" aria-hidden="true">
            <span class="selection-toolbar-label"><span id="selectionToolbarCount">0</span> selected</span>
            <button type="button" id="selectionToolbarClear" class="selection-toolbar-link">Clear</button>
        </div>
        <div id="messageItems" role="listbox"></div>
        <div id="messageViewer"></div>
        <div class="drop-overlay"></div>
        <div id="attachmentModal">
            <div class="attachment-modal-backdrop"></div>
            <button id="attachmentModalClose"></button>
            <a id="attachmentModalDownload"></a>
            <button id="attachmentModalBack" style="display: none;"></button>
            <div id="attachmentModalZoomControls" hidden>
                <button id="attachmentModalZoomOut"></button>
                <button id="attachmentModalZoomReset"><span id="attachmentModalZoomValue">100%</span></button>
                <button id="attachmentModalZoomIn"></button>
            </div>
            <a id="attachmentModalSourceLink" hidden></a>
            <span id="attachmentModalFilename"></span>
            <div id="attachmentModalContent"></div>
            <button id="attachmentModalPrev" style="display: none;"></button>
            <button id="attachmentModalNext" style="display: none;"></button>
        </div>
    `;
}

describe('UIManager (Facade)', () => {
    let uiManager;
    let mockMessageHandler;

    beforeEach(() => {
        setupDOM();
        isTauri.mockReturnValue(false);
        openWithSystemViewer.mockClear();
        saveFileWithDialog.mockClear();

        mockMessageHandler = {
            getMessages: jest.fn(() => []),
            getCurrentMessage: jest.fn(() => null),
            setCurrentMessage: jest.fn(),
            isPinned: jest.fn(() => false),
            isSelected: jest.fn(() => false),
            getSelectedMessages: jest.fn(() => []),
            toggleSelection: jest.fn(),
            selectMessages: jest.fn(),
            clearSelection: jest.fn()
        };

        window.app = {
            showMessage: jest.fn(),
            togglePin: jest.fn(),
            deleteMessage: jest.fn()
        };

        uiManager = new UIManager(mockMessageHandler);
    });

    afterEach(() => {
        document.body.innerHTML = '';
        jest.clearAllMocks();
        delete window.app;
    });

    describe('constructor', () => {
        test('initializes sub-managers', () => {
            expect(uiManager.toasts).toBeInstanceOf(ToastManager);
            expect(uiManager.modal).toBeInstanceOf(AttachmentModalManager);
            expect(uiManager.messageList).toBeInstanceOf(MessageListRenderer);
            expect(uiManager.messageContent).toBeInstanceOf(MessageContentRenderer);
        });

        test('stores messageHandler reference', () => {
            expect(uiManager.messageHandler).toBe(mockMessageHandler);
        });

        test('gets screen element references', () => {
            expect(uiManager.welcomeScreen).toBe(document.getElementById('welcomeScreen'));
            expect(uiManager.appContainer).toBe(document.getElementById('appContainer'));
        });

        test('renders the empty bulk state when nothing is loaded', () => {
            expect(document.getElementById('bulkActions').textContent).toContain(
                'No emails loaded'
            );
        });
    });

    describe('setKeyboardManager', () => {
        test('sets keyboard manager and passes to modal', () => {
            const mockKeyboardManager = { setContext: jest.fn() };
            uiManager.setKeyboardManager(mockKeyboardManager);
            expect(uiManager.keyboardManager).toBe(mockKeyboardManager);
        });
    });

    describe('showWelcomeScreen', () => {
        test('shows welcome screen and hides app container', () => {
            uiManager.showAppContainer();
            uiManager.showWelcomeScreen();

            expect(uiManager.welcomeScreen.style.display).toBe('flex');
            expect(uiManager.appContainer.style.display).toBe('none');
        });
    });

    describe('showAppContainer', () => {
        test('hides welcome screen and shows app container', () => {
            uiManager.showAppContainer();

            expect(uiManager.welcomeScreen.style.display).toBe('none');
            expect(uiManager.appContainer.style.display).toBe('flex');
        });
    });

    describe('updateMessageList', () => {
        test('delegates to messageList.render', () => {
            const spy = jest.spyOn(uiManager.messageList, 'render');
            uiManager.updateMessageList();
            expect(spy).toHaveBeenCalled();
        });
    });

    describe('showMessage', () => {
        test('delegates to messageContent.render and updates list', () => {
            const renderSpy = jest.spyOn(uiManager.messageContent, 'render');
            const updateSpy = jest.spyOn(uiManager, 'updateMessageList');
            const message = createMockMessage();

            uiManager.showMessage(message);

            expect(renderSpy).toHaveBeenCalledWith(message);
            expect(updateSpy).toHaveBeenCalled();
        });
    });

    describe('Drop overlay', () => {
        test('showDropOverlay adds active class', () => {
            uiManager.showAppContainer();
            uiManager.showDropOverlay();
            expect(uiManager.dropOverlay.classList.contains('active')).toBe(true);
        });

        test('shows the dragged file count on the overlay', () => {
            document.body.insertAdjacentHTML('beforeend', '<span id="dropOverlayCount"></span>');
            uiManager.showAppContainer();

            uiManager.showDropOverlay(1);
            expect(document.getElementById('dropOverlayCount').textContent).toBe('1 file');

            uiManager.hideDropOverlay();
            expect(document.getElementById('dropOverlayCount').textContent).toBe('');
        });

        test('highlights the welcome drop zone instead of the overlay', () => {
            document.body.insertAdjacentHTML('beforeend', '<span id="welcomeDropCount"></span>');

            uiManager.showDropOverlay(3);

            expect(uiManager.dropOverlay.classList.contains('active')).toBe(false);
            expect(uiManager.welcomeScreen.classList.contains('is-drag-over')).toBe(true);
            expect(document.getElementById('welcomeDropCount').textContent).toBe('3 files');

            uiManager.hideDropOverlay();
            expect(uiManager.welcomeScreen.classList.contains('is-drag-over')).toBe(false);
            expect(document.getElementById('welcomeDropCount').textContent).toBe('');
        });

        test('hideDropOverlay removes active class', () => {
            uiManager.dropOverlay.classList.add('active');
            uiManager.hideDropOverlay();
            expect(uiManager.dropOverlay.classList.contains('active')).toBe(false);
        });
    });

    describe('Toast notifications', () => {
        test('showToast delegates to toasts.show', () => {
            const spy = jest.spyOn(uiManager.toasts, 'show');
            uiManager.showToast('Test', 'info', 3000);
            expect(spy).toHaveBeenCalledWith('Test', 'info', 3000);
        });

        test('showError delegates to toasts.error', () => {
            const spy = jest.spyOn(uiManager.toasts, 'error');
            uiManager.showError('Error');
            expect(spy).toHaveBeenCalledWith('Error', 5000);
        });

        test('showWarning delegates to toasts.warning', () => {
            const spy = jest.spyOn(uiManager.toasts, 'warning');
            uiManager.showWarning('Warning');
            expect(spy).toHaveBeenCalledWith('Warning', 4000);
        });

        test('showInfo delegates to toasts.info', () => {
            const spy = jest.spyOn(uiManager.toasts, 'info');
            uiManager.showInfo('Info');
            expect(spy).toHaveBeenCalledWith('Info', 3000);
        });
    });

    describe('Attachment modal', () => {
        test('openAttachmentModal delegates to modal.open', () => {
            const spy = jest.spyOn(uiManager.modal, 'open');
            const attachment = {
                fileName: 'test.png',
                attachMimeTag: 'image/png',
                contentBase64: 'data:'
            };
            uiManager.openAttachmentModal(attachment);
            expect(spy).toHaveBeenCalledWith(attachment);
        });

        test('closeAttachmentModal delegates to modal.close', () => {
            const spy = jest.spyOn(uiManager.modal, 'close');
            uiManager.closeAttachmentModal();
            expect(spy).toHaveBeenCalled();
        });

        test('showPrevAttachment delegates to modal', () => {
            const spy = jest.spyOn(uiManager.modal, 'showPrevAttachment');
            uiManager.showPrevAttachment();
            expect(spy).toHaveBeenCalled();
        });

        test('showNextAttachment delegates to modal', () => {
            const spy = jest.spyOn(uiManager.modal, 'showNextAttachment');
            uiManager.showNextAttachment();
            expect(spy).toHaveBeenCalled();
        });
    });

    describe('Event delegation', () => {
        test('clicking message item calls app.showMessage', () => {
            mockMessageHandler.getMessages.mockReturnValue([createMockMessage()]);
            uiManager.updateMessageList();

            document.querySelector('[data-message-index]').click();

            expect(window.app.showMessage).toHaveBeenCalledWith(0);
        });

        test('default message list keeps checkboxes inert outside selection mode', () => {
            mockMessageHandler.getMessages.mockReturnValue([createMockMessage()]);
            uiManager.updateMessageList();

            const messageItems = document.getElementById('messageItems');
            const checkbox = document.querySelector('.message-select-input');
            const control = document.querySelector('.message-select-control');

            expect(messageItems.classList.contains('selection-mode')).toBe(false);
            expect(checkbox).not.toBeNull();
            expect(checkbox.getAttribute('tabindex')).toBe('-1');
            expect(control.getAttribute('aria-hidden')).toBe('true');
        });

        test('modified message click toggles selection without opening the message', () => {
            const message = createMockMessage();
            let selectedMessages = [];
            mockMessageHandler.getMessages.mockReturnValue([message]);
            mockMessageHandler.getSelectedMessages.mockImplementation(() => selectedMessages);
            mockMessageHandler.toggleSelection.mockImplementation((selectedMessage) => {
                selectedMessages = [selectedMessage];
            });
            uiManager.updateMessageList();

            document.querySelector('[data-message-index]').dispatchEvent(
                new MouseEvent('click', {
                    bubbles: true,
                    cancelable: true,
                    ctrlKey: true
                })
            );

            expect(mockMessageHandler.toggleSelection).toHaveBeenCalledWith(message);
            expect(window.app.showMessage).not.toHaveBeenCalled();
            expect(uiManager.messageList.selectionMode).toBe(true);
            expect(document.querySelector('.message-select-input')).not.toBeNull();
        });

        test('first modified click includes the active message in selection', () => {
            const activeMessage = createMockMessage({
                subject: 'Active Subject',
                messageHash: 'active-hash'
            });
            const clickedMessage = createMockMessage({
                subject: 'Clicked Subject',
                messageHash: 'clicked-hash'
            });
            let selectedMessages = [];
            mockMessageHandler.getMessages.mockReturnValue([activeMessage, clickedMessage]);
            mockMessageHandler.getCurrentMessage.mockReturnValue(activeMessage);
            mockMessageHandler.getSelectedMessages.mockImplementation(() => selectedMessages);
            mockMessageHandler.selectMessages.mockImplementation((messages) => {
                selectedMessages = messages;
            });
            uiManager.updateMessageList();

            document.querySelector('[data-message-index="1"]').dispatchEvent(
                new MouseEvent('click', {
                    bubbles: true,
                    cancelable: true,
                    metaKey: true
                })
            );

            expect(mockMessageHandler.selectMessages).toHaveBeenCalledWith([
                activeMessage,
                clickedMessage
            ]);
            expect(mockMessageHandler.toggleSelection).not.toHaveBeenCalled();
            expect(window.app.showMessage).not.toHaveBeenCalled();
            expect(uiManager.messageList.selectionMode).toBe(true);
        });

        test('bulk menu toggle opens the popup', () => {
            document.getElementById('bulkActionsToggle').click();

            expect(document.getElementById('bulkMenu').classList.contains('active')).toBe(true);
            expect(document.getElementById('bulkActionsToggle').getAttribute('aria-expanded')).toBe(
                'true'
            );
        });

        test('clicking pin button calls app.togglePin', () => {
            const viewer = document.getElementById('messageViewer');
            viewer.innerHTML = '<button data-action="pin" data-index="0">Pin</button>';

            viewer.querySelector('[data-action="pin"]').click();

            expect(window.app.togglePin).toHaveBeenCalledWith(0);
        });

        test('clicking delete button calls app.deleteMessage', () => {
            const viewer = document.getElementById('messageViewer');
            viewer.innerHTML = '<button data-action="delete" data-index="0">Delete</button>';

            viewer.querySelector('[data-action="delete"]').click();

            expect(window.app.deleteMessage).toHaveBeenCalledWith(0);
        });

        test('clicking toggle-export-menu opens the export menu', () => {
            const viewer = document.getElementById('messageViewer');
            viewer.innerHTML = `
                <div class="message-export-menu">
                    <button data-action="toggle-export-menu" data-index="0">Export</button>
                    <div class="message-export-dropdown"></div>
                </div>
            `;

            viewer.querySelector('[data-action="toggle-export-menu"]').click();

            expect(viewer.querySelector('.message-export-menu').classList.contains('active')).toBe(
                true
            );
        });

        test('clicking export-message calls exportMessage with the selected message and format', () => {
            const message = createMockMessage({
                _rawBuffer: new Uint8Array([1, 2, 3]).buffer,
                _fileType: 'msg'
            });
            mockMessageHandler.getMessages.mockReturnValue([message]);

            const spy = jest.spyOn(uiManager, 'exportMessage').mockResolvedValue();
            const viewer = document.getElementById('messageViewer');
            viewer.innerHTML =
                '<button data-action="export-message" data-index="0" data-format="eml">Export</button>';

            viewer.querySelector('[data-action="export-message"]').click();

            expect(spy).toHaveBeenCalledWith(message, 'eml');
        });

        test('bulk toolbar can select visible search results', () => {
            const message = createMockMessage();
            mockMessageHandler.getMessages.mockReturnValue([message]);
            uiManager.searchManager.currentQuery = 'test';
            uiManager.messageList.renderFiltered([message]);
            uiManager.updateBulkActions();

            document.querySelector('[data-bulk-action="select-visible"]').click();

            expect(mockMessageHandler.selectMessages).toHaveBeenCalledWith([message]);
        });
    });

    describe('Printing', () => {
        let printSpy;

        beforeEach(() => {
            printSpy = jest.fn();
            window.print = printSpy;
        });

        afterEach(() => {
            delete window.print;
        });

        test('clicking print-message calls printMessage', () => {
            const spy = jest.spyOn(uiManager, 'printMessage').mockImplementation(() => {});
            const viewer = document.getElementById('messageViewer');
            viewer.innerHTML = '<button data-action="print-message" data-index="0">Print</button>';

            viewer.querySelector('[data-action="print-message"]').click();

            expect(spy).toHaveBeenCalled();
        });

        test('rendered message header contains a print button', () => {
            const message = createMockMessage();
            mockMessageHandler.getMessages.mockReturnValue([message]);

            uiManager.showMessage(message);

            expect(document.querySelector('[data-action="print-message"]')).not.toBeNull();
        });

        test('printMessage opens the print dialog for the current message', async () => {
            mockMessageHandler.getCurrentMessage.mockReturnValue(createMockMessage());

            uiManager.printMessage();
            await Promise.resolve();

            expect(printSpy).toHaveBeenCalledTimes(1);
        });

        test('printMessage shows a hint when no message is displayed', async () => {
            const showInfoSpy = jest.spyOn(uiManager, 'showInfo').mockImplementation(() => {});

            uiManager.printMessage();
            await Promise.resolve();

            expect(printSpy).not.toHaveBeenCalled();
            expect(showInfoSpy).toHaveBeenCalledWith('Select a message to print');
        });

        test('printMessage reports a rejected native print call', async () => {
            mockMessageHandler.getCurrentMessage.mockReturnValue(createMockMessage());
            window.print = jest.fn(() => Promise.reject(new Error('not allowed')));
            const showErrorSpy = jest.spyOn(uiManager, 'showError').mockImplementation(() => {});
            const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

            uiManager.printMessage();
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(showErrorSpy).toHaveBeenCalledWith('Failed to open print dialog');
            consoleSpy.mockRestore();
        });

        test('uses the message subject as document title while printing', () => {
            const listeners = {};
            const addListenerSpy = jest
                .spyOn(window, 'addEventListener')
                .mockImplementation((type, listener) => {
                    listeners[type] = listener;
                });
            new UIManager(mockMessageHandler);
            addListenerSpy.mockRestore();
            mockMessageHandler.getCurrentMessage.mockReturnValue(
                createMockMessage({ subject: 'Quarterly report' })
            );
            document.title = 'msgReader';

            listeners.beforeprint();
            expect(document.title).toBe('Quarterly report');

            listeners.afterprint();
            expect(document.title).toBe('msgReader');
        });
    });

    describe('Message exports', () => {
        test('uses Tauri save dialog for EML exports', async () => {
            isTauri.mockReturnValue(true);
            const showInfoSpy = jest.spyOn(uiManager, 'showInfo').mockImplementation(() => {});
            const message = createMockMessage({
                _rawBuffer: new Uint8Array([0x41, 0x42, 0x43]).buffer,
                _fileType: 'msg'
            });

            await uiManager.exportMessage(message, 'eml');

            expect(saveFileWithDialog).toHaveBeenCalledWith(
                expect.stringMatching(/^data:message\/rfc822;charset=utf-8;base64,/),
                'test.eml'
            );
            expect(showInfoSpy).toHaveBeenCalledWith('EML exported successfully');
        });

        test('shows selected bulk scope only when messages are selected', () => {
            const message = createMockMessage();
            mockMessageHandler.getSelectedMessages.mockReturnValue([message]);

            uiManager.updateBulkActions();

            expect(document.getElementById('bulkActions').textContent).toContain('1 selected');
            expect(document.getElementById('bulkActions').textContent).not.toContain('visible');
        });

        test('shows visible bulk scope when search is active and nothing is selected', () => {
            const message = createMockMessage();
            mockMessageHandler.getMessages.mockReturnValue([message]);
            uiManager.searchManager.currentQuery = 'test';
            uiManager.messageList.renderFiltered([message]);

            uiManager.updateBulkActions();

            const text = document.getElementById('bulkActions').textContent;
            expect(text).toContain('1 visible');
            expect(text).toContain('Export as EML');
            expect(text).toContain('Select all 1');
        });

        test('shows all loaded messages as the default bulk scope', () => {
            const message = createMockMessage();
            mockMessageHandler.getMessages.mockReturnValue([message]);
            uiManager.messageList.renderFiltered([message]);

            uiManager.updateBulkActions();

            const text = document.getElementById('bulkActions').textContent;
            expect(text).toContain('All 1 email');
            expect(text).toContain('Export as EML');
            expect(text).toContain('Export as HTML');
        });

        test('downloads selected messages as a ZIP', async () => {
            const message = createMockMessage({
                _rawBuffer: new Uint8Array([0x41, 0x42, 0x43]).buffer,
                _fileType: 'msg'
            });
            mockMessageHandler.getSelectedMessages.mockReturnValue([message]);
            const downloadSpy = jest.spyOn(uiManager, 'downloadBlob').mockResolvedValue();

            await uiManager.downloadBulkZip();

            expect(downloadSpy).toHaveBeenCalledWith(
                expect.any(Blob),
                expect.stringMatching(/^msgReader-selected-eml-\d{4}-\d{2}-\d{2}\.zip$/),
                'ZIP exported successfully',
                'Failed to export ZIP'
            );
        });

        test('downloads all messages as the default bulk ZIP', async () => {
            const message = createMockMessage({
                _rawBuffer: new Uint8Array([0x41, 0x42, 0x43]).buffer,
                _fileType: 'msg'
            });
            mockMessageHandler.getMessages.mockReturnValue([message]);
            const downloadSpy = jest.spyOn(uiManager, 'downloadBlob').mockResolvedValue();

            await uiManager.downloadBulkZip();

            expect(downloadSpy).toHaveBeenCalledWith(
                expect.any(Blob),
                expect.stringMatching(/^msgReader-all-eml-\d{4}-\d{2}-\d{2}\.zip$/),
                'ZIP exported successfully',
                'Failed to export ZIP'
            );
        });
    });

    describe('Edge cases', () => {
        test('handles missing DOM elements gracefully', () => {
            document.body.innerHTML = '';
            expect(() => new UIManager(mockMessageHandler)).not.toThrow();
        });
    });
});

describe('ToastManager', () => {
    let toasts;

    beforeEach(() => {
        document.body.innerHTML = '';
        toasts = new ToastManager();
    });

    afterEach(() => {
        document.body.innerHTML = '';
        jest.useRealTimers();
    });

    test('creates toast container', () => {
        toasts.show('Test', 'info');
        expect(document.getElementById('toast-container')).toBeTruthy();
    });

    test('creates toast with message', () => {
        toasts.show('Test message', 'info');
        expect(document.querySelector('.toast').textContent).toContain('Test message');
    });

    test('applies error styling', () => {
        toasts.error('Error');
        const toast = document.querySelector('.toast');
        expect(toast.classList.contains('toast-error')).toBe(true);
        expect(toast.className).toContain('bg-red-500');
    });

    test('applies warning styling', () => {
        toasts.warning('Warning');
        const toast = document.querySelector('.toast');
        expect(toast.classList.contains('toast-warning')).toBe(true);
        expect(toast.className).toContain('bg-yellow-500');
    });

    test('applies info styling', () => {
        toasts.info('Info');
        const toast = document.querySelector('.toast');
        expect(toast.classList.contains('toast-info')).toBe(true);
        expect(toast.className).toContain('bg-blue-500');
    });

    test('auto-dismisses after duration', () => {
        jest.useFakeTimers();
        toasts.show('Test', 'info', 1000);

        expect(document.querySelector('.toast')).toBeTruthy();
        jest.advanceTimersByTime(1300);
        expect(document.querySelector('.toast')).toBeFalsy();
    });

    test('close button removes toast', () => {
        jest.useFakeTimers();
        toasts.show('Test', 'info', 10000);

        document.querySelector('[data-action="close-toast"]').click();
        jest.advanceTimersByTime(300);

        expect(document.querySelector('.toast')).toBeFalsy();
    });

    test('multiple toasts can be displayed', () => {
        toasts.show('First', 'info');
        toasts.show('Second', 'info');
        toasts.show('Third', 'info');

        expect(document.querySelectorAll('.toast').length).toBe(3);
    });
});

describe('AttachmentModalManager', () => {
    let modal;
    let loadImageDimensions;

    beforeEach(() => {
        document.body.innerHTML = `
            <div id="attachmentModal">
                <div class="attachment-modal-backdrop"></div>
                <button id="attachmentModalClose"></button>
                <a id="attachmentModalDownload"></a>
                <button id="attachmentModalBack" style="display: none;"></button>
                <div id="attachmentModalZoomControls" hidden>
                    <button id="attachmentModalZoomOut"></button>
                    <button id="attachmentModalZoomReset"><span id="attachmentModalZoomValue">100%</span></button>
                    <button id="attachmentModalZoomIn"></button>
                </div>
                <a id="attachmentModalSourceLink" hidden></a>
                <span id="attachmentModalFilename"></span>
                <div id="attachmentModalContent"></div>
                <button id="attachmentModalPrev" style="display: none;"></button>
                <button id="attachmentModalNext" style="display: none;"></button>
            </div>
        `;
        isTauri.mockReturnValue(false);
        modal = new AttachmentModalManager(jest.fn());
        loadImageDimensions = (image, { naturalWidth = 1200, naturalHeight = 600 } = {}) => {
            Object.defineProperty(image, 'naturalWidth', {
                configurable: true,
                value: naturalWidth
            });
            Object.defineProperty(image, 'naturalHeight', {
                configurable: true,
                value: naturalHeight
            });
            image.dispatchEvent(new Event('load'));
        };
    });

    afterEach(() => {
        document.body.innerHTML = '';
    });

    describe('MIME type detection', () => {
        test('isPreviewableImage', () => {
            expect(modal.isPreviewableImage('image/jpeg')).toBe(true);
            expect(modal.isPreviewableImage('image/png')).toBe(true);
            expect(modal.isPreviewableImage('IMAGE/GIF')).toBe(true);
            expect(modal.isPreviewableImage('application/pdf')).toBe(false);
            expect(modal.isPreviewableImage(null)).toBe(false);
        });

        test('isPdf', () => {
            expect(modal.isPdf('application/pdf')).toBe(true);
            expect(modal.isPdf('APPLICATION/PDF')).toBe(true);
            expect(modal.isPdf('application/octet-stream', 'report.pdf')).toBe(true);
            expect(modal.isPdf('', 'report.pdf')).toBe(true);
            expect(modal.isPdf('image/png')).toBe(false);
            expect(modal.isPdf('image/png', 'report.pdf')).toBe(false);
            expect(modal.isPdf(null)).toBe(false);
        });

        test('isText', () => {
            expect(modal.isText('text/plain')).toBe(true);
            expect(modal.isText('text/html')).toBe(true);
            expect(modal.isText('application/json')).toBe(true);
            expect(modal.isText('application/xml')).toBe(true);
            expect(modal.isText('application/javascript')).toBe(true);
            expect(modal.isText('application/x-diff')).toBe(true);
            expect(modal.isText('application/octet-stream')).toBe(false);
            expect(modal.isText(null)).toBe(false);
        });

        test('isPreviewable', () => {
            expect(modal.isPreviewable('image/png')).toBe(true);
            expect(modal.isPreviewable('application/pdf')).toBe(true);
            expect(modal.isPreviewable('text/plain')).toBe(true);
            expect(modal.isPreviewable('application/octet-stream')).toBe(false);
        });
    });

    describe('open and close', () => {
        const attachment = {
            fileName: 'test.png',
            attachMimeTag: 'image/png',
            contentBase64: 'data:image/png;base64,abc'
        };

        test('open shows modal', () => {
            modal.setAttachments([attachment]);
            modal.open(attachment);
            expect(modal.attachmentModal.classList.contains('active')).toBe(true);
        });

        test('open prevents body scroll', () => {
            modal.setAttachments([attachment]);
            modal.open(attachment);
            expect(document.body.style.overflow).toBe('hidden');
        });

        test('open sets keyboard context', () => {
            const mockKb = { setContext: jest.fn() };
            modal.setKeyboardManager(mockKb);
            modal.setAttachments([attachment]);
            modal.open(attachment);
            expect(mockKb.setContext).toHaveBeenCalledWith('modal');
        });

        test('close removes active class', () => {
            modal.attachmentModal.classList.add('active');
            modal.close();
            expect(modal.attachmentModal.classList.contains('active')).toBe(false);
        });

        test('close restores body scroll', () => {
            document.body.style.overflow = 'hidden';
            modal.close();
            expect(document.body.style.overflow).toBe('');
        });

        test('close clears content', () => {
            modal.attachmentModalContent.innerHTML = '<img>';
            modal.close();
            expect(modal.attachmentModalContent.innerHTML).toBe('');
        });

        test('openInlineImage reuses matching attachments', () => {
            modal.setAttachments([attachment]);
            modal.openInlineImage({ source: attachment.contentBase64, fileName: 'ignored.png' });

            expect(modal.attachmentModal.classList.contains('active')).toBe(true);
            expect(modal.attachmentModalFilename.textContent).toBe('test.png');
            expect(modal.previewableAttachments).toHaveLength(1);
        });

        test('openInlineImage creates synthetic preview attachments when needed', () => {
            modal.openInlineImage({
                source: 'data:image/gif;base64,abc',
                fileName: 'inline-preview'
            });

            expect(modal.attachmentModal.classList.contains('active')).toBe(true);
            expect(modal.previewableAttachments).toHaveLength(1);
            expect(modal.previewableAttachments[0].fileName).toBe('inline-preview.gif');
            expect(modal.attachmentModalContent.querySelector('img').src).toContain(
                'data:image/gif;base64,abc'
            );
        });
    });

    describe('renderAttachmentPreview', () => {
        test('sets filename', () => {
            const att = {
                fileName: 'doc.pdf',
                attachMimeTag: 'application/pdf',
                contentBase64: 'data:'
            };
            modal.setAttachments([att]);
            modal.renderAttachmentPreview(att);
            expect(modal.attachmentModalFilename.textContent).toBe('doc.pdf');
        });

        test('sets download link', () => {
            const att = {
                fileName: 'test.png',
                attachMimeTag: 'image/png',
                contentBase64: 'data:image/png;base64,abc'
            };
            modal.setAttachments([att]);
            modal.renderAttachmentPreview(att);
            expect(modal.attachmentModalDownload.href).toContain('data:image/png');
            expect(modal.attachmentModalDownload.download).toBe('test.png');
        });

        test('creates img for images', () => {
            const att = {
                fileName: 'test.png',
                attachMimeTag: 'image/png',
                contentBase64: 'data:image/png;base64,abc'
            };
            modal.setAttachments([att]);
            modal.renderAttachmentPreview(att);
            expect(modal.attachmentModalContent.querySelector('img')).toBeTruthy();
        });

        test('shows zoom controls for image previews', () => {
            const att = {
                fileName: 'test.png',
                attachMimeTag: 'image/png',
                contentBase64: 'data:image/png;base64,abc'
            };
            modal.setAttachments([att]);
            modal.renderAttachmentPreview(att);

            const image = modal.attachmentModalContent.querySelector('img');
            loadImageDimensions(image);

            expect(modal.attachmentModalZoomControls.hidden).toBe(false);
            expect(modal.attachmentModalZoomValue.textContent).toBe('100%');
            expect(modal.attachmentModalZoomOut.disabled).toBe(true);
        });

        test('hides zoom controls for non-image previews', () => {
            const att = {
                fileName: 'test.pdf',
                attachMimeTag: 'application/pdf',
                contentBase64: 'data:application/pdf;base64,abc'
            };
            modal.setAttachments([att]);
            modal.renderAttachmentPreview(att);

            expect(modal.attachmentModalZoomControls.hidden).toBe(true);
        });

        test('shows the original link action for linked inline images', () => {
            const att = {
                fileName: 'test.png',
                attachMimeTag: 'image/png',
                contentBase64: 'data:image/png;base64,abc'
            };
            modal.setInlineImageMetadata(att.contentBase64, {
                linkHref: 'https://example.com/details'
            });
            modal.setAttachments([att]);
            modal.renderAttachmentPreview(att);

            expect(modal.attachmentModalSourceLink.hidden).toBe(false);
            expect(modal.attachmentModalSourceLink.href).toBe('https://example.com/details');
        });

        test('hides the original link action when no source link exists', () => {
            const att = {
                fileName: 'test.png',
                attachMimeTag: 'image/png',
                contentBase64: 'data:image/png;base64,abc'
            };
            modal.setAttachments([att]);
            modal.renderAttachmentPreview(att);

            expect(modal.attachmentModalSourceLink.hidden).toBe(true);
        });

        test('zooms image previews with the toolbar controls', () => {
            const att = {
                fileName: 'test.png',
                attachMimeTag: 'image/png',
                contentBase64: 'data:image/png;base64,abc'
            };
            modal.setAttachments([att]);
            modal.renderAttachmentPreview(att);

            const image = modal.attachmentModalContent.querySelector('img');
            loadImageDimensions(image);

            modal.attachmentModalZoomIn.click();

            expect(modal.imageZoomLevel).toBe(1.25);
            expect(modal.attachmentModalZoomValue.textContent).toBe('125%');
            expect(image.style.width).toBe('1200px');

            modal.attachmentModalZoomReset.click();

            expect(modal.imageZoomLevel).toBe(1);
            expect(modal.attachmentModalZoomValue.textContent).toBe('100%');
            expect(image.style.width).toBe('960px');
        });

        test('supports Ctrl+wheel zoom for image previews', () => {
            const att = {
                fileName: 'test.png',
                attachMimeTag: 'image/png',
                contentBase64: 'data:image/png;base64,abc'
            };
            modal.setAttachments([att]);
            modal.renderAttachmentPreview(att);

            const image = modal.attachmentModalContent.querySelector('img');
            loadImageDimensions(image);

            const preventDefault = jest.fn();
            modal.handleModalWheel({ ctrlKey: true, metaKey: false, deltaY: -120, preventDefault });

            expect(preventDefault).toHaveBeenCalled();
            expect(modal.imageZoomLevel).toBe(1.25);
        });

        test('resets image zoom when switching previews', () => {
            const first = {
                fileName: 'first.png',
                attachMimeTag: 'image/png',
                contentBase64: 'data:image/png;base64,first'
            };
            const second = {
                fileName: 'second.png',
                attachMimeTag: 'image/png',
                contentBase64: 'data:image/png;base64,second'
            };
            modal.setAttachments([first, second]);

            modal.renderAttachmentPreview(first);
            loadImageDimensions(modal.attachmentModalContent.querySelector('img'));
            modal.attachmentModalZoomIn.click();

            modal.renderAttachmentPreview(second);
            loadImageDimensions(modal.attachmentModalContent.querySelector('img'), {
                naturalWidth: 800,
                naturalHeight: 800
            });

            expect(modal.imageZoomLevel).toBe(1);
            expect(modal.attachmentModalZoomValue.textContent).toBe('100%');
            expect(modal.attachmentModalZoomOut.disabled).toBe(true);
        });

        test('creates object for PDFs', () => {
            const att = {
                fileName: 'test.pdf',
                attachMimeTag: 'application/pdf',
                contentBase64: 'data:application/pdf;base64,abc'
            };
            modal.setAttachments([att]);
            modal.renderAttachmentPreview(att);
            const object = modal.attachmentModalContent.querySelector('object');
            expect(object).toBeTruthy();
            expect(object.data).toBe('blob:mock-object-url');
        });

        test('creates pre for text', () => {
            const att = {
                fileName: 'test.txt',
                attachMimeTag: 'text/plain',
                contentBase64: 'data:text/plain;base64,SGVsbG8='
            };
            modal.setAttachments([att]);
            modal.renderAttachmentPreview(att);
            const pre = modal.attachmentModalContent.querySelector('pre');
            expect(pre).toBeTruthy();
            expect(pre.textContent).toBe('Hello');
        });

        test('decodes text previews using data URL charset', () => {
            const base64 = Buffer.from('Freundliche Gr\xFC\xDFe', 'binary').toString('base64');
            const att = {
                fileName: 'test.txt',
                attachMimeTag: 'text/plain',
                contentBase64: `data:text/plain;charset=windows-1252;base64,${base64}`
            };
            modal.setAttachments([att]);
            modal.renderAttachmentPreview(att);
            const pre = modal.attachmentModalContent.querySelector('pre');
            expect(pre.textContent).toBe('Freundliche Grüße');
        });
    });

    describe('navigation', () => {
        const attachments = [
            {
                fileName: '1.png',
                attachMimeTag: 'image/png',
                contentBase64: 'data:image/png;base64,1'
            },
            {
                fileName: '2.png',
                attachMimeTag: 'image/png',
                contentBase64: 'data:image/png;base64,2'
            },
            {
                fileName: '3.png',
                attachMimeTag: 'image/png',
                contentBase64: 'data:image/png;base64,3'
            }
        ];

        test('showNextAttachment advances', () => {
            modal.setAttachments(attachments);
            modal.open(attachments[0]);
            modal.showNextAttachment();
            expect(modal.currentAttachmentIndex).toBe(1);
        });

        test('showNextAttachment does not exceed list', () => {
            modal.setAttachments(attachments);
            modal.open(attachments[2]);
            modal.showNextAttachment();
            expect(modal.currentAttachmentIndex).toBe(2);
        });

        test('showPrevAttachment decrements', () => {
            modal.setAttachments(attachments);
            modal.open(attachments[1]);
            modal.showPrevAttachment();
            expect(modal.currentAttachmentIndex).toBe(0);
        });

        test('showPrevAttachment does not go below zero', () => {
            modal.setAttachments(attachments);
            modal.open(attachments[0]);
            modal.showPrevAttachment();
            expect(modal.currentAttachmentIndex).toBe(0);
        });

        test('updateNavButtons hides prev at start', () => {
            modal.setAttachments(attachments);
            modal.open(attachments[0]);
            expect(modal.attachmentModalPrev.style.display).toBe('none');
            expect(modal.attachmentModalNext.style.display).toBe('flex');
        });

        test('updateNavButtons hides next at end', () => {
            modal.setAttachments(attachments);
            modal.open(attachments[2]);
            expect(modal.attachmentModalPrev.style.display).toBe('flex');
            expect(modal.attachmentModalNext.style.display).toBe('none');
        });

        test('updateNavButtons shows both in middle', () => {
            modal.setAttachments(attachments);
            modal.open(attachments[1]);
            expect(modal.attachmentModalPrev.style.display).toBe('flex');
            expect(modal.attachmentModalNext.style.display).toBe('flex');
        });
    });

    describe('event listeners', () => {
        test('close button closes modal', () => {
            modal.attachmentModal.classList.add('active');
            modal.attachmentModalClose.click();
            expect(modal.attachmentModal.classList.contains('active')).toBe(false);
        });

        test('backdrop click closes modal', () => {
            modal.attachmentModal.classList.add('active');
            modal.attachmentModalBackdrop.click();
            expect(modal.attachmentModal.classList.contains('active')).toBe(false);
        });

        test('prev button navigates', () => {
            const attachments = [
                {
                    fileName: '1.png',
                    attachMimeTag: 'image/png',
                    contentBase64: 'data:image/png;base64,1'
                },
                {
                    fileName: '2.png',
                    attachMimeTag: 'image/png',
                    contentBase64: 'data:image/png;base64,2'
                }
            ];
            modal.setAttachments(attachments);
            modal.open(attachments[1]);
            modal.attachmentModalPrev.click();
            expect(modal.currentAttachmentIndex).toBe(0);
        });

        test('next button navigates', () => {
            const attachments = [
                {
                    fileName: '1.png',
                    attachMimeTag: 'image/png',
                    contentBase64: 'data:image/png;base64,1'
                },
                {
                    fileName: '2.png',
                    attachMimeTag: 'image/png',
                    contentBase64: 'data:image/png;base64,2'
                }
            ];
            modal.setAttachments(attachments);
            modal.open(attachments[0]);
            modal.attachmentModalNext.click();
            expect(modal.currentAttachmentIndex).toBe(1);
        });
    });

    describe('Tauri PDF handling', () => {
        test('previews PDF in app by default in Tauri', () => {
            isTauri.mockReturnValue(true);
            const pdfAtt = {
                fileName: 'test.pdf',
                attachMimeTag: 'application/pdf',
                contentBase64: 'data:application/pdf;base64,abc'
            };
            modal.open(pdfAtt);
            expect(openWithSystemViewer).not.toHaveBeenCalled();
            expect(modal.attachmentModal.classList.contains('active')).toBe(true);
            expect(modal.attachmentModalContent.querySelector('object')).toBeTruthy();
        });

        test('opens PDF with system viewer in Tauri when preference is external', () => {
            isTauri.mockReturnValue(true);
            setPdfAttachmentOpenMode('external');
            const pdfAtt = {
                fileName: 'test.pdf',
                attachMimeTag: 'application/pdf',
                contentBase64: 'data:application/pdf;base64,abc'
            };
            modal.open(pdfAtt);
            expect(openWithSystemViewer).toHaveBeenCalledWith(
                'data:application/pdf;base64,abc',
                'test.pdf'
            );
            expect(modal.attachmentModal.classList.contains('active')).toBe(false);
        });
    });
});

describe('MessageListRenderer', () => {
    let renderer;
    let mockHandler;
    let container;

    beforeEach(() => {
        container = document.createElement('div');
        container.id = 'messageItems';
        container.setAttribute('role', 'listbox');
        document.body.appendChild(container);

        mockHandler = {
            getCurrentMessage: jest.fn(() => null),
            getMessages: jest.fn(() => []),
            isPinned: jest.fn(() => false)
        };

        renderer = new MessageListRenderer(container, mockHandler);
    });

    afterEach(() => {
        document.body.innerHTML = '';
    });

    test('renders empty list', () => {
        renderer.render();
        // Virtual list creates its own DOM structure, but no message items
        expect(container.querySelectorAll('.message-item').length).toBe(0);
    });

    test('renders message items', () => {
        mockHandler.getMessages.mockReturnValue([
            createMockMessage({ subject: 'Test 1' }),
            createMockMessage({ subject: 'Test 2' })
        ]);
        renderer.render();
        expect(container.querySelectorAll('.message-item').length).toBe(2);
    });

    test('marks active message', () => {
        const msg = createMockMessage();
        mockHandler.getMessages.mockReturnValue([msg]);
        mockHandler.getCurrentMessage.mockReturnValue(msg);
        renderer.render();
        expect(container.querySelector('.message-item').classList.contains('active')).toBe(true);
    });

    test('marks pinned messages', () => {
        mockHandler.getMessages.mockReturnValue([createMockMessage()]);
        mockHandler.isPinned.mockReturnValue(true);
        renderer.render();
        expect(container.querySelector('.message-item').classList.contains('pinned')).toBe(true);
    });

    test('shows attachment icon for messages with attachments', () => {
        mockHandler.getMessages.mockReturnValue([
            createMockMessage({ attachments: [{ fileName: 'att.pdf' }] })
        ]);
        renderer.render();
        expect(container.querySelector('.attachment-icon')).toBeTruthy();
    });

    test('does not show attachment icon for inline attachments only', () => {
        mockHandler.getMessages.mockReturnValue([
            createMockMessage({
                attachments: [
                    { fileName: 'inline.png', attachMimeTag: 'image/png', pidContentId: 'cid123' }
                ]
            })
        ]);
        renderer.render();
        expect(container.querySelector('.attachment-icon')).toBeFalsy();
    });

    test('sets data-message-index attribute', () => {
        mockHandler.getMessages.mockReturnValue([
            createMockMessage(),
            createMockMessage({ subject: 'Second' })
        ]);
        renderer.render();
        const items = container.querySelectorAll('[data-message-index]');
        expect(items[0].dataset.messageIndex).toBe('0');
        expect(items[1].dataset.messageIndex).toBe('1');
    });

    describe('formatMessageDate', () => {
        test('returns time for today', () => {
            expect(renderer.formatMessageDate(new Date())).toMatch(/\d{1,2}:\d{2}/);
        });

        test('returns "Yesterday" for yesterday', () => {
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            expect(renderer.formatMessageDate(yesterday)).toBe('Yesterday');
        });

        test('returns month and day for same year', () => {
            const date = new Date();
            date.setMonth(date.getMonth() - 1);
            expect(renderer.formatMessageDate(date)).toMatch(/[A-Za-z]+\.?\s+\d+/);
        });

        test('returns ISO date for different year', () => {
            expect(renderer.formatMessageDate(new Date('2020-06-15'))).toBe('2020-06-15');
        });

        test('returns "Unknown date" for invalid', () => {
            expect(renderer.formatMessageDate(null)).toBe('Unknown date');
            expect(renderer.formatMessageDate(undefined)).toBe('Unknown date');
            expect(renderer.formatMessageDate(new Date('invalid'))).toBe('Unknown date');
            expect(renderer.formatMessageDate('2024-01-01')).toBe('Unknown date');
        });
    });
});

describe('MessageContentRenderer', () => {
    let renderer;
    let mockHandler;
    let mockModal;
    let container;

    beforeEach(() => {
        window.localStorage.clear();
        container = document.createElement('div');
        container.id = 'messageViewer';
        document.body.appendChild(container);

        mockHandler = {
            setCurrentMessage: jest.fn(),
            getMessages: jest.fn(() => []),
            isPinned: jest.fn(() => false)
        };

        mockModal = {
            setAttachments: jest.fn(),
            isPreviewable: jest.fn(() => false),
            isPreviewableImage: jest.fn(() => false),
            isPdf: jest.fn(() => false),
            isText: jest.fn(() => false),
            isPreviewableEml: jest.fn(() => false),
            setInlineImageMetadata: jest.fn(),
            openInlineImage: jest.fn()
        };

        renderer = new MessageContentRenderer(container, mockHandler, mockModal);
    });

    afterEach(() => {
        document.body.innerHTML = '';
        window.localStorage.clear();
    });

    test('sets current message in handler', () => {
        const msg = createMockMessage();
        renderer.render(msg);
        expect(mockHandler.setCurrentMessage).toHaveBeenCalledWith(msg);
    });

    test('renders message subject', () => {
        renderer.render(createMockMessage({ subject: 'Test Subject' }));
        expect(container.textContent).toContain('Test Subject');
    });

    test('renders sender information', () => {
        renderer.render(createMockMessage({ senderName: 'John', senderEmail: 'john@test.com' }));
        expect(container.textContent).toContain('John');
        expect(container.innerHTML).toContain('john@test.com');
    });

    test('renders Exchange legacy DN sender without empty address brackets', () => {
        renderer.render(
            createMockMessage({
                senderName: 'Kliucininkaite, Lina (ENBW AG)',
                senderEmail: '',
                senderExchangeLegacyDn: '/O=ENBW-KK/CN=RECIPIENTS/CN=KLIUCININKAITE'
            })
        );

        expect(container.textContent).toContain('Kliucininkaite, Lina (ENBW AG)');
        expect(container.innerHTML).not.toContain('&lt;&gt;');
        expect(container.innerHTML).not.toContain('/O=ENBW-KK');
    });

    test('renders To recipients', () => {
        renderer.render(createMockMessage());
        expect(container.innerHTML).toContain('Jane Doe');
        expect(container.innerHTML).toContain('jane@example.com');
    });

    test('renders CC recipients', () => {
        renderer.render(createMockMessage());
        expect(container.innerHTML).toContain('Bob Smith');
    });

    test('renders HTML body content', () => {
        renderer.render(
            createMockMessage({ bodyContentHTML: '<p>This is <strong>HTML</strong></p>' })
        );
        expect(container.innerHTML).toContain('<strong>HTML</strong>');
    });

    test('marks inline images as previewable controls', () => {
        const inlineImage = 'data:image/png;base64,abc';
        renderer.render(
            createMockMessage({
                bodyContentHTML: `<p><img src="${inlineImage}" alt="inline-image"></p>`,
                attachments: [
                    {
                        fileName: 'inline-image.png',
                        attachMimeTag: 'image/png',
                        contentBase64: inlineImage,
                        pidContentId: 'cid-1'
                    }
                ]
            })
        );

        const image = container.querySelector('.email-content img');
        expect(image.dataset.inlineImagePreviewable).toBe('true');
        expect(image.dataset.inlineImageFilename).toBe('inline-image.png');
        expect(image.getAttribute('role')).toBe('button');
        expect(image.tabIndex).toBe(0);
    });

    test('clicking inline images opens the modal preview', () => {
        const inlineImage = 'data:image/png;base64,abc';
        renderer.render(
            createMockMessage({
                bodyContentHTML: `<p><img src="${inlineImage}" alt="inline-image"></p>`,
                attachments: [
                    {
                        fileName: 'inline-image.png',
                        attachMimeTag: 'image/png',
                        contentBase64: inlineImage,
                        pidContentId: 'cid-1'
                    }
                ]
            })
        );

        container.querySelector('.email-content img').click();

        expect(mockModal.openInlineImage).toHaveBeenCalledWith({
            source: inlineImage,
            fileName: 'inline-image.png',
            linkHref: ''
        });
    });

    test('captures source links for linked inline images', () => {
        const inlineImage = 'data:image/png;base64,abc';
        renderer.render(
            createMockMessage({
                bodyContentHTML: `<p><a href="https://example.com/details"><img src="${inlineImage}" alt="inline-image"></a></p>`,
                attachments: [
                    {
                        fileName: 'inline-image.png',
                        attachMimeTag: 'image/png',
                        contentBase64: inlineImage,
                        pidContentId: 'cid-1'
                    }
                ]
            })
        );

        const image = container.querySelector('.email-content img');
        image.click();

        expect(mockModal.setInlineImageMetadata).toHaveBeenCalledWith(inlineImage, {
            linkHref: 'https://example.com/details'
        });
        expect(mockModal.openInlineImage).toHaveBeenCalledWith({
            source: inlineImage,
            fileName: 'inline-image.png',
            linkHref: 'https://example.com/details'
        });
    });

    test('always shows inline images in the message body', () => {
        const iconImage = 'data:image/png;base64,icon';
        const screenshotImage = 'data:image/png;base64,screen';

        renderer.render(
            createMockMessage({
                bodyContentHTML: `
                <p>
                    <img src="${iconImage}" alt="asset-a.png" width="84" height="67">
                    <img src="${screenshotImage}" alt="asset-b.jpg" width="640" height="480">
                </p>
            `,
                attachments: [
                    {
                        fileName: 'asset-a.png',
                        attachMimeTag: 'image/png',
                        contentBase64: iconImage,
                        pidContentId: 'cid-a'
                    },
                    {
                        fileName: 'asset-b.jpg',
                        attachMimeTag: 'image/png',
                        contentBase64: screenshotImage,
                        pidContentId: 'cid-b'
                    }
                ]
            })
        );

        const images = container.querySelectorAll('.email-content img');
        expect(images[0].hidden).toBe(false);
        expect(images[1].hidden).toBe(false);
        expect(container.querySelector('.inline-image-toggle')).toBeFalsy();
    });

    test('renders pin button with data attributes', () => {
        const msg = createMockMessage();
        mockHandler.getMessages.mockReturnValue([msg]);
        renderer.render(msg);
        const btn = container.querySelector('[data-action="pin"]');
        expect(btn).toBeTruthy();
        expect(btn.dataset.index).toBe('0');
    });

    test('renders delete button with data attributes', () => {
        const msg = createMockMessage();
        mockHandler.getMessages.mockReturnValue([msg]);
        renderer.render(msg);
        const btn = container.querySelector('[data-action="delete"]');
        expect(btn).toBeTruthy();
        expect(btn.dataset.index).toBe('0');
    });

    test('adds pinned class when message is pinned', () => {
        const msg = createMockMessage();
        mockHandler.getMessages.mockReturnValue([msg]);
        mockHandler.isPinned.mockReturnValue(true);
        renderer.render(msg);
        expect(container.querySelector('[data-action="pin"]').classList.contains('pinned')).toBe(
            true
        );
    });

    describe('formatRecipients', () => {
        test('formats to recipients', () => {
            const recipients = [{ name: 'Alice', email: 'alice@test.com', recipType: 'to' }];
            const result = renderer.formatRecipients(recipients, 'to');
            expect(result).toContain('Alice');
            expect(result).toContain('alice@test.com');
        });

        test('formats cc recipients', () => {
            const recipients = [{ name: 'Bob', email: 'bob@test.com', recipType: 'cc' }];
            expect(renderer.formatRecipients(recipients, 'cc')).toContain('Bob');
        });

        test('returns empty string for no matches', () => {
            const recipients = [{ name: 'Alice', email: 'alice@test.com', recipType: 'to' }];
            expect(renderer.formatRecipients(recipients, 'cc')).toBe('');
        });

        test('joins multiple recipients', () => {
            const recipients = [
                { name: 'A', email: 'a@test.com', recipType: 'to' },
                { name: 'B', email: 'b@test.com', recipType: 'to' }
            ];
            expect(renderer.formatRecipients(recipients, 'to')).toContain(', ');
        });

        test('formats Exchange legacy DN recipients without address brackets', () => {
            const recipients = [
                {
                    name: 'Internal User',
                    email: '',
                    exchangeLegacyDn: '/O=ORG/CN=RECIPIENTS/CN=USER',
                    recipType: 'to'
                }
            ];
            expect(renderer.formatRecipients(recipients, 'to')).toBe('Internal User');
        });
    });

    describe('processEmailContent', () => {
        test('returns HTML when available', () => {
            const result = renderer.processEmailContent({ bodyContentHTML: '<p>HTML</p>' });
            expect(result).toContain('<p>');
        });

        test('converts plain text to HTML', () => {
            const result = renderer.processEmailContent({ bodyContent: 'Line one\n\nLine two' });
            expect(result).toContain('<p>');
            expect(result).toContain('</p>');
        });

        test('converts line breaks', () => {
            const result = renderer.processEmailContent({ bodyContent: 'Line one\nLine two' });
            expect(result).toContain('<br>');
        });

        test('handles Windows line endings', () => {
            const result = renderer.processEmailContent({ bodyContent: 'Line one\r\nLine two' });
            expect(result).toContain('<br>');
        });
    });

    describe('renderAttachments', () => {
        test('returns empty string for no attachments', () => {
            expect(renderer.renderAttachments({})).toBe('');
            expect(renderer.renderAttachments({ attachments: [] })).toBe('');
        });

        test('sets attachments in modal', () => {
            const attachments = [{ fileName: 'test.pdf' }];
            renderer.renderAttachments({ attachments });
            expect(mockModal.setAttachments).toHaveBeenCalledWith(attachments);
        });

        test('keeps inline images out of the modal sequence while the section is collapsed', () => {
            const attachments = [
                {
                    fileName: 'doc.pdf',
                    attachMimeTag: 'application/pdf',
                    contentBase64: 'data:pdf'
                },
                {
                    fileName: 'inline.png',
                    attachMimeTag: 'image/png',
                    pidContentId: 'cid-1',
                    contentBase64: 'data:inline'
                }
            ];

            renderer.renderAttachments({ attachments });

            expect(mockModal.setAttachments).toHaveBeenCalledWith([attachments[0]]);
        });

        test('renders attachment count', () => {
            expect(renderer.renderAttachments({ attachments: [{ fileName: 'a.pdf' }] })).toContain(
                '1 Attachment'
            );
        });

        test('renders plural for multiple', () => {
            expect(
                renderer.renderAttachments({
                    attachments: [{ fileName: 'a.pdf' }, { fileName: 'b.pdf' }]
                })
            ).toContain('2 Attachments');
        });

        test('renders inline images in a separate collapsed section', () => {
            const result = renderer.renderAttachments({
                attachments: [
                    {
                        fileName: 'inline.png',
                        attachMimeTag: 'image/png',
                        pidContentId: 'cid-1',
                        contentBase64: 'data:'
                    }
                ]
            });
            expect(result).toContain('Inline image');
            expect(result).toContain('data-inline-images-toggle');
            expect(result).toContain('hidden');
        });

        test('renders previewable with preview action', () => {
            mockModal.isPreviewable.mockReturnValue(true);
            const result = renderer.renderAttachments({
                attachments: [
                    {
                        fileName: 'img.png',
                        attachMimeTag: 'image/png',
                        contentBase64: 'data:',
                        contentLength: 100
                    }
                ]
            });
            expect(result).toContain('data-action="preview"');
        });

        test('renders non-previewable as download', () => {
            mockModal.isPreviewable.mockReturnValue(false);
            const result = renderer.renderAttachments({
                attachments: [
                    {
                        fileName: 'archive.zip',
                        attachMimeTag: 'application/zip',
                        contentBase64: 'data:',
                        contentLength: 100
                    }
                ]
            });
            expect(result).toContain('data-action="download"');
            expect(result).not.toContain('data-action="preview"');
        });

        test('persists inline image section visibility when toggled', () => {
            renderer.render(
                createMockMessage({
                    attachments: [
                        {
                            fileName: 'doc.pdf',
                            attachMimeTag: 'application/pdf',
                            contentBase64: 'data:pdf'
                        },
                        {
                            fileName: 'inline.png',
                            attachMimeTag: 'image/png',
                            pidContentId: 'cid-1',
                            contentBase64: 'data:'
                        }
                    ]
                })
            );

            const toggle = container.querySelector('[data-inline-images-toggle]');
            const content = container.querySelector('[data-inline-images-content]');

            expect(toggle.getAttribute('aria-expanded')).toBe('false');
            expect(content.hidden).toBe(true);

            toggle.click();

            expect(toggle.getAttribute('aria-expanded')).toBe('true');
            expect(content.hidden).toBe(false);
            expect(
                JSON.parse(window.localStorage.getItem('msgReader_inlineImageAttachments'))
            ).toBe('expanded');
            expect(mockModal.setAttachments).toHaveBeenLastCalledWith([
                {
                    fileName: 'doc.pdf',
                    attachMimeTag: 'application/pdf',
                    contentBase64: 'data:pdf'
                },
                {
                    fileName: 'inline.png',
                    attachMimeTag: 'image/png',
                    pidContentId: 'cid-1',
                    contentBase64: 'data:'
                }
            ]);
        });
    });
});

describe('Edge cases', () => {
    test('AttachmentModalManager handles missing modal element', () => {
        document.body.innerHTML = '';
        const modal = new AttachmentModalManager(jest.fn());
        expect(() =>
            modal.open({ fileName: 'test.png', attachMimeTag: 'image/png' })
        ).not.toThrow();
    });

    test('MessageListRenderer handles null container', () => {
        const renderer = new MessageListRenderer(null, {
            getMessages: () => [],
            getCurrentMessage: () => null,
            isPinned: () => false
        });
        expect(() => renderer.render()).not.toThrow();
    });

    test('MessageContentRenderer handles null container', () => {
        const renderer = new MessageContentRenderer(
            null,
            { setCurrentMessage: jest.fn(), getMessages: () => [], isPinned: () => false },
            null
        );
        expect(() => renderer.render(createMockMessage())).not.toThrow();
    });
});
