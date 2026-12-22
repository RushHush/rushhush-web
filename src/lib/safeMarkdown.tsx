import type { ReactNode } from 'react';

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  // Matches: **bold**, `code`, or https?:// URLs (excluding trailing punctuation common in prose)
  const tokenRe = /(`[^`\n]+`|\*\*[^*\n]+\*\*|https?:\/\/[^\s<>"'`]+)/g;
  const out: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      out.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith('`') && token.endsWith('`') && token.length >= 2) {
      out.push(
        <code key={key} className="md-inline-code mono">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**') && token.length >= 4) {
      out.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      let cleanUrl = token;
      let trailing = '';
      while (/[.,!?;:)\]]$/.test(cleanUrl)) {
        trailing = cleanUrl.slice(-1) + trailing;
        cleanUrl = cleanUrl.slice(0, -1);
      }
      if (isSafeHttpUrl(cleanUrl)) {
        out.push(
          <a
            key={key}
            href={cleanUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="md-link"
          >
            {cleanUrl}
          </a>,
        );
        if (trailing) out.push(trailing);
      } else {
        out.push(token);
      }
    } else {
      out.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    out.push(text.slice(lastIndex));
  }
  return out;
}

/**
 * Lightweight XSS-safe Markdown renderer (zero dangerouslySetInnerHTML).
 * Supports fenced code blocks (```), inline code (`), bold (**), and http/https links.
 */
export function SafeMarkdown({ text }: { text: string }) {
  if (!text) return null;
  const parts: ReactNode[] = [];
  const fenceRe = /```(?:[a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let blockIdx = 0;

  while ((match = fenceRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const before = text.slice(lastIndex, match.index);
      const lines = before.split('\n');
      lines.forEach((line, i) => {
        if (i > 0) parts.push(<br key={`br-${blockIdx}-${i}`} />);
        parts.push(...renderInline(line, `inl-${blockIdx}-${i}`));
      });
    }
    const codeContent = match[1].replace(/\n$/, '');
    parts.push(
      <pre key={`code-${blockIdx}`} className="md-code-block mono">
        <code>{codeContent}</code>
      </pre>,
    );
    lastIndex = match.index + match[0].length;
    blockIdx++;
  }

  if (lastIndex < text.length) {
    const rest = text.slice(lastIndex);
    const lines = rest.split('\n');
    lines.forEach((line, i) => {
      if (i > 0) parts.push(<br key={`br-end-${i}`} />);
      parts.push(...renderInline(line, `inl-end-${i}`));
    });
  }

  return <div className="md-body">{parts}</div>;
}
