import { SettingsDialog } from '../src/js/ui/SettingsDialog.js';

// jsdom has no showModal()/close() for <dialog>
beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function () {
        this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function () {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
    };
});

describe('SettingsDialog', () => {
    let dialog;
    let settings;

    function setup({ reducedMotion = true } = {}) {
        document.body.innerHTML = `
            <dialog id="settingsDialog">
                <div class="settings-sheet">
                    <div class="settings-topbar" data-sheet-drag>
                        <button type="button" data-settings-back>Settings</button>
                        <p data-settings-topbar-title tabindex="-1">Settings</p>
                        <button type="button" data-settings-close>Close</button>
                    </div>
                    <nav>
                        <h2 data-settings-initial-focus tabindex="-1">Settings</h2>
                        <button type="button" data-settings-page-link="appearance">Appearance</button>
                        <button type="button" data-settings-page-link="updates">Updates</button>
                        <button type="button" data-settings-page-link="about">About</button>
                    </nav>
                    <div class="settings-pages">
                        <section data-settings-page="appearance" hidden>
                            <h3 class="settings-page-title" tabindex="-1">Appearance</h3>
                        </section>
                        <section data-settings-page="updates" data-settings-unavailable hidden>
                            <h3 class="settings-page-title" tabindex="-1">Updates</h3>
                        </section>
                        <section data-settings-page="about" hidden>
                            <h3 class="settings-page-title" tabindex="-1">About</h3>
                        </section>
                    </div>
                </div>
            </dialog>
        `;
        dialog = document.getElementById('settingsDialog');
        settings = new SettingsDialog(dialog, { prefersReducedMotion: () => reducedMotion });
    }

    afterEach(() => {
        jest.useRealTimers();
        document.body.style.overflow = '';
    });

    test('opens as a modal and locks page scrolling', () => {
        setup();
        settings.open();

        expect(settings.isOpen).toBe(true);
        expect(document.body.style.overflow).toBe('hidden');
    });

    test('closes from the close button and restores scrolling', () => {
        setup();
        settings.open();

        dialog.querySelector('[data-settings-close]').click();

        expect(settings.isOpen).toBe(false);
        expect(document.body.style.overflow).toBe('');
    });

    test('closes on Escape through the cancel event', () => {
        setup();
        settings.open();

        const cancel = new Event('cancel', { cancelable: true });
        dialog.dispatchEvent(cancel);

        expect(cancel.defaultPrevented).toBe(true);
        expect(settings.isOpen).toBe(false);
    });

    test('closes on a backdrop click but not on a click inside the sheet', () => {
        setup();
        settings.open();

        dialog.querySelector('.settings-pages').click();
        expect(settings.isOpen).toBe(true);

        dialog.click();
        expect(settings.isOpen).toBe(false);
    });

    test('plays the close animation before closing', () => {
        jest.useFakeTimers();
        setup({ reducedMotion: false });
        settings.open();

        settings.close();
        expect(dialog.classList.contains('is-closing')).toBe(true);
        expect(settings.isOpen).toBe(true);

        dialog.querySelector('.settings-sheet').dispatchEvent(new Event('animationend'));
        expect(settings.isOpen).toBe(false);
        expect(dialog.classList.contains('is-closing')).toBe(false);
    });

    test('still closes when the animation never ends', () => {
        jest.useFakeTimers();
        setup({ reducedMotion: false });
        settings.open();

        settings.close();
        jest.advanceTimersByTime(400);

        expect(settings.isOpen).toBe(false);
    });

    test('ignores dragging in the centered modal layout', () => {
        setup();
        settings.open();
        const header = dialog.querySelector('[data-sheet-drag]');

        header.dispatchEvent(Object.assign(new Event('pointerdown'), { button: 0, clientY: 0 }));

        expect(settings.drag).toBeNull();
    });

    test('does not close when a page transition inside the sheet ends', () => {
        jest.useFakeTimers();
        setup({ reducedMotion: false });
        settings.open();

        settings.close();
        dialog
            .querySelector('.settings-pages')
            .dispatchEvent(new Event('animationend', { bubbles: true }));

        expect(settings.isOpen).toBe(true);
    });

    test('opens on the first page in the modal layout', () => {
        setup();
        settings.open();

        const page = (name) => dialog.querySelector(`[data-settings-page="${name}"]`);
        expect(page('appearance').hidden).toBe(false);
        expect(page('about').hidden).toBe(true);
        expect(
            dialog
                .querySelector('[data-settings-page-link="appearance"]')
                .getAttribute('aria-current')
        ).toBe('page');
        expect(document.activeElement.tagName).toBe('H2');
    });

    test('switches pages from the navigation and reopens on the last one', () => {
        setup();
        settings.open();

        dialog.querySelector('[data-settings-page-link="about"]').click();

        const about = dialog.querySelector('[data-settings-page="about"]');
        expect(about.hidden).toBe(false);
        expect(dialog.querySelector('[data-settings-page="appearance"]').hidden).toBe(true);
        expect(dialog.querySelector('[data-settings-topbar-title]').textContent).toBe('About');
        expect(document.activeElement).toBe(about.querySelector('h3'));

        settings.close();
        settings.open();
        expect(about.hidden).toBe(false);
    });

    test('ignores pages marked unavailable', () => {
        setup();
        settings.open();

        dialog.querySelector('[data-settings-page-link="updates"]').click();

        expect(dialog.querySelector('[data-settings-page="updates"]').hidden).toBe(true);
        expect(dialog.querySelector('[data-settings-page="appearance"]').hidden).toBe(false);
    });

    test('opens on the index in the sheet layout and goes back from a page', () => {
        setup();
        jest.spyOn(settings, 'isSheetLayout').mockReturnValue(true);
        const sheet = dialog.querySelector('.settings-sheet');

        settings.open();
        expect(sheet.classList.contains('is-page-open')).toBe(false);

        dialog.querySelector('[data-settings-page-link="about"]').click();
        expect(sheet.classList.contains('is-page-open')).toBe(true);

        dialog.querySelector('[data-settings-back]').click();
        expect(sheet.classList.contains('is-page-open')).toBe(false);
        expect(dialog.querySelector('[data-settings-topbar-title]').textContent).toBe('Settings');
        expect(document.activeElement).toBe(
            dialog.querySelector('[data-settings-page-link="about"]')
        );
    });
});
