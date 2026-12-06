import '../styles.css';
import MessageHandler from './MessageHandler.js';
import UIManager from './UIManager.js';
import FileHandler from './FileHandler.js';
import KeyboardManager from './KeyboardManager.js';
import { extractMsg, extractEml } from './utils.js';
import {
    isTauri,
    getPendingFiles,
    onFileOpen,
    onFileDrop,
    checkForUpdates,
    getDisplayedAppVersion,
    describeUpdateStatus
} from './tauri-bridge.js';
import { themeManager } from './ThemeManager.js';
import {
    getInlineImageAttachmentVisibility,
    setInlineImageAttachmentVisibility
} from './InlineImagePreference.js';
import {
    getPdfAttachmentOpenMode,
    setPdfAttachmentOpenMode,
    getUpdateCheck,
    setUpdateCheck
} from './UserPreferences.js';
import { devModeManager } from './DevModeManager.js';
import { DevPanel } from './ui/DevPanel.js';
import { SettingsDialog } from './ui/SettingsDialog.js';
import { loadSampleEmails } from './sampleEmails.js';

/**
 * Main application class
 * Orchestrates the email reader application
 */
class App {
    constructor() {
        this.messageHandler = new MessageHandler();
        this.uiManager = new UIManager(this.messageHandler);

        // Inject parsers into FileHandler (Dependency Injection)
        // Pass devModeManager to enable debug data collection
        this.fileHandler = new FileHandler(
            this.messageHandler,
            this.uiManager,
            { extractMsg, extractEml },
            devModeManager
        );

        // Initialize keyboard manager for shortcuts and navigation
        this.keyboardManager = new KeyboardManager(this);

        // Connect keyboard manager to UI manager for modal context changes
        this.uiManager.setKeyboardManager(this.keyboardManager);

        // Initialize DevPanel if dev mode is enabled
        this.devPanel = null;
        this.initDevMode();
    }

    /**
     * Initialize developer mode panel and listeners
     */
    initDevMode() {
        const devPanelContainer = document.getElementById('devPanel');
        if (devPanelContainer) {
            this.devPanel = new DevPanel(devPanelContainer);

            // Connect UI manager to dev panel
            this.uiManager.setDevPanel(this.devPanel);

            // Listen for dev mode state changes
            devModeManager.addListener((state) => {
                if (state.panelVisible && this.devPanel) {
                    this.devPanel.show();
                } else if (this.devPanel) {
                    this.devPanel.hide();
                }
            });

            // If dev mode is enabled via URL, show panel initially
            if (devModeManager.isEnabled()) {
                devModeManager.showPanel();
            }
        }
    }

    /**
     * Toggle the dev panel visibility
     * If debug data is missing for current message, re-parse to collect it
     */
    toggleDevPanel() {
        devModeManager.enable(); // Ensure dev mode is enabled

        // Check if we need to reload debug data for current message
        const currentMessage = this.messageHandler.getCurrentMessage();
        if (currentMessage && !currentMessage._debugData && currentMessage._rawBuffer) {
            this.reloadDebugData(currentMessage);
        }

        devModeManager.togglePanel();
    }

    /**
     * Re-parse message to collect debug data
     * @param {Object} message - Message to re-parse
     */
    reloadDebugData(message) {
        if (!message._rawBuffer || !message._fileType) return;

        try {
            const parseOptions = { collectDebugData: true };
            let parsedInfo = null;

            if (message._fileType === 'msg') {
                parsedInfo = extractMsg(message._rawBuffer, parseOptions);
            } else if (message._fileType === 'eml') {
                parsedInfo = extractEml(message._rawBuffer, parseOptions);
            }

            if (parsedInfo?._debugData) {
                // Attach debug data to the existing message
                message._debugData = parsedInfo._debugData;

                // Update dev panel if visible
                if (this.devPanel) {
                    this.devPanel.setDebugData(message._debugData);
                }
            }
        } catch (error) {
            console.error('Failed to reload debug data:', error);
        }
    }

    /**
     * Shows a message at the given index
     * @param {number} index - Message index
     */
    showMessage(index) {
        const messages = this.messageHandler.getMessages();
        if (messages[index]) {
            this.uiManager.showMessage(messages[index]);
        }
    }

