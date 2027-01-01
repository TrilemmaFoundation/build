import {useEffect, useState} from 'react';

// Replaces the hook in @docusaurus/theme-common (see docusaurus.config.ts). The original reads
// window.innerWidth on resize, but the layout is decided by CSS media queries. On iOS Safari page
// zoom the two can disagree when the event fires, leaving the docs sidebar and contents blank.
// Asking matchMedia gives the same answer as the CSS, whatever order the updates arrive in.
export function useWindowSize({desktopBreakpoint = 996}: {desktopBreakpoint?: number} = {}) {
  const [windowSize, setWindowSize] = useState<'desktop' | 'mobile' | 'ssr'>('ssr');
  useEffect(() => {
    const query = window.matchMedia(`(min-width: ${desktopBreakpoint + 1}px)`);
    const update = () => setWindowSize(query.matches ? 'desktop' : 'mobile');
    update();
    query.addEventListener('change', update);
    // In case page zoom changes the layout width without a change event.
    const observer = new ResizeObserver(update);
    observer.observe(document.documentElement);
    return () => {
      query.removeEventListener('change', update);
      observer.disconnect();
    };
  }, [desktopBreakpoint]);
  return windowSize;
}
