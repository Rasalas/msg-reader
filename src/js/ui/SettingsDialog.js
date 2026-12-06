/**
 * Settings dialog: modal with a section sidebar on wide screens, bottom sheet with
 * drill-in pages on narrow ones. Built on <dialog>, which provides focus trapping,
 * Escape and focus return.
 */

// Drag-to-dismiss tuning values, not platform constants; adjust after testing on touch devices
const DISMISS_DISTANCE_RATIO = 0.3;
const DISMISS_VELOCITY = 0.5; // px per ms
const DEFAULT_PAGE = 'appearance';

export class SettingsDialog {
    /**
     * @param {HTMLDialogElement} dialog
     * @param {Object} [options]
     * @param {function(): boolean} [options.prefersReducedMotion]
     */
    constructor(dialog, { prefersReducedMotion } = {}) {
        this.dialog = dialog;
        this.sheet = dialog.querySelector('.settings-sheet');
        this.topbarTitle = dialog.querySelector('[data-settings-topbar-title]');
        this.prefersReducedMotion =
            prefersReducedMotion ??
            (() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
        this.drag = null;
        this.closing = null;
        this.activePage = DEFAULT_PAGE;

        dialog.addEventListener('cancel', (event) => {
            // Escape: run the same animated close as every other way out
            event.preventDefault();
            this.close();
        });
        dialog.addEventListener('click', (event) => {
            // Clicks on the ::backdrop target the dialog element itself
            if (event.target === dialog) this.close();
        });
        dialog.querySelectorAll('[data-settings-close]').forEach((button) => {
            button.addEventListener('click', () => this.close());
        });
        dialog.querySelectorAll('[data-settings-page-link]').forEach((button) => {
            button.addEventListener('click', () =>
                this.showPage(button.dataset.settingsPageLink, { focus: true })
            );
        });
        dialog
            .querySelector('[data-settings-back]')
            ?.addEventListener('click', () => this.showIndex());
        dialog.addEventListener('close', () => {
            document.body.style.overflow = '';
        });

        const dragArea = dialog.querySelector('[data-sheet-drag]');
        dragArea?.addEventListener('pointerdown', (event) => this.startDrag(event));
        dragArea?.addEventListener('pointermove', (event) => this.moveDrag(event));
        dragArea?.addEventListener('pointerup', (event) => this.endDrag(event));
        dragArea?.addEventListener('pointercancel', () => this.cancelDrag());
        dragArea?.addEventListener('lostpointercapture', () => this.cancelDrag());
    }

    get isOpen() {
        return this.dialog.open;
    }

    /**
     * @param {string} [page] - Page to show; defaults to the index on sheets, Appearance on modals
     */
    open(page) {
        if (this.dialog.open) return;
        this.dialog.classList.remove('is-closing');
        this.sheet.style.transform = '';
        this.dialog.showModal();
        document.body.style.overflow = 'hidden';

        if (page) {
            this.showPage(page);
        } else if (this.isSheetLayout()) {
            this.showIndex({ focus: false });
        } else {
            this.showPage(this.activePage);
        }
        this.focusInitial();
    }

    /**
     * @returns {Promise<void>} Resolves once the dialog is closed
     */
    close() {
        if (!this.dialog.open) return Promise.resolve();
        if (this.closing) return this.closing;

        if (this.prefersReducedMotion()) {
            this.dialog.close();
            return Promise.resolve();
        }

        this.dialog.classList.add('is-closing');
        this.closing = new Promise((resolve) => {
            const finish = () => {
                this.sheet.removeEventListener('animationend', onAnimationEnd);
                clearTimeout(fallback);
                this.dialog.classList.remove('is-closing');
                this.sheet.style.transform = '';
                this.sheet.style.removeProperty('--drag-offset');
                this.closing = null;
                this.dialog.close();
                resolve();
            };
            // Page transitions inside the sheet also fire animationend
            const onAnimationEnd = (event) => {
                if (event.target === this.sheet) finish();
            };
            // animationend never fires if the animation is skipped (e.g. hidden tab)
            const fallback = setTimeout(finish, 400);
            this.sheet.addEventListener('animationend', onAnimationEnd);
        });
        return this.closing;
    }

    /**
     * @param {string} name - Value of a page's data-settings-page attribute
     * @param {Object} [options]
     * @param {boolean} [options.focus] - Move focus to the page heading
     */
    showPage(name, { focus = false } = {}) {
        const page = this.dialog.querySelector(`[data-settings-page="${name}"]`);
        // The web build marks desktop-only pages (Updates) as unavailable
        if (!page || page.hasAttribute('data-settings-unavailable')) return;

        this.activePage = name;
        this.dialog.querySelectorAll('[data-settings-page]').forEach((section) => {
            section.hidden = section !== page;
        });
        this.dialog.querySelectorAll('[data-settings-page-link]').forEach((link) => {
            if (link.dataset.settingsPageLink === name) {
                link.setAttribute('aria-current', 'page');
            } else {
                link.removeAttribute('aria-current');
            }
        });
        this.sheet.classList.add('is-page-open');
        if (this.topbarTitle) {
            this.topbarTitle.textContent =
                page.querySelector('.settings-page-title')?.textContent ?? '';
        }
        if (focus) this.focusVisible(page.querySelector('.settings-page-title'));
    }

    /** Sheet layout only: back to the list of sections. */
    showIndex({ focus = true } = {}) {
        this.sheet.classList.remove('is-page-open');
        if (this.topbarTitle) this.topbarTitle.textContent = 'Settings';
        if (focus) {
            this.focusVisible(
                this.dialog.querySelector(`[data-settings-page-link="${this.activePage}"]`)
            );
        }
    }

    /** Focus the visible title so the dialog is announced by name, without a focus ring. */
    focusInitial() {
        const titles = this.dialog.querySelectorAll('[data-settings-initial-focus]');
        const visible = [...titles].find((title) => title.getClientRects().length > 0);
        this.focusVisible(visible ?? titles[0]);
    }

    focusVisible(element) {
        element?.focus({ preventScroll: true });
    }

    /** Dragging and drill-in navigation only apply to the bottom-sheet layout. */
    isSheetLayout() {
        return (
            getComputedStyle(this.dialog).getPropertyValue('--settings-layout').trim() === 'sheet'
        );
    }

    startDrag(event) {
        if (event.button !== 0 || event.target.closest('button') || !this.isSheetLayout()) return;
        this.drag = {
            startY: event.clientY,
            lastY: event.clientY,
            lastTime: event.timeStamp,
            velocity: 0
        };
        this.dragArea = event.currentTarget;
        this.dragArea.setPointerCapture?.(event.pointerId);
        this.sheet.classList.add('is-dragging');
    }

    moveDrag(event) {
        if (!this.drag) return;
        const offset = Math.max(0, event.clientY - this.drag.startY);
        const elapsed = event.timeStamp - this.drag.lastTime;
        if (elapsed > 0) {
            this.drag.velocity = (event.clientY - this.drag.lastY) / elapsed;
        }
        this.drag.lastY = event.clientY;
        this.drag.lastTime = event.timeStamp;
        this.sheet.style.transform = `translateY(${offset}px)`;
    }

    endDrag(event) {
        if (!this.drag) return;
        const offset = Math.max(0, event.clientY - this.drag.startY);
        const { velocity } = this.drag;
        this.drag = null;
        this.sheet.classList.remove('is-dragging');

        const height = this.sheet.getBoundingClientRect().height || 1;
        if (
            offset > height * DISMISS_DISTANCE_RATIO ||
            (offset > 0 && velocity > DISMISS_VELOCITY)
        ) {
            // Keep the current offset so the close animation starts where the finger let go
            this.sheet.style.setProperty('--drag-offset', `${offset}px`);
            this.close();
        } else {
            this.sheet.style.transform = '';
        }
    }

    cancelDrag() {
        if (!this.drag) return;
        this.drag = null;
        this.sheet.classList.remove('is-dragging');
        this.sheet.style.transform = '';
    }
}