    /**
     * Toggles pin status for a message
     * @param {number} index - Message index
     */
    togglePin(index) {
        const message = this.messageHandler.togglePin(index);
        this.uiManager.updateMessageList();
        this.uiManager.showMessage(message);
    }

    /**
     * Deletes a message at the given index
     * @param {number} index - Message index
     */
    deleteMessage(index) {
        // Get the message being deleted and filtered list before deletion
        const messages = this.messageHandler.getMessages();
        const messageToDelete = messages[index];
        const filteredMessages = this.uiManager.messageList.getFilteredMessages();
        const isSearchActive = this.uiManager.searchManager.isSearchActive();

        // Find position in filtered list (if search is active)
        let nextFilteredMessage = null;
        if (isSearchActive && filteredMessages.length > 1) {
            const filteredIndex = filteredMessages.indexOf(messageToDelete);
            if (filteredIndex !== -1) {
                // Get next visible message in filtered results
                const nextFilteredIndex = Math.min(filteredIndex + 1, filteredMessages.length - 1);
                // If we're deleting the last one, go to previous
                nextFilteredMessage = filteredIndex === filteredMessages.length - 1
                    ? filteredMessages[filteredIndex - 1]
                    : filteredMessages[nextFilteredIndex];
            }
        }

        // Perform the deletion
        const nextMessage = this.messageHandler.deleteMessage(index);
        this.uiManager.updateMessageList();

        // Show the appropriate next message
        const messageToShow = isSearchActive && nextFilteredMessage ? nextFilteredMessage : nextMessage;

        if (messageToShow) {
            this.uiManager.showMessage(messageToShow);
        } else {
            this.uiManager.showWelcomeScreen();
        }
    }
}

/**
 * Initialize Tauri-specific file handling
 * Called after app initialization when running in Tauri
 */
async function initTauriFileHandling() {
    // The web build has no updater
    document.getElementById('settingsUpdatesLink')?.removeAttribute('hidden');
    document.querySelector('[data-settings-page="updates"]')?.removeAttribute('data-settings-unavailable');

    // Check for files passed on app startup (double-click to open)
    const pendingFiles = await getPendingFiles();
    if (pendingFiles.length > 0) {
        // Use batch method for multiple files
        await window.app.fileHandler.handleFilesFromPaths(pendingFiles);
    }

    // Listen for files opened while app is running (double-click)
    await onFileOpen((filePath) => {
        window.app.fileHandler.handleFileFromPath(filePath);
    });

    // Listen for drag & drop events (Tauri-specific)
    await onFileDrop({
        onDrop: async (filePaths) => {
            // Use batch method for multiple dropped files
            await window.app.fileHandler.handleFilesFromPaths(filePaths);
        },
        onEnter: (count) => {
            window.app.uiManager.showDropOverlay(count);
        },
        onLeave: () => {
            window.app.uiManager.hideDropOverlay();
        },
    });

    // Check for updates (runs in background, shows dialog if update available)
    renderUpdateStatus(await checkForUpdates());
}

/**
 * Initialize the settings dialog and keep its controls in sync with saved preferences
 */
function initTheme() {
    themeManager.init();

    const dialog = document.getElementById('settingsDialog');
    const settingsDialog = dialog ? new SettingsDialog(dialog) : null;

    ['themeToggle', 'welcomeSettings'].forEach((id) => {
        document.getElementById(id)?.addEventListener('click', () => {
            settingsDialog?.open();
        });
    });

    const applySetting = {
        appTheme: (value) => themeManager.setTheme(value),
        emailTheme: (value) => themeManager.setEmailTheme(value),
        inlineImages: (value) => {
            setInlineImageAttachmentVisibility(value);
            document.dispatchEvent(new CustomEvent('inline-image-attachment-visibility-change', {
                detail: { visibility: value }
            }));
        },
        pdfOpenMode: (value) => setPdfAttachmentOpenMode(value),
        updateCheck: (value) => setUpdateCheck(value)
    };

    dialog?.addEventListener('change', (event) => {
        const { name, type, checked, value } = event.target;
        if (type === 'checkbox') {
            applySetting[name]?.(checked ? 'on' : 'off');
        } else {
            applySetting[name]?.(value);
        }
        updateThemeUI();
    });

    dialog?.querySelector('[data-open-shortcuts]')?.addEventListener('click', async () => {
        await settingsDialog.close();
        window.app?.keyboardManager?.showHelpModal();
    });

    const version = getDisplayedAppVersion();
    document.querySelectorAll('[data-app-version]').forEach((element) => {
        element.textContent = version;
    });

    initManualUpdateCheck();
    renderUpdateStatus(null);

    themeManager.addListener(() => {
        updateThemeUI();
    });

    document.addEventListener('inline-image-attachment-visibility-change', () => {
        updateThemeUI();
    });

    updateThemeUI();
}

