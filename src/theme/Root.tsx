import type {ReactNode} from 'react';
import Head from '@docusaurus/Head';

// Preload the weights used on first paint so text does not move when Roboto arrives.
// These resolve to the same hashed files as the @font-face rules.
const fonts: string[] = [
  require('@fontsource/roboto/files/roboto-latin-400-normal.woff2').default,
  require('@fontsource/roboto/files/roboto-latin-500-normal.woff2').default,
  require('@fontsource/roboto/files/roboto-latin-600-normal.woff2').default,
  require('@fontsource/roboto/files/roboto-latin-700-normal.woff2').default,
];

export default function Root({children}: {children: ReactNode}): ReactNode {
  return <>
    <Head>
      {fonts.map((href) => <link key={href} rel="preload" as="font" type="font/woff2" href={href} crossOrigin="anonymous" />)}
    </Head>
    {children}
  </>;
}
