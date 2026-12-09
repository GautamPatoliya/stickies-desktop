/** Where feedback goes. */
export const FEEDBACK_TO = 'patoliyagautam07@gmail.com';

export interface FeedbackContext {
  /** the person's name from Settings; may be empty */
  name: string;
  version: string;
  /** e.g. "macOS 15.2" or "Windows 10.0.22631" */
  os: string;
}

/** The draft: greeting and who's writing at the top, a gap to write in, and the details at the bottom. */
export function feedbackDraft(c: FeedbackContext): { subject: string; body: string } {
  const name = c.name.trim();
  const subject = `Stickies feedback${name ? ` from ${name}` : ''} (v${c.version})`;
  const body = [
    'Hi Gautam,',
    '',
    `${name ? `This is ${name}. ` : ''}I've been using Stickies, and here's my feedback:`,
    '',
    '',
    '',
    '',
    'Thanks,',
    name || '',
    '',
    '---',
    `Stickies ${c.version} on ${c.os}`,
    'Sent from Stickies > Settings > send feedback',
  ].join('\n');
  return { subject, body };
}

/** A Gmail compose window with To, Subject and the body already filled in. */
export function feedbackGmailUrl(c: FeedbackContext): string {
  const { subject, body } = feedbackDraft(c);
  const url = new URL('https://mail.google.com/mail/');
  url.searchParams.set('view', 'cm');
  url.searchParams.set('fs', '1');
  url.searchParams.set('to', FEEDBACK_TO);
  url.searchParams.set('su', subject);
  url.searchParams.set('body', body);
  return url.toString();
}
