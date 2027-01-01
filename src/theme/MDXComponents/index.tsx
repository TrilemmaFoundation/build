import {useEffect, useRef, useState, type ComponentProps, type ReactNode} from 'react';
import MDXComponents from '@theme-original/MDXComponents';

// Wide tables scroll sideways. Safari does not make scrollers focusable, so do it when needed.
function MDXTable(props: ComponentProps<'table'>): ReactNode {
  const ref = useRef<HTMLTableElement>(null);
  const [scrollable, setScrollable] = useState<boolean>();
  useEffect(() => {
    const table = ref.current!;
    const update = () => setScrollable(table.scrollWidth > table.clientWidth + 1);
    const observer = new ResizeObserver(update);
    for (const element of [table, ...table.children]) observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return <table {...props} ref={ref} tabIndex={scrollable ? 0 : undefined} data-scrollable={scrollable} />;
}

export default {...MDXComponents, table: MDXTable};
