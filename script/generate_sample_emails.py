#!/usr/bin/env python3
"""Generate the sample emails offered on the welcome screen (res/samples/).

All people, addresses and content are fictional; addresses use example.com/.org.
The site photo is CC0, see script/sample-assets/CREDITS.md.
Requires Pillow for the logo: pip install pillow
"""

import io
import os
from email.message import EmailMessage
from email.utils import format_datetime
from datetime import datetime, timezone, timedelta

from PIL import Image

OUT_DIR = os.path.join(os.path.dirname(__file__), '..', 'res', 'samples')
SITE_PHOTO = os.path.join(os.path.dirname(__file__), 'sample-assets', 'site-photo.jpg')
APP_ICON = os.path.join(os.path.dirname(__file__), '..', 'src-tauri', 'icons', 'icon.png')
LOGO_SIZE = 56
TZ = timezone(timedelta(hours=1))


def read_bytes(path):
    with open(path, 'rb') as handle:
        return handle.read()


def logo_png():
    # The real app icon at 2x the displayed size, so it stays sharp on high-DPI screens
    image = Image.open(APP_ICON).convert('RGBA').resize((LOGO_SIZE * 2, LOGO_SIZE * 2), Image.LANCZOS)
    buffer = io.BytesIO()
    image.save(buffer, 'PNG', optimize=True)
    return buffer.getvalue()


def report_pdf():
    lines = [
        ('F2', 18, 'Site visit report'),
        ('F1', 11, 'Riverside Court apartments - visit on 2 December 2026'),
        ('F1', 11, ''),
        ('F2', 12, 'Summary'),
        ('F1', 11, 'Block A: all floors are up, the roof goes on next week.'),
        ('F1', 11, 'Block B is two floors behind because of the rain in November.'),
        ('F1', 11, ''),
        ('F2', 12, 'Next steps'),
        ('F1', 11, '1. Confirm the roof truss delivery for 9 December.'),
        ('F1', 11, '2. Keep the scaffolding on block A until the roof is closed.'),
        ('F1', 11, '3. Book the electrical inspection.'),
        ('F1', 11, ''),
        ('F1', 9, 'Sample document generated for msgReader. All content is fictional.'),
    ]
    parts = ['BT', '72 760 Td']
    for font, size, text in lines:
        escaped = text.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)')
        parts.append(f'/{font} {size} Tf ({escaped}) Tj 0 -{size + 9} Td')
    parts.append('ET')
    content = '\n'.join(parts).encode('latin-1')

    objects = [
        b'<< /Type /Catalog /Pages 2 0 R >>',
        b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] '
        b'/Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
        b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
        b'<< /Length ' + str(len(content)).encode() + b' >>\nstream\n' + content + b'\nendstream',
    ]
    pdf = bytearray(b'%PDF-1.4\n')
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(pdf))
        pdf += f'{number} 0 obj\n'.encode() + body + b'\nendobj\n'
    xref = len(pdf)
    pdf += f'xref\n0 {len(objects) + 1}\n0000000000 65535 f \n'.encode()
    for offset in offsets:
        pdf += f'{offset:010d} 00000 n \n'.encode()
    pdf += f'trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode()
    return bytes(pdf)


def base_message(message_id, sender, to, subject, date, cc=None):
    message = EmailMessage()
    message['From'] = sender
    message['To'] = to
    if cc:
        message['Cc'] = cc
    message['Subject'] = subject
    message['Date'] = format_datetime(date)
    message['Message-ID'] = f'<{message_id}@example.com>'
    return message


