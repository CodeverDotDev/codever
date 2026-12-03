import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { renderLatex, renderMarkdownWithLatex } from './render-latex.util';

describe('renderMarkdownWithLatex', () => {
  const derivative = String.raw`\frac{\partial L}{\partial b_i^l}
=
\frac{\partial L}{\partial z_i^l}
\cdot 1
=
\delta_i^l`;

  for (const [open, close] of [['\\[', '\\]'], ['$$', '$$']]) {
    it(`should preserve multiline math HTML with ${open} delimiters`, () => {
      const result = renderMarkdownWithLatex(
        `${open}\n${derivative}\n${close}`
      );
      const expected = katex.renderToString(derivative, {
        displayMode: true,
        throwOnError: true,
      });

      expect(result).toContain(expected);
      expect(result).not.toContain('<h1');
      expect(result).not.toContain('<em>');
    });
  }

  it('should preserve math in headings, emphasis, and list items', () => {
    const math = String.raw`a_i^l = \phi_l(z_i^l)`;
    const expected = katex.renderToString(math);
    const result = renderMarkdownWithLatex(
      `## Activation \\(${math}\\)\n\n**\\(${math}\\)**\n\n- \\(${math}\\)`
    );
    const container = document.createElement('div');
    container.innerHTML = result;

    expect(container.querySelector('h2 .katex')).not.toBeNull();
    expect(container.querySelector('strong .katex')).not.toBeNull();
    expect(container.querySelector('li .katex')).not.toBeNull();
    expect(result.split(expected).length - 1).toBe(3);
  });

  it('should leave Markdown-like math text intact', () => {
    const math = String.raw`\text{a * b * c and $x^2$}`;
    expect(renderMarkdownWithLatex(`\\(${math}\\)`)).toContain(
      katex.renderToString(math)
    );
  });

  it('should preserve code, currency, and ordinary Markdown', () => {
    const result = renderMarkdownWithLatex(
      '# Title\n\n**Bold** costs $5 or $40.\n\n' +
      '`\\(x^2\\)`\n\n```tex\n\\[x^2\\]\n```\n\n\\(y^2\\)'
    );

    expect(result).toContain('<h1');
    expect(result).toContain('<strong>Bold</strong>');
    expect(result).toContain('costs $5 or $40.');
    expect(result).toContain('<code>\\(x^2\\)</code>');
    // Compare text only: once the md2html pipe has been loaded in the same
    // test worker, its global highlight.js renderer wraps code in spans.
    expect(result.replace(/<[^>]+>/g, '')).toContain('\\[x^2\\]');
    expect((result.match(/class="katex"/g) || []).length).toBe(1);
  });

  it('should render a lone inline variable inside a Markdown list item', () => {
    const result = renderMarkdownWithLatex(
      '1. **Rename it.** `t` reads better: "$\\sum (x_i - t)^2$ — the ' +
      'total squared error if you answer $t$".'
    );
    const container = document.createElement('div');
    container.innerHTML = result;

    expect(container.querySelectorAll('li .katex').length).toBe(2);
    expect(container.querySelector('li code').textContent).toBe('t');
    expect(container.textContent).not.toContain('$t$');
  });

  it('should not replace user text that resembles a math placeholder', () => {
    const result = renderMarkdownWithLatex(
      'CODEVERMATH0END CODEVERMATHX0END \\(x^2\\)'
    );

    expect(result).toContain('CODEVERMATH0END CODEVERMATHX0END');
    expect(result).toContain(katex.renderToString('x^2'));
  });
});

