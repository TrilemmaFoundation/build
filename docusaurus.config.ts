import type {Config, PluginConfig} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import type {PluginOptions as LocalSearchOptions} from '@easyops-cn/docusaurus-search-local';
import { SITE_URL } from './siteUrl';
import {humanPlaybookTree} from './src/data/humanPlaybook';
import authorPagesPlugin from './src/plugins/authorPages';
import docReadTimesPlugin from './src/plugins/docReadTimes';
import {searchIgnoreFiles} from './src/utils/agentMirrorSearchIgnore';

const codeTheme = {
  plain: { color: 'var(--tf-text)', backgroundColor: 'var(--tf-surface)' },
  styles: [
    { types: ['comment', 'prolog', 'doctype', 'cdata'], style: { color: 'var(--tf-text-muted)' } },
    { types: ['keyword', 'boolean', 'number', 'property', 'tag'], style: { color: 'var(--tf-indigo)' } },
    { types: ['string', 'function', 'class-name', 'builtin'], style: { color: 'var(--tf-text)' } },
  ],
};

const REPO_URL = 'https://github.com/TrilemmaFoundation/build';

const DOC_ISLAND_EDIT_URL = `${REPO_URL}/edit/main/`;

const docsIslandPlugins = [
  {
    id: 'showcase',
    path: 'docs/showcase',
    routeBasePath: 'showcase',
    sidebarPath: false as const,
  },
  {
    id: 'contribute',
    path: 'docs/contribute',
    routeBasePath: 'contribute',
    sidebarPath: false as const,
  },
  {
    id: 'agents',
    path: 'docs/agents',
    routeBasePath: 'agents',
    sidebarPath: './sidebars.agents.ts' as const,
  },
  {
    id: 'templates',
    path: 'docs/templates',
    routeBasePath: 'templates',
    sidebarPath: false as const,
  },
  {
    id: 'archetypes',
    path: 'docs/archetypes',
    routeBasePath: 'archetypes',
    sidebarPath: './sidebars.archetypes.ts' as const,
  },
  {
    id: 'standards',
    path: 'docs/standards',
    routeBasePath: 'standards',
    sidebarPath: './sidebars.standards.ts' as const,
  },
] as const;

const plugins: PluginConfig[] = [
  ...docsIslandPlugins.map(
    (spec): PluginConfig => [
      '@docusaurus/plugin-content-docs',
      {
        id: spec.id,
        path: spec.path,
        routeBasePath: spec.routeBasePath,
        sidebarPath: spec.sidebarPath,
        editUrl: DOC_ISLAND_EDIT_URL,
      },
    ],
  ),
  [
    docReadTimesPlugin,
    {
      docRoots: ['docs/human', ...docsIslandPlugins.map((spec) => spec.path)],
    },
  ],
  authorPagesPlugin,
];

const config: Config = {
  title: 'Build Trilemma',
  tagline:
    'The AI-agent control panel for building microproducts—patterns, templates, standards, and a machine-readable registry.',
  favicon: 'img/favicon.ico',

  headTags: [
    {
      tagName: 'link',
      attributes: {
        rel: 'apple-touch-icon',
        href: '/img/apple-touch-icon.png',
      },
    },
    {
      tagName: 'link',
      attributes: {
        rel: 'icon',
        type: 'image/png',
        sizes: '32x32',
        href: '/img/favicon-32x32.png',
      },
    },
    {
      tagName: 'link',
      attributes: {
        rel: 'icon',
        type: 'image/png',
        sizes: '16x16',
        href: '/img/favicon-16x16.png',
      },
    },
    {
      tagName: 'link',
      attributes: {
        rel: 'manifest',
        href: '/site.webmanifest',
      },
    },
    // The theme-colour meta carries the paper literal by design (brand v1.3 paper).
    { tagName: 'meta', attributes: { name: 'theme-color', content: '#F6F5F0' } },
    // Headings use Poppins 700 and body text Inter 400 on every route; preloading avoids a late swap.
    {
      tagName: 'link',
      attributes: {
        rel: 'preload',
        as: 'font',
        type: 'font/woff2',
        href: '/foundation/fonts/poppins-latin-700-normal.woff2',
        crossOrigin: 'anonymous',
      },
    },
    {
      tagName: 'link',
      attributes: {
        rel: 'preload',
        as: 'font',
        type: 'font/woff2',
        href: '/foundation/fonts/inter-latin-400-normal.woff2',
        crossOrigin: 'anonymous',
      },
    },
  ],

  url: SITE_URL,
  baseUrl: '/',

  organizationName: 'TrilemmaFoundation',
  projectName: 'build',

  onBrokenLinks: 'throw',
  future: {
    v4: {
      removeLegacyPostBuildHeadAttribute: true,
    },
    faster: true,
  },
  markdown: {
    hooks: {
      onBrokenMarkdownLinks: 'throw',
    },
  },
  themes: [
    [
      '@easyops-cn/docusaurus-search-local',
      {
        hashed: true,
        indexDocs: true,
        indexBlog: false,
        indexPages: false,
        language: 'en',
        docsRouteBasePath: [
          'docs',
          ...docsIslandPlugins.map((spec) => spec.routeBasePath),
        ],
        ignoreFiles: searchIgnoreFiles(humanPlaybookTree),
        searchBarShortcut: true,
        searchBarShortcutKeymap: 'mod+k',
        searchBarPosition: 'right',
        highlightSearchTermsOnTargetPage: false,
        explicitSearchResultPath: true,
      } satisfies LocalSearchOptions,
    ],
  ],

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      'classic',
      {
        debug: false,
        docs: {
          path: 'docs/human',
          sidebarPath: './sidebars.ts',
          editUrl: `${REPO_URL}/edit/main/`,
        },
        blog: false,
        pages: {},
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],
  plugins,
  clientModules: ['./src/client/vercelAnalytics.ts'],
  stylesheets: [],
  themeConfig: {
    prism: { theme: codeTheme, darkTheme: codeTheme },
    colorMode: {
      defaultMode: 'light',
      disableSwitch: true,
      respectPrefersColorScheme: false,
    },
    metadata: [
      { property: 'og:title', content: 'Build Trilemma' },
      {
        property: 'og:description',
        content:
          'Canonical place to discover microproduct patterns, templates, build instructions, and a machine-readable product registry—for humans and AI agents.',
      },
      // Do not set og:url here — Docusaurus emits the per-page canonical URL.
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
  } satisfies Preset.ThemeConfig,
};

export default config;
