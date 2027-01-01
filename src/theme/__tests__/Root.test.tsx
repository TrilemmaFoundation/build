import {renderToStaticMarkup} from 'react-dom/server';
import Root from '../Root';

jest.mock('@fontsource/roboto/files/roboto-latin-400-normal.woff2', () => ({default: '/400.woff2'}));
jest.mock('@fontsource/roboto/files/roboto-latin-500-normal.woff2', () => ({default: '/500.woff2'}));
jest.mock('@fontsource/roboto/files/roboto-latin-600-normal.woff2', () => ({default: '/600.woff2'}));
jest.mock('@fontsource/roboto/files/roboto-latin-700-normal.woff2', () => ({default: '/700.woff2'}));

describe('Root', () => {
  it('preloads each first-paint font weight and renders the page', () => {
    const page = document.createElement('div');
    page.innerHTML = renderToStaticMarkup(<Root><main>Page</main></Root>);
    const preloads = [...page.querySelectorAll('link')];
    expect(preloads.map((link) => link.getAttribute('href'))).toEqual(['/400.woff2', '/500.woff2', '/600.woff2', '/700.woff2']);
    for (const link of preloads) {
      expect(link).toHaveAttribute('rel', 'preload');
      expect(link).toHaveAttribute('as', 'font');
      expect(link).toHaveAttribute('type', 'font/woff2');
      // Without crossorigin the browser downloads a preloaded font twice.
      expect(link).toHaveAttribute('crossorigin', 'anonymous');
    }
    expect(page.querySelector('main')).toHaveTextContent('Page');
  });
});