describe('renderLatex', () => {
  // ---------------------------------------------------------------------------
  // Null / empty / no-math input
  // ---------------------------------------------------------------------------

  it('should return null for null input', () => {
    expect(renderLatex(null)).toBeNull();
  });

  it('should return undefined for undefined input', () => {
    expect(renderLatex(undefined)).toBeUndefined();
  });

  it('should return empty string for empty input', () => {
    expect(renderLatex('')).toBe('');
  });

  it('should return plain text unchanged when there is no math', () => {
    const text = 'Hello world, no math here.';
    expect(renderLatex(text)).toBe(text);
  });

  // ---------------------------------------------------------------------------
  // Inline math: $...$
  // ---------------------------------------------------------------------------

  it('should render inline math with single dollar signs', () => {
    const result = renderLatex('The formula $E=mc^2$ is famous.');
    expect(result).toContain('katex');
    expect(result).toContain('The formula');
    expect(result).toContain('is famous.');
    // The raw LaTeX should no longer appear literally
    expect(result).not.toContain('$E=mc^2$');
  });

  it('should render multiple inline math expressions in the same text', () => {
    const result = renderLatex('We have $a_1$ and $b^2$ here.');
    // Both should be rendered — count katex occurrences
    const matches = result.match(/katex/g);
    expect(matches.length).toBeGreaterThanOrEqual(2);
    expect(result).not.toContain('$a_1$');
    expect(result).not.toContain('$b^2$');
  });

  // ---------------------------------------------------------------------------
  // Display math: $$...$$
  // ---------------------------------------------------------------------------

  it('should render display math with double dollar signs', () => {
    const result = renderLatex('$$\\int_0^1 x^2 dx$$');
    expect(result).toContain('katex');
    expect(result).not.toContain('$$');
  });

  it('should render multi-line display math', () => {
    const result = renderLatex('$$\n\\frac{a}{b}\n$$');
    expect(result).toContain('katex');
    expect(result).not.toContain('$$');
  });

  // ---------------------------------------------------------------------------
  // Display math: \[...\]
  // ---------------------------------------------------------------------------

  it('should render display math with backslash-bracket delimiters', () => {
    const result = renderLatex('\\[x^2 + y^2 = z^2\\]');
    expect(result).toContain('katex');
    expect(result).not.toContain('\\[');
    expect(result).not.toContain('\\]');
  });

  // ---------------------------------------------------------------------------
  // Inline math: \(...\)
  // ---------------------------------------------------------------------------

  it('should render inline math with backslash-paren delimiters', () => {
    const result = renderLatex('The value \\(\\alpha\\) is small.');
    expect(result).toContain('katex');
    expect(result).toContain('The value');
    expect(result).toContain('is small.');
  });

  // ---------------------------------------------------------------------------
  // Fenced code blocks should be untouched
  // ---------------------------------------------------------------------------

  it('should NOT process dollar signs inside fenced code blocks', () => {
    const input = '```python\nprice = $100\n```';
    const result = renderLatex(input);
    // The code block should pass through unchanged
    expect(result).toBe(input);
  });

  it('should process math outside code blocks but leave code blocks intact', () => {
    const input = 'Math: $x^2$\n\n```\n$not_math$\n```\n\nMore math: $y^2$';
    const result = renderLatex(input);
    // Math outside code should be rendered
    expect(result).toContain('katex');
    // Code block content should be preserved as-is
    expect(result).toContain('```\n$not_math$\n```');
  });

  // ---------------------------------------------------------------------------
  // Escaped dollars should NOT trigger math mode
  // ---------------------------------------------------------------------------

  it('should not render escaped dollar signs as math', () => {
    const input = 'Price is \\$100 and \\$200.';
    const result = renderLatex(input);
    // No katex rendering should occur
    expect(result).not.toContain('class="katex"');
  });

  // ---------------------------------------------------------------------------
  // Graceful degradation for malformed LaTeX
  // ---------------------------------------------------------------------------

  it('should degrade gracefully for invalid LaTeX (not throw)', () => {
    // KaTeX with throwOnError: false still renders, but with an error span
    // The function should never throw
    expect(() => renderLatex('$\\invalidcommandxyz$')).not.toThrow();
  });

  // ---------------------------------------------------------------------------
  // Mixed content
  // ---------------------------------------------------------------------------

  it('should handle mixed inline and display math', () => {
    const input = 'Inline $a+b^2$ and display:\n$$c+d$$\nDone.';
    const result = renderLatex(input);
    expect(result).toContain('katex');
    expect(result).toContain('Done.');
    expect(result).not.toContain('$a+b^2$');
    expect(result).not.toContain('$$c+d$$');
  });

  it('should handle all four delimiter styles together', () => {
    const input = [
      'Inline dollar: $a^2$',
      'Inline paren: \\(b\\)',
      'Display dollar: $$c$$',
      'Display bracket: \\[d\\]',
    ].join('\n');
    const result = renderLatex(input);
    const matches = result.match(/katex/g);
    // All four expressions should produce katex output
    expect(matches.length).toBeGreaterThanOrEqual(4);
  });

  // ---------------------------------------------------------------------------
  // Edge cases
  // ---------------------------------------------------------------------------

  it('should render single-token math that has a TeX signal char', () => {
    const result = renderLatex('$x^2$');
    expect(result).toContain('katex');
  });

  it('should render bare single-variable math', () => {
    const result = renderLatex('The value $x$ is small.');
    expect(result).toContain(katex.renderToString('x'));
    expect(result).not.toContain('$x$');
  });

  it('should render a primed single variable', () => {
    const result = renderLatex("The derivative $f'$ exists.");
    expect(result).toContain(katex.renderToString("f'"));
  });

  it('should render both a sum and a lone variable on the same line', () => {
    // Regression: "$\sum (x_i - t)^2$ — ... if you answer $t$" left `$t$` raw
    const input =
      '"$\\sum (x_i - t)^2$ — the total squared error if you answer $t$".';
    const result = renderLatex(input);
    expect(result).toContain(katex.renderToString('\\sum (x_i - t)^2'));
    expect(result).toContain(katex.renderToString('t'));
    expect(result).not.toContain('$t$');
    expect((result.match(/class="katex"/g) || []).length).toBe(2);
  });

  it('should NOT render multi-word prose without a TeX signal', () => {
    const input = 'Pay $ab$ or $abc$ later.';
    expect(renderLatex(input)).toBe(input);
  });

  it('should not treat adjacent dollar signs in text as math (e.g. $$ with nothing)', () => {
    // Empty display math — KaTeX handles empty string gracefully
    const result = renderLatex('$$$$');
    // Should not throw
    expect(result).toBeDefined();
  });

  it('should not treat a lone dollar sign as math', () => {
    const input = 'This costs $ and that costs $.';
    const result = renderLatex(input);
    // No katex rendering — single $ with space after is not math
    expect(result).toBe(input);
  });

  // ---------------------------------------------------------------------------
  // Regression: prose with stray dollar signs must NOT be mangled into math
  // ---------------------------------------------------------------------------

  it('should NOT render currency amounts as math', () => {
    const input = 'Pro is ~$4–6/month or ~$40–50/year with a $2 GB cap.';
    const result = renderLatex(input);
    expect(result).not.toContain('class="katex"');
    expect(result).toBe(input);
  });

  it('should NOT process dollar signs inside inline code spans', () => {
    const input = 'MongoDB `$text` cannot search ciphertext.';
    const result = renderLatex(input);
    expect(result).not.toContain('class="katex"');
    expect(result).toBe(input);
  });

  it('should NOT pair dollar signs across a table of prose (mixed currency + `$text`)', () => {
    const input =
      'Storage/disk-level at rest lets `$text` search work, priced at ~$5/mo up to $40.';
    const result = renderLatex(input);
    expect(result).not.toContain('class="katex"');
    expect(result).toBe(input);
  });
});
