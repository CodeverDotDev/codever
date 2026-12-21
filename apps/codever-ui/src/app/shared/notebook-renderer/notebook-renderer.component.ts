import {
  Component,
  Input,
  OnChanges,
  SimpleChanges,
  ViewEncapsulation,
  ChangeDetectionStrategy,
} from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js';
import katex from 'katex';
import { renderMarkdownWithLatex } from '../render-latex.util';
import { CopyCodeButtonDirective } from '../directive/copy-code-button.directive';
import { NgClass } from '@angular/common';

/**
 * Renders a Jupyter Notebook (.ipynb) from its raw JSON string.
 *
 * Supports:
 *  - Markdown cells   → rendered via marked + DOMPurify (same as md2html pipe)
 *  - LaTeX math       → $...$, $$...$$, \(...\), \[...\] via KaTeX
 *  - Code cells        → syntax-highlighted via highlight.js with the notebook's kernel language
 *  - Outputs           → text/plain, text/html, text/latex, image/png, image/jpeg, error tracebacks
 *
 * The raw .ipynb JSON is passed via the [ipynbJson] input.
 * Parsed once on change and stored as a list of renderable cells.
 */
@Component({
  selector: 'app-notebook-renderer',
  templateUrl: './notebook-renderer.component.html',
  styleUrls: ['./notebook-renderer.component.scss'],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [CopyCodeButtonDirective, NgClass],
})
export class NotebookRendererComponent implements OnChanges {
  @Input() ipynbJson: string;

  /** Parsed cells ready for the template */
  cells: NotebookCell[] = [];

  /** Language detected from notebook metadata (e.g. 'python') */
  language = '';

