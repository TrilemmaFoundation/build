import {act, render, renderHook} from '@testing-library/react';
import {renderToString} from 'react-dom/server';
import {useWindowSize} from '../useWindowSize';

describe('useWindowSize', () => {
  const originalMatchMedia = window.matchMedia;
  const originalResizeObserver = window.ResizeObserver;
  let matches: boolean;
  let listeners: Set<() => void>;
  let resize: () => void;
  const matchMedia = jest.fn();
  const observe = jest.fn();
  const disconnect = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    matches = false;
    listeners = new Set();
    matchMedia.mockImplementation((media: string) => ({
      media,
      get matches() { return matches; },
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    }));
    window.matchMedia = matchMedia;
    window.ResizeObserver = jest.fn(function (callback: () => void) {
      resize = callback;
      return {observe, disconnect};
    }) as unknown as typeof ResizeObserver;
  });

  afterAll(() => {
    window.matchMedia = originalMatchMedia;
    window.ResizeObserver = originalResizeObserver;
  });

  it('reports ssr when rendered on the server', () => {
    function Size() {
      return <>{useWindowSize()}</>;
    }
    expect(renderToString(<Size />)).toBe('ssr');
    expect(matchMedia).not.toHaveBeenCalled();
    // The same component reports the real size once mounted.
    expect(render(<Size />).container).toHaveTextContent('mobile');
  });

  it.each([
    [undefined, '(min-width: 997px)'],
    [{desktopBreakpoint: 576}, '(min-width: 577px)'],
  ])('asks the media query the CSS uses (%p)', (options, media) => {
    matches = true;
    const {result} = renderHook(() => useWindowSize(options));
    expect(matchMedia).toHaveBeenCalledWith(media);
    expect(result.current).toBe('desktop');
  });

  it('follows the media query change event', () => {
    const {result} = renderHook(() => useWindowSize());
    expect(result.current).toBe('mobile');
    matches = true;
    act(() => listeners.forEach((listener) => listener()));
    expect(result.current).toBe('desktop');
  });

  it('follows a layout width change that sends no change event', () => {
    const {result} = renderHook(() => useWindowSize());
    expect(observe).toHaveBeenCalledWith(document.documentElement);
    matches = true;
    act(() => resize());
    expect(result.current).toBe('desktop');
  });

  it('stops listening and observing on unmount', () => {
    const {unmount} = renderHook(() => useWindowSize());
    expect(listeners.size).toBe(1);
    unmount();
    expect(listeners.size).toBe(0);
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
