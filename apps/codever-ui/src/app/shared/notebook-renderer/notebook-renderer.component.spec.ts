import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SimpleChange } from '@angular/core';
import { NotebookRendererComponent } from './notebook-renderer.component';

describe('NotebookRendererComponent', () => {
  let fixture: ComponentFixture<NotebookRendererComponent>;
  let component: NotebookRendererComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [NotebookRendererComponent] });
    fixture = TestBed.createComponent(NotebookRendererComponent);
    component = fixture.componentInstance;
  });

  function render(ipynbJson: string): HTMLElement {
    component.ipynbJson = ipynbJson;
    component.ngOnChanges({
      ipynbJson: new SimpleChange(undefined, ipynbJson, true),
    });
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function notebookWithOutput(data: Record<string, unknown>): string {
    return JSON.stringify({
      metadata: { kernelspec: { language: 'python' } },
      cells: [
        {
          cell_type: 'code',
          execution_count: 1,
          source: 'x',
          outputs: [{ output_type: 'execute_result', data }],
        },
      ],
    });
  }

  /** Every element with an event handler attribute or a javascript: URL. */
  function scriptableElements(root: HTMLElement): Element[] {
    return Array.from(root.querySelectorAll('*')).filter((element) =>
      Array.from(element.attributes).some(
        (attribute) =>
          attribute.name.startsWith('on') ||
          /^\s*javascript:/i.test(attribute.value)
      )
    );
  }

  it('renders markdown and code cells', () => {
    const root = render(
      JSON.stringify({
        metadata: { kernelspec: { language: 'python' } },
        cells: [
          { cell_type: 'markdown', source: ['# Title'] },
          {
            cell_type: 'code',
            execution_count: 1,
            source: ['print(1)'],
            outputs: [],
          },
        ],
      })
    );

    expect(root.querySelector('h1')?.textContent).toContain('Title');
    expect(root.querySelector('code.hljs')?.textContent).toContain('print(1)');
  });

  it('shows the parse error of invalid JSON as text', () => {
    const root = render('<img src=x onerror=alert(1)>');

    expect(root.querySelector('img')).toBeNull();
    expect(scriptableElements(root)).toEqual([]);
    expect(root.querySelector('.notebook-error')?.textContent).toContain(
      'Failed to parse notebook'
    );
  });

  it('renders a LaTeX output with KaTeX', () => {
    const root = render(notebookWithOutput({ 'text/latex': '$$x^2$$' }));

    expect(root.querySelector('.katex')).not.toBeNull();
  });

  it('does not turn a javascript: \\href in a LaTeX output into a link', () => {
    const root = render(
      notebookWithOutput({
        'text/latex': '$$\\href{javascript:alert(1)}{click}$$',
      })
    );

    expect(scriptableElements(root)).toEqual([]);
    expect(root.querySelector('a[href^="javascript"]')).toBeNull();
  });

  it('keeps an https \\href in a LaTeX output', () => {
    const root = render(
      notebookWithOutput({
        'text/latex': '$$\\href{https://www.codever.dev}{Codever}$$',
      })
    );

    expect(
      root.querySelector('a[href="https://www.codever.dev"]')
    ).not.toBeNull();
  });

  it('drops raw HTML commands in a LaTeX output', () => {
    const root = render(
      notebookWithOutput({
        'text/latex': '$$\\htmlData{onclick=alert(1)}{x}$$',
      })
    );

    expect(scriptableElements(root)).toEqual([]);
  });

  it('renders base64 PNG data as an image', () => {
    const root = render(
      notebookWithOutput({ 'image/png': ['iVBORw0KGgo\n', 'AAAA=='] })
    );

    expect(root.querySelector('img')?.getAttribute('src')).toBe(
      'data:image/png;base64,iVBORw0KGgoAAAA=='
    );
  });

  it('does not let image data break out of the src attribute', () => {
    const root = render(
      notebookWithOutput({ 'image/png': 'x"/onerror="alert(1)' })
    );

    expect(scriptableElements(root)).toEqual([]);
    expect(root.querySelector('img')?.getAttribute('src')).toBe(
      'data:image/png;base64,'
    );
  });

  it('sanitizes HTML outputs', () => {
    const root = render(
      notebookWithOutput({
        'text/html':
          '<b>bold</b><img src=x onerror=alert(1)><script>x</script>',
      })
    );

    expect(root.querySelector('b')?.textContent).toBe('bold');
    expect(root.querySelector('script')).toBeNull();
    expect(scriptableElements(root)).toEqual([]);
  });
});
