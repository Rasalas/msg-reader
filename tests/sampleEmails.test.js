import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SAMPLE_EMAIL_FILES, loadSampleEmails } from '../src/js/sampleEmails.js';
import { extractEml } from '../src/js/utils.js';
import { isInlineImageAttachment } from '../src/js/helpers.js';

const SAMPLES_DIR = join(__dirname, '../res/samples');

function readSample(name) {
    return Uint8Array.from(readFileSync(join(SAMPLES_DIR, name))).buffer;
}

describe('loadSampleEmails', () => {
    test('fetches every sample relative to the page and returns files', async () => {
        const fetchFn = jest.fn(async () => ({ ok: true, blob: async () => new Blob(['x']) }));

        const files = await loadSampleEmails({
            baseUrl: 'https://rasalas.github.io/msg-reader/',
            fetchFn
        });

        expect(fetchFn).toHaveBeenCalledWith(
            'https://rasalas.github.io/msg-reader/samples/welcome-to-msgreader.eml'
        );
        expect(files.map((file) => file.name)).toEqual(SAMPLE_EMAIL_FILES);
    });

    test('fails when a sample is missing', async () => {
        const fetchFn = jest.fn(async () => ({ ok: false, status: 404 }));

        await expect(loadSampleEmails({ baseUrl: 'http://localhost/', fetchFn })).rejects.toThrow(
            /404/
        );
    });
});

describe('bundled sample emails', () => {
    test.each(SAMPLE_EMAIL_FILES)('%s parses with a sender, subject and date', (name) => {
        const parsed = extractEml(readSample(name));

        expect(parsed.senderName).toBeTruthy();
        expect(parsed.subject).toBeTruthy();
        expect(new Date(parsed.messageDeliveryTime).getTime()).not.toBeNaN();
    });

    test('the welcome email shows the app logo as an inline image', () => {
        const parsed = extractEml(readSample('welcome-to-msgreader.eml'));

        expect(parsed.attachments.some(isInlineImageAttachment)).toBe(true);
    });

    test('the site visit email carries a PDF and a photo to preview', () => {
        const parsed = extractEml(readSample('site-visit-photos-and-report.eml'));
        const names = parsed.attachments
            .filter((attachment) => !isInlineImageAttachment(attachment))
            .map((attachment) => attachment.fileName);

        expect(names).toEqual(['site-visit-report.pdf', 'riverside-court.jpg']);
    });
});
