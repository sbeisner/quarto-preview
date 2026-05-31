import * as vscode from 'vscode';
import { QuartoPreview } from './preview';

const QUARTO_LANG = 'quarto';

function isQuarto(doc: vscode.TextDocument): boolean {
  return doc.languageId === QUARTO_LANG || doc.fileName.toLowerCase().endsWith('.qmd');
}

export function activate(context: vscode.ExtensionContext): void {
  const previews = new Map<string, QuartoPreview>();

  const openPreview = vscode.commands.registerCommand('quartoRenderer.openPreview', () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !isQuarto(editor.document)) {
      vscode.window.showInformationMessage('Open a .qmd file to preview.');
      return;
    }
    const key = editor.document.uri.toString();
    let preview = previews.get(key);
    if (preview) {
      preview.reveal();
    } else {
      preview = QuartoPreview.create(context, editor.document, () => previews.delete(key));
      previews.set(key, preview);
    }
    preview.update();
  });

  context.subscriptions.push(openPreview);

  const debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const UPDATE_DELAY_MS = 150;

  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((e) => {
      const key = e.document.uri.toString();
      const preview = previews.get(key);
      if (!preview) return;
      const existing = debounceTimers.get(key);
      if (existing) clearTimeout(existing);
      debounceTimers.set(
        key,
        setTimeout(() => {
          debounceTimers.delete(key);
          preview.update();
        }, UPDATE_DELAY_MS),
      );
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidCloseTextDocument((doc) => {
      const preview = previews.get(doc.uri.toString());
      if (preview) preview.dispose();
    }),
  );
}

export function deactivate(): void {
  // nothing — panels are tracked via subscriptions
}
