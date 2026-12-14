export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class UnsafeEmailLinkError extends Error {
  constructor() {
    super(
      'Email links must use absolute HTTP or HTTPS URLs without credentials.',
    );
    this.name = 'UnsafeEmailLinkError';
  }
}

export function escapeEmailLink(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new UnsafeEmailLinkError();
  }

  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.username !== '' ||
    url.password !== ''
  ) {
    throw new UnsafeEmailLinkError();
  }

  return escapeHtml(url.href);
}
