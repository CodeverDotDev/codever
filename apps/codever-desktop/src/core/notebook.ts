/** A cell's text is either one text or a list of lines. */
const joinSource = (source: unknown): string =>
  Array.isArray(source)
    ? source.filter((line) => typeof line === 'string').join('')
    : typeof source === 'string'
    ? source
    : '';

/**
 * Returns the text of the Markdown and code cells of a Jupyter notebook, for
 * searching, or undefined if the text is not a notebook. An .ipynb file is
 * JSON with a list of cells. Imports nothing, so the page can use it as well.
 */
export function readNotebookText(json: string): string | undefined {
  let notebook: { cells?: unknown } | null;
  try {
    notebook = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (!Array.isArray(notebook?.cells)) {
    return undefined;
  }
  return notebook.cells
    .filter(
      (cell) => cell?.cell_type === 'markdown' || cell?.cell_type === 'code'
    )
    .map((cell) => joinSource(cell.source))
    .join('\n\n');
}
