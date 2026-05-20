# Quarto Live Preview

A VS Code extension that renders an **approximation** of a Quarto (`.qmd`)
document in a side panel, live, without running `quarto render`. Useful for
fast iteration on prose, structure, math, and references when you don't need
the executed outputs.

## What it does

- **Side-by-side**: source editor on one side, rendered preview on the other.
- **Live updates** on every keystroke — no save required.
- Renders:
  - Markdown (CommonMark + tables + typography).
  - YAML frontmatter as a styled header.
  - Math with KaTeX (`$inline$` and `$$display$$`).
  - Code chunks (` ```{r} `, ` ```{python} `, …) as syntax-highlighted blocks —
    **not executed**.
  - Cross-references: `@fig-foo`, `@tbl-foo`, `@eq-foo`, `@sec-foo` resolve to
    `Figure N` / `Table N` / etc. based on the order of `{#fig-foo}`-style
    anchors in the document. Unresolved refs are shown in a warning color.

## Try it

```sh
npm install
npm run compile
```

Then open this folder in VS Code and press **F5** to launch an Extension
Development Host with `sample.qmd` preloaded. Run **Quarto: Open Live Preview
to the Side** from the command palette (or `Cmd+K V` / `Ctrl+K V`).

## Limitations

This is a deliberate approximation:

- Code is never executed — no plots, no computed values.
- Callouts (`::: {.callout-note}`) and fenced divs are passed through as-is.
- Chunk options (`#| key: value`) are stripped from rendered code blocks.
- Cross-references don't link to anchors (anchors are stripped in render).

For the full executed output, use the official Quarto extension and
`quarto render`.