def welcome():
    message = base_message(
        'sample-welcome',
        'msgReader Samples <samples@example.com>',
        'You <you@example.com>',
        'Welcome to msgReader',
        datetime(2026, 12, 5, 9, 30, tzinfo=TZ),
    )
    logo_cid = '<sample-logo@example.com>'
    message.set_content(
        'This is a sample email. msgReader shows .msg and .eml files right on your device.\n'
    )
    message.add_alternative(
        f'''<html><body style="font-family: -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; color: #0f172a; line-height: 1.55;">
<div style="max-width: 600px;">
<img src="cid:{logo_cid[1:-1]}" alt="msgReader" width="{LOGO_SIZE}" height="{LOGO_SIZE}" style="display: block; width: {LOGO_SIZE}px; height: {LOGO_SIZE}px;">
<h1 style="font-size: 22px; margin: 20px 0 8px;">Welcome to msgReader</h1>
<p>This is one of three sample emails, so you can look around before opening your own.
Everything happens on your device: msgReader never uploads your emails.</p>
<h2 style="font-size: 16px; margin: 24px 0 8px;">Things to try</h2>
<table cellpadding="0" cellspacing="0" style="border-collapse: collapse; width: 100%;">
<tr><td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; white-space: nowrap;"><b>j</b> / <b>k</b></td><td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;">Move between messages</td></tr>
<tr><td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;"><b>/</b></td><td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;">Search all open emails</td></tr>
<tr><td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;"><b>s</b></td><td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;">Bookmark/highlight a message</td></tr>
<tr><td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;"><b>?</b></td><td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;">Show all keyboard shortcuts</td></tr>
</table>
<p style="margin-top: 20px;">Open <b>Site visit: photos and report</b> to preview a PDF and a photo attachment.
The settings (gear icon) switch between light and dark mode, also for the email content.</p>
<p style="color: #64748b; font-size: 13px; margin-top: 24px;">Done looking? Delete the samples with the Delete key, or simply open your own .msg and .eml files.</p>
</div>
</body></html>''',
        subtype='html',
    )
    message.get_payload()[1].add_related(
        logo_png(), maintype='image', subtype='png', cid=logo_cid, filename='msgreader-logo.png'
    )
    return message


def site_visit():
    message = base_message(
        'sample-site-visit',
        'Jamie Rivera <jamie.rivera@example.com>',
        'You <you@example.com>',
        'Site visit: photos and report',
        datetime(2026, 12, 3, 16, 12, tzinfo=TZ),
        cc='Alex Chen <alex.chen@example.com>',
    )
    message.set_content(
        'Hi,\n\nhere are the notes from yesterday\'s visit to Riverside Court.\n'
        'The report is attached, together with a photo of blocks A and B.\n\n'
        'Short version: block A is ready for the roof, block B is two floors behind.\n\n'
        'Best,\nJamie\n'
    )
    message.add_alternative(
        '''<html><body style="font-family: -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; color: #0f172a; line-height: 1.55;">
<p>Hi,</p>
<p>here are the notes from yesterday's visit to Riverside Court.
The report is attached, together with a photo of blocks A and B.</p>
<table cellpadding="0" cellspacing="0" style="border-collapse: collapse; margin: 12px 0;">
<tr><td style="padding: 6px 16px 6px 0; color: #64748b;">Block A</td><td style="padding: 6px 0;"><b style="color: #15803d;">Ready for the roof</b></td></tr>
<tr><td style="padding: 6px 16px 6px 0; color: #64748b;">Block B</td><td style="padding: 6px 0;"><b style="color: #b45309;">Two floors behind</b></td></tr>
<tr><td style="padding: 6px 16px 6px 0; color: #64748b;">Roof trusses</td><td style="padding: 6px 0;"><b>Delivery not confirmed</b></td></tr>
</table>
<p>Best,<br>Jamie</p>
</body></html>''',
        subtype='html',
    )
    message.add_attachment(
        report_pdf(), maintype='application', subtype='pdf', filename='site-visit-report.pdf'
    )
    message.add_attachment(
        read_bytes(SITE_PHOTO), maintype='image', subtype='jpeg', filename='riverside-court.jpg'
    )
    return message


def lunch():
    message = base_message(
        'sample-lunch-reply',
        'Sam Okafor <sam.okafor@example.org>',
        'You <you@example.com>',
        'Re: Lunch on Friday?',
        datetime(2026, 12, 1, 12, 48, tzinfo=TZ),
    )
    message['In-Reply-To'] = '<sample-lunch@example.com>'
    message.set_content(
        'Friday works for me! The noodle place on Mill Street opens at 12,\n'
        'shall we meet there at 12:15?\n\n'
        'Sam\n\n'
        'On Tue, 1 Dec 2026 at 11:02, you wrote:\n'
        '> Hi Sam,\n'
        '>\n'
        '> it has been a while. Do you have time for lunch on Friday?\n'
        '> I am around the office all day.\n'
    )
    return message


def fix_boundaries(message, prefix):
    # Stable boundaries keep regenerated files diff-free
    for index, part in enumerate(message.walk()):
        if part.is_multipart():
            part.set_boundary(f'{prefix}-{index}')
    return message


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    for name, build in (
        ('welcome-to-msgreader.eml', welcome),
        ('site-visit-photos-and-report.eml', site_visit),
        ('re-lunch-on-friday.eml', lunch),
    ):
        path = os.path.join(OUT_DIR, name)
        message = fix_boundaries(build(), name.split('.')[0])
        with open(path, 'wb') as handle:
            handle.write(message.as_bytes())
        print(f'Generated {os.path.relpath(path)} ({os.path.getsize(path) // 1024} KB)')


if __name__ == '__main__':
    main()
