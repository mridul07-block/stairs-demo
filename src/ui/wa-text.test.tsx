import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WaText } from './wa-text';

const html = (text: string) => renderToStaticMarkup(<WaText text={text} />);

describe('WhatsApp text as the phone shows it', () => {
  it('draws *bold* and _italic_ without the marks', () => {
    expect(html('Welcome to *STAIRS*, _see you soon_.')).toBe(
      'Welcome to <strong>STAIRS</strong>, <em>see you soon</em>.',
    );
  });

  it('makes links clickable and leaves an underscore inside a link alone', () => {
    expect(html('Form: https://example.com/p/a_b_c done')).toBe(
      'Form: <a href="https://example.com/p/a_b_c" target="_blank" rel="noopener noreferrer">https://example.com/p/a_b_c</a> done',
    );
  });

  it('never reads the text as HTML', () => {
    expect(html('<b>hi</b> * not bold')).toBe('&lt;b&gt;hi&lt;/b&gt; * not bold');
  });
});