/**
 * "Check now" on the Updates page
 */
function initManualUpdateCheck() {
    const button = document.getElementById('checkUpdatesNow');
    if (!button) return;

    button.addEventListener('click', async () => {
        button.disabled = true;
        document.getElementById('settingsUpdateCard').dataset.state = 'checking';
        document.getElementById('settingsUpdateTitle').textContent = 'Checking for updates…';
        document.getElementById('settingsUpdateDetail').textContent = '';

        const result = await checkForUpdates({ manual: true });

        button.disabled = false;
        renderUpdateStatus(result);
    });
}

/**
 * Show the result of the last update check on the Updates page
 * @param {{status: string, version?: string}|null} result - checkForUpdates() result, or null before any check
 */
function renderUpdateStatus(result) {
    const card = document.getElementById('settingsUpdateCard');
    if (!card) return;

    const checkedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const { state, title, detail } = describeUpdateStatus(result, getDisplayedAppVersion(), checkedAt);
    card.dataset.state = state;
    document.getElementById('settingsUpdateTitle').textContent = title;
    document.getElementById('settingsUpdateDetail').textContent = detail;
    document.querySelectorAll('[data-update-badge]').forEach((badge) => {
        badge.hidden = state !== 'available';
    });
}

/**
 * Sync every settings control and summary with the saved preferences
 */
function updateThemeUI() {
    const savedValues = {
        appTheme: themeManager.getSavedTheme(),
        emailTheme: themeManager.getSavedEmailTheme(),
        inlineImages: getInlineImageAttachmentVisibility(),
        pdfOpenMode: getPdfAttachmentOpenMode()
    };

    document.querySelectorAll('#settingsDialog input[type="radio"]').forEach(input => {
        input.checked = savedValues[input.name] === input.value;
    });

    const updateSwitch = document.querySelector('#settingsDialog input[name="updateCheck"]');
    if (updateSwitch) updateSwitch.checked = getUpdateCheck() === 'on';

    const appearanceValue = document.querySelector('[data-settings-value="appearance"]');
    if (appearanceValue) appearanceValue.textContent = themeManager.getThemeLabel(savedValues.appTheme);

    const preview = document.getElementById('settingsEmailPreview');
    if (preview) {
        const app = themeManager.getActiveTheme();
        const email = themeManager.getActiveEmailTheme();
        preview.dataset.app = app;
        preview.dataset.email = email;
        const caption = document.getElementById('settingsEmailPreviewCaption');
        if (caption) caption.textContent = `${app === 'dark' ? 'Dark' : 'Light'} app with ${email} email content`;
    }
}

/**
 * Welcome screen: platform-specific shortcut label and the sample emails button
 */
function initWelcomeScreen() {
    const isApple = /^(Mac|iPhone|iPad)/.test(navigator.platform);
    document.querySelectorAll('[data-modifier-key]').forEach((key) => {
        key.textContent = isApple ? '⌘' : 'Ctrl';
    });

    const samplesButton = document.getElementById('openSamples');
    samplesButton?.addEventListener('click', async () => {
        samplesButton.disabled = true;
        try {
            window.app.fileHandler.openSampleFiles(await loadSampleEmails());
        } catch (error) {
            console.error('Loading sample emails failed:', error);
            window.app.uiManager.showError('Could not load the sample emails');
        } finally {
            samplesButton.disabled = false;
        }
    });
}

// Initialize the app when the DOM is loaded
if (typeof window !== 'undefined') {
    window.App = App;
    document.addEventListener('DOMContentLoaded', async () => {
        // Initialize theme first to prevent flash of wrong theme
        initTheme();

        window.app = new App();
        initWelcomeScreen();

        // Initialize Tauri file handling if running in Tauri
        if (isTauri()) {
            await initTauriFileHandling();
        }
    });
}

export default App;
