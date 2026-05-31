import * as path from 'path';
import * as vscode from 'vscode';
import { renderQuarto } from './renderer';

export class QuartoPreview {
  static create(
    context: vscode.ExtensionContext,
    doc: vscode.TextDocument,
    onDispose: () => void,
  ): QuartoPreview {
    const docDir = vscode.Uri.file(path.dirname(doc.fileName));
    const panel = vscode.window.createWebviewPanel(
      'quartoPreview',
      `Preview: ${path.basename(doc.fileName)}`,
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(context.extensionUri, 'media'),
          vscode.Uri.joinPath(context.extensionUri, 'node_modules', 'katex', 'dist'),
          docDir,
        ],
      },
    );
    return new QuartoPreview(panel, context, doc, onDispose);
  }

  private disposed = false;
  private initialized = false;

  private constructor(
    private readonly panel: vscode.WebviewPanel,
    private readonly context: vscode.ExtensionContext,
    private readonly doc: vscode.TextDocument,
    onDispose: () => void,
  ) {
    panel.onDidDispose(() => {
      this.disposed = true;
      onDispose();
    });
  }

  reveal(): void {
    if (this.disposed) return;
    this.panel.reveal(vscode.ViewColumn.Beside, true);
  }

  dispose(): void {
    if (!this.disposed) this.panel.dispose();
  }

  update(): void {
    if (this.disposed) return;
    const body = renderQuarto(this.doc.getText());
    const rewritten = this.rewriteImageUrls(body);
    if (!this.initialized) {
      // Set the full document shell exactly once. Reassigning webview.html
      // reloads the whole webview and loses the scroll position, so every
      // subsequent change is pushed into the existing DOM via postMessage.
      this.panel.webview.html = this.wrap(rewritten);
      this.initialized = true;
    } else {
      void this.panel.webview.postMessage({ type: 'update', body: rewritten });
    }
  }

  private rewriteImageUrls(html: string): string {
    const docDir = vscode.Uri.file(path.dirname(this.doc.fileName));
    return html.replace(
      /<img\s+([^>]*?)src="([^"]+)"([^>]*)>/g,
      (_m, pre: string, src: string, post: string) => {
        if (/^(https?:|data:|file:|vscode-resource:|vscode-webview:)/i.test(src)) {
          return `<img ${pre}src="${src}"${post}>`;
        }
        const abs = vscode.Uri.joinPath(docDir, src);
        const webviewUri = this.panel.webview.asWebviewUri(abs);
        return `<img ${pre}src="${webviewUri}"${post}>`;
      },
    );
  }

  private wrap(body: string): string {
    const webview = this.panel.webview;
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'preview.css'),
    );
    const hljsUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'highlight.css'),
    );
    const katexUri = webview.asWebviewUri(
      vscode.Uri.joinPath(
        this.context.extensionUri,
        'node_modules',
        'katex',
        'dist',
        'katex.min.css',
      ),
    );
    const nonce = makeNonce();
    const csp = [
      `default-src 'none'`,
      `img-src ${webview.cspSource} https: data:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `font-src ${webview.cspSource}`,
      `script-src 'nonce-${nonce}'`,
    ].join('; ');
    const docName = path.basename(this.doc.fileName);
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <link rel="stylesheet" href="${katexUri}">
  <link rel="stylesheet" href="${hljsUri}">
  <link rel="stylesheet" href="${styleUri}">
  <title>${escapeAttr(docName)}</title>
</head>
<body>
<article class="qmd-preview">
${body}
</article>
<script nonce="${nonce}">
  (function () {
    const article = document.querySelector('article.qmd-preview');
    window.addEventListener('message', function (event) {
      const msg = event.data;
      if (msg && msg.type === 'update' && article) {
        // Replace only the rendered content. The window keeps its current
        // scroll position because the document itself is never reloaded.
        article.innerHTML = msg.body;
      }
    });
  })();
</script>
</body>
</html>`;
  }
}

function makeNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let nonce = '';
  for (let i = 0; i < 32; i++) {
    nonce += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return nonce;
}

function escapeAttr(s: string): string {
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
