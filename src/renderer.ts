import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js';
import katex from 'katex';
import * as yaml from 'js-yaml';
// markdown-it-texmath has no type declarations; require at runtime.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const texmath = require('markdown-it-texmath');

const md: MarkdownIt = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
  breaks: false,
  highlight: (code: string, lang: string): string => {
    const language = (lang || '').trim();
    if (language && hljs.getLanguage(language)) {
      try {
        const out = hljs.highlight(code, { language, ignoreIllegals: true }).value;
        return `<pre class="hljs"><code class="language-${language}">${out}</code></pre>`;
      } catch {
        /* fall through */
      }
    }
    return `<pre class="hljs"><code>${md.utils.escapeHtml(code)}</code></pre>`;
  },
});

md.use(texmath, {
  engine: katex,
  delimiters: 'dollars',
  katexOptions: { throwOnError: false, strict: false },
});

const REF_LABELS: Record<string, string> = {
  fig: 'Figure',
  tbl: 'Table',
  eq: 'Eq.',
  sec: 'Section',
};

export function renderQuarto(src: string): string {
  // 1. Frontmatter
  let frontmatterHtml = '';
  let body = src;
  const fmMatch = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (fmMatch) {
    frontmatterHtml = renderFrontmatter(fmMatch[1]);
    body = src.slice(fmMatch[0].length);
  }

  // 2. Quarto code-chunk syntax → standard fenced
  //    ```{python, echo=false} → ```python
  body = body.replace(/^([ \t]*)```\{([a-zA-Z0-9_+-]+)[^}]*\}/gm, '$1```$2');

  // 3. Build cross-reference numbering map from anchors in source order.
  //    Supports both {#kind-id} attribute syntax and `#| label: kind-id` chunk options.
  const refs = new Map<string, string>();
  const counters: Record<string, number> = { fig: 0, tbl: 0, eq: 0, sec: 0 };
  const idRegex =
    /\{#(fig|tbl|eq|sec)-([a-zA-Z0-9][a-zA-Z0-9_-]*)[^}]*\}|^[ \t]*#\|\s*label:\s*["']?(fig|tbl|eq|sec)-([a-zA-Z0-9][a-zA-Z0-9_-]*)/gm;
  for (const m of body.matchAll(idRegex)) {
    const kind = m[1] ?? m[3];
    const id = m[2] ?? m[4];
    if (!kind || !id) continue;
    const key = `${kind}-${id}`;
    if (refs.has(key)) continue;
    counters[kind] = (counters[kind] ?? 0) + 1;
    refs.set(key, `${REF_LABELS[kind]} ${counters[kind]}`);
  }

  // 4. Strip Quarto chunk-option lines (`#| key: value`) inside fenced code blocks
  //    so they don't appear in rendered code.
  body = stripChunkOptions(body);

  // 5. Strip {#…} attribute markers (anchors lost, but acceptable for approximation).
  body = body.replace(/\{#[a-zA-Z0-9_-]+[^}]*\}/g, '');

  // 6. Inline @ref resolution.
  body = body.replace(
    /(^|[^A-Za-z0-9_])@((?:fig|tbl|eq|sec)-[a-zA-Z0-9][a-zA-Z0-9_-]*)/g,
    (_orig, lead: string, key: string) => {
      const label = refs.get(key);
      if (label) {
        return `${lead}<span class="qmd-xref">${label}</span>`;
      }
      return `${lead}<span class="qmd-xref qmd-xref-unresolved">@${key}</span>`;
    },
  );

  const rendered = md.render(body);
  return `${frontmatterHtml}\n${rendered}`;
}

function stripChunkOptions(body: string): string {
  const lines = body.split('\n');
  let inFence = false;
  let fenceMarker = '';
  const out: string[] = [];
  for (const line of lines) {
    const trimmed = line.trimStart();
    if (!inFence) {
      const m = trimmed.match(/^(`{3,}|~{3,})/);
      if (m) {
        inFence = true;
        fenceMarker = m[1];
      }
      out.push(line);
    } else {
      if (trimmed.startsWith(fenceMarker)) {
        inFence = false;
        fenceMarker = '';
        out.push(line);
        continue;
      }
      if (trimmed.startsWith('#|')) continue;
      out.push(line);
    }
  }
  return out.join('\n');
}

function renderFrontmatter(raw: string): string {
  let parsed: unknown;
  try {
    // CORE_SCHEMA avoids auto-converting bare ISO dates to JS Date objects.
    parsed = yaml.load(raw, { schema: yaml.CORE_SCHEMA });
  } catch {
    return `<pre class="qmd-fm-raw">${escapeHtml(raw)}</pre>`;
  }
  if (!parsed || typeof parsed !== 'object') return '';
  const meta = parsed as Record<string, unknown>;
  const parts: string[] = [];
  if (meta.title != null) {
    parts.push(`<h1 class="qmd-fm-title">${escapeHtml(String(meta.title))}</h1>`);
  }
  if (meta.subtitle != null) {
    parts.push(`<p class="qmd-fm-subtitle">${escapeHtml(String(meta.subtitle))}</p>`);
  }
  if (meta.author != null) {
    parts.push(`<p class="qmd-fm-author">${escapeHtml(formatAuthor(meta.author))}</p>`);
  }
  if (meta.date != null) {
    parts.push(`<p class="qmd-fm-date">${escapeHtml(String(meta.date))}</p>`);
  }
  if (parts.length === 0) return '';
  return `<header class="qmd-fm">${parts.join('')}</header>`;
}

function formatAuthor(a: unknown): string {
  if (typeof a === 'string') return a;
  if (Array.isArray(a)) return a.map(formatAuthor).join(', ');
  if (a && typeof a === 'object') {
    const name = (a as Record<string, unknown>).name;
    if (typeof name === 'string') return name;
  }
  return String(a);
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}