  constructor(private sanitizer: DomSanitizer) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['ipynbJson'] && this.ipynbJson) {
      this.parseNotebook();
    }
  }

  // ---------------------------------------------------------------------------
  // Parsing
  // ---------------------------------------------------------------------------

  private parseNotebook(): void {
    try {
      const nb = JSON.parse(this.ipynbJson);

      // Detect the kernel language from notebook metadata (e.g. 'python', 'r', 'julia')
      this.language =
        nb.metadata?.kernelspec?.language?.toLowerCase() ||
        nb.metadata?.language_info?.name?.toLowerCase() ||
        '';

      this.cells = (nb.cells || []).map((cell: any, index: number) =>
        this.parseCell(cell, index)
      );
    } catch (e) {
      // If JSON is invalid, show an error cell
      this.cells = [
        {
          type: 'error',
          executionCount: null,
          sourceHtml: this.trustHtml(
            `<pre class="notebook-error">Failed to parse notebook: ${this.escapeHtml(
              String(e?.message ?? e)
            )}</pre>`
          ),
          outputs: [],
        },
      ];
    }
  }

  private parseCell(cell: any, index: number): NotebookCell {
    const source = this.joinSource(cell.source);

    if (cell.cell_type === 'markdown') {
      return {
        type: 'markdown',
        executionCount: null,
        sourceHtml: this.trustHtml(
          this.sanitizeWithKatex(renderMarkdownWithLatex(source))
        ),
        outputs: [],
      };
    }

    if (cell.cell_type === 'code') {
      return {
        type: 'code',
        executionCount: cell.execution_count ?? null,
        sourceHtml: this.trustHtml(this.highlightCode(source)),
        outputs: (cell.outputs || []).map((o: any) => this.parseOutput(o)),
      };
    }

    // raw cells or unknown types — render as plain preformatted text
    return {
      type: 'raw',
      executionCount: null,
      sourceHtml: this.trustHtml(`<pre>${this.escapeHtml(source)}</pre>`),
      outputs: [],
    };
  }

  // ---------------------------------------------------------------------------
  // Code highlighting
  // ---------------------------------------------------------------------------

  /** Highlight code using the notebook's kernel language, falling back to auto-detection */
  private highlightCode(code: string): string {
    const lang =
      this.language && hljs.getLanguage(this.language) ? this.language : null;
    const highlighted = lang
      ? hljs.highlight(code, { language: lang }).value
      : hljs.highlightAuto(code).value;
    return `<pre><code class="hljs${
      lang ? ' language-' + lang : ''
    }">${highlighted}</code></pre>`;
  }

  // ---------------------------------------------------------------------------
  // Output parsing
  // ---------------------------------------------------------------------------

  private parseOutput(output: any): NotebookOutput {
    // Stream output (stdout / stderr)
    if (output.output_type === 'stream') {
      return {
        type: output.name === 'stderr' ? 'stderr' : 'text',
        html: this.trustHtml(
          `<pre class="notebook-output-text">${this.escapeHtml(
            this.joinSource(output.text)
          )}</pre>`
        ),
      };
    }

    // Error traceback
    if (output.output_type === 'error') {
      const traceback = (output.traceback || [])
        .map((line: string) => this.stripAnsiCodes(line))
        .join('\n');
      return {
        type: 'error',
        html: this.trustHtml(
          `<pre class="notebook-output-error">${this.escapeHtml(
            traceback
          )}</pre>`
        ),
      };
    }

    // Rich display output (execute_result or display_data)
    // Priority: image/png > image/jpeg > image/svg+xml > text/latex > text/html > text/plain
    // Images are checked FIRST because text/html in display_data outputs (e.g. matplotlib)
    // often contains just metadata, not the actual plot.
    // text/latex is checked before text/html because libraries like SymPy emit both,
    // and the LaTeX version renders much more cleanly.
    // text/plain is checked last — it's usually a fallback label like "<Figure size 1200x400 ...>"
    const data = output.data || {};

    if (data['image/png']) {
      // Image data can be a string or an array of base64 lines — join and strip whitespace
      const base64 = this.joinBase64(data['image/png']);
      return {
        type: 'image',
        html: this.trustHtml(
          `<img src="data:image/png;base64,${base64}" alt="output image" class="notebook-output-image" />`
        ),
      };
    }
    if (data['image/jpeg']) {
      const base64 = this.joinBase64(data['image/jpeg']);
      return {
        type: 'image',
        html: this.trustHtml(
          `<img src="data:image/jpeg;base64,${base64}" alt="output image" class="notebook-output-image" />`
        ),
      };
    }
    if (data['image/svg+xml']) {
      // Encode SVG as a base64 data URI in an <img> tag rather than inlining it,
      // because DOMPurify strips critical SVG elements even with the svg profile enabled
      const svgRaw = this.joinSource(data['image/svg+xml']);
      const base64Svg = btoa(unescape(encodeURIComponent(svgRaw)));
      return {
        type: 'image',
        html: this.trustHtml(
          `<img src="data:image/svg+xml;base64,${base64Svg}" alt="output image" class="notebook-output-image" />`
        ),
      };
    }
    // text/latex — rendered by SymPy, Sage, etc.
    if (data['text/latex']) {
      const latex = this.joinSource(data['text/latex'])
        .replace(/^\$\$([\s\S]*)\$\$$/, '$1') // strip outer $$ if present
        .replace(/^\$([\s\S]*)\$$/, '$1') // strip outer $ if present
        .trim();
      try {
        return {
          type: 'html',
          html: this.trustHtml(
            this.sanitizeWithKatex(
              katex.renderToString(latex, {
                displayMode: true,
                throwOnError: false,
                trust: isTrustedKatexCommand,
              })
            )
          ),
        };
      } catch (_e) {
        return {
          type: 'text',
          html: this.trustHtml(
            `<pre class="notebook-output-text">${this.escapeHtml(
              this.joinSource(data['text/latex'])
            )}</pre>`
          ),
        };
      }
    }
    if (data['text/html']) {
      return {
        type: 'html',
        html: this.trustHtml(
          this.sanitizeWithKatex(this.joinSource(data['text/html']))
        ),
      };
    }
    if (data['text/plain']) {
      return {
        type: 'text',
        html: this.trustHtml(
          `<pre class="notebook-output-text">${this.escapeHtml(
            this.joinSource(data['text/plain'])
          )}</pre>`
        ),
      };
    }

    return { type: 'text', html: this.trustHtml('') };
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  /** Notebook cell sources can be a string or an array of strings */
  private joinSource(source: string | string[]): string {
    return Array.isArray(source) ? source.join('') : source || '';
  }

  /**
   * Join base64 image data that may be a string or an array of strings (split across lines).
   * Strips all whitespace/newlines so the data URI is valid. Anything that is
   * not base64 is dropped: the result goes into an attribute of trusted HTML,
   * so a quote in it could otherwise add attributes such as onerror.
   */
  private joinBase64(data: string | string[]): string {
    const raw = Array.isArray(data) ? data.join('') : data || '';
    const base64 = String(raw).replace(/\s/g, '');
    return BASE64_PATTERN.test(base64) ? base64 : '';
  }

  /** Strip ANSI escape codes (used in error tracebacks) */
  private stripAnsiCodes(text: string): string {
    // eslint-disable-next-line no-control-regex
    return text.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * DOMPurify.sanitize() with extra allowed tags/attrs for KaTeX output.
   * KaTeX renders math as nested <span> elements with class + style, which
   * default DOMPurify allows.  But KaTeX also emits MathML elements for
   * accessibility (e.g. <math>, <semantics>, <annotation>, <mrow>, etc.)
   * that need to be explicitly whitelisted.
   */
  private sanitizeWithKatex(html: string): string {
    return DOMPurify.sanitize(html, {
      ADD_TAGS: [
        'math',
        'semantics',
        'annotation',
        'mrow',
        'mi',
        'mo',
        'mn',
        'msup',
        'msub',
        'mfrac',
        'msqrt',
        'mroot',
        'mover',
        'munder',
        'munderover',
        'mtable',
        'mtr',
        'mtd',
        'mtext',
        'mspace',
        'mpadded',
        'menclose',
        'mglyph',
        'mmultiscripts',
        'mprescripts',
        'none',
      ],
      ADD_ATTR: [
        'encoding',
        'xmlns',
        'mathvariant',
        'displaystyle',
        'scriptlevel',
      ],
    });
  }

  /**
   * Bypass Angular's built-in sanitizer for HTML that has already been
   * sanitized by DOMPurify or built here from escaped text.  Angular's
   * [innerHTML] binding strips inline `style` attributes, which KaTeX needs
   * for proper math layout.  Never pass notebook content to this unescaped.
   */
  private trustHtml(html: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }
}

const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * KaTeX `trust` option: allow only links to web and mail addresses, so
 * notebook LaTeX can't produce javascript: links or raw HTML attributes.
 */
function isTrustedKatexCommand(context: {
  command: string;
  protocol?: string;
}): boolean {
  return (
    (context.command === '\\href' || context.command === '\\url') &&
    ['http', 'https', 'mailto'].includes(context.protocol ?? '')
  );
}

// ---------------------------------------------------------------------------
// Types used by the template
// ---------------------------------------------------------------------------

export interface NotebookCell {
  type: 'markdown' | 'code' | 'raw' | 'error';
  executionCount: number | null;
  sourceHtml: SafeHtml;
  outputs: NotebookOutput[];
}

export interface NotebookOutput {
  type: 'text' | 'html' | 'image' | 'error' | 'stderr';
  html: SafeHtml;
}
