import {act, render, screen} from '@testing-library/react';
import MDXComponents from '../index';

jest.mock('@theme-original/MDXComponents', () => ({
  __esModule: true,
  default: {a: 'a'},
}), {virtual: true});

describe('Markdown tables', () => {
  const originalResizeObserver = window.ResizeObserver;
  let resize: () => void;
  const observe = jest.fn();
  const disconnect = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    window.ResizeObserver = jest.fn(function (callback: () => void) {
      resize = callback;
      return {observe, disconnect};
    }) as unknown as typeof ResizeObserver;
  });

  afterAll(() => {
    window.ResizeObserver = originalResizeObserver;
  });

  it('keeps the other MDX components', () => {
    expect(MDXComponents).toHaveProperty('a', 'a');
  });

  it('is focusable only while it overflows', () => {
    const Table = MDXComponents.table;
    const {unmount} = render(<Table aria-label="Licences"><tbody><tr><td>CC0</td></tr></tbody></Table>);
    const table = screen.getByRole('table', {name: 'Licences'});
    expect(observe.mock.calls.map(([element]) => element)).toEqual([table, table.querySelector('tbody')]);

    let content = 600;
    Object.defineProperty(table, 'clientWidth', {configurable: true, get: () => 358});
    Object.defineProperty(table, 'scrollWidth', {configurable: true, get: () => content});
    act(() => resize());
    expect(table).toHaveAttribute('tabindex', '0');
    expect(table).toHaveAttribute('data-scrollable', 'true');

    // A one pixel rounding difference is not overflow.
    content = 359;
    act(() => resize());
    expect(table).not.toHaveAttribute('tabindex');
    expect(table).toHaveAttribute('data-scrollable', 'false');

    unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
