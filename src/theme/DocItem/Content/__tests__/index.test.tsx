import {cleanup, render, screen} from '@testing-library/react';
import {useDoc} from '@docusaurus/plugin-content-docs/client';
import {usePluginData} from '@docusaurus/useGlobalData';
import {authorsById} from '@site/src/data/authors';
import DocItemContent from '../index';

const mockUseDoc = useDoc as jest.Mock;
const mockUsePluginData = usePluginData as jest.Mock;

function renderDoc(
  frontMatter: Record<string, unknown>,
  source: string,
  options: {
    contentTitle?: string;
    description?: string;
    includeReadTime?: boolean;
  } = {},
) {
  mockUseDoc.mockReturnValue({
    metadata: {
      title: 'Doc Title',
      description: 'description' in options ? options.description : 'Doc description',
      source,
    },
    frontMatter,
    contentTitle: options.contentTitle,
  });
  mockUsePluginData.mockReturnValue(
    options.includeReadTime === false
      ? undefined
      : {
          readTimes: {
            [source]: 1,
          },
        },
  );

  render(
    <DocItemContent>
      {options.contentTitle && <h1>{options.contentTitle}</h1>}
      <p>Body</p>
    </DocItemContent>,
  );
}

describe('DocItemContent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders foundation pages as institutionally maintained', () => {
    renderDoc(
      {
        content_kind: 'foundation',
      },
      '@site/docs/human/request-for-microproducts.md',
    );

    expect(screen.getByText(/Maintained by/i)).toBeInTheDocument();
    expect(
      screen.getByRole('link', {name: 'Trilemma Foundation'}),
    ).toHaveAttribute('href', '/authors/trilemma-foundation');
    expect(screen.getByText('1 min read')).toBeInTheDocument();
    expect(screen.queryByText(/^By/i)).not.toBeInTheDocument();
  });

  it('renders the frontmatter description as a subtitle', () => {
    renderDoc(
      {content_kind: 'module', useDescriptionAsSubtitle: true},
      '@site/docs/human/playbook/frame/frame.md',
      {description: 'Orient the reader before the document begins.'},
    );

    expect(
      screen.getByText('Orient the reader before the document begins.'),
    ).toHaveClass('docSubtitle');
  });

  it('does not render the subtitle unless the frontmatter flag is true', () => {
    renderDoc(
      {content_kind: 'module'},
      '@site/docs/human/playbook/frame/frame.md',
    );

    expect(screen.queryByText('Doc description')).not.toBeInTheDocument();
  });

  it.each([undefined, '', ' \t '])('omits an unavailable or blank subtitle (%p)', (description) => {
    renderDoc(
      {content_kind: 'module', useDescriptionAsSubtitle: true},
      '@site/docs/human/blank-description.md',
      {description},
    );
    expect(document.querySelector('.docSubtitle')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', {name: 'Doc Title'})).toBeInTheDocument();
  });

  it('trims the description before rendering a subtitle', () => {
    renderDoc(
      {content_kind: 'module', useDescriptionAsSubtitle: true},
      '@site/docs/human/trimmed-description.md',
      {description: '  Reader orientation.  '},
    );
    expect(screen.getByText('Reader orientation.').textContent).toBe('Reader orientation.');
  });

  it.each([false, 'true', null])('does not enable subtitles for a flag of %p', (flag) => {
    renderDoc(
      {content_kind: 'module', useDescriptionAsSubtitle: flag},
      '@site/docs/human/disabled-subtitle.md',
    );
    expect(screen.queryByText('Doc description')).not.toBeInTheDocument();
  });

  it('omits the subtitle when the document title is hidden', () => {
    renderDoc(
      {content_kind: 'module', hide_title: true, useDescriptionAsSubtitle: true},
      '@site/docs/human/hidden-subtitle.md',
    );
    expect(screen.queryByRole('heading', {level: 1})).not.toBeInTheDocument();
    expect(screen.queryByText('Doc description')).not.toBeInTheDocument();
  });

  it('keeps an explicit Markdown heading without adding a synthetic title or subtitle', () => {
    renderDoc(
      {content_kind: 'module', useDescriptionAsSubtitle: true},
      '@site/docs/human/explicit-subtitle.md',
      {contentTitle: 'Explicit Markdown title'},
    );
    expect(screen.getAllByRole('heading', {level: 1})).toHaveLength(1);
    expect(screen.getByRole('heading', {name: 'Explicit Markdown title'})).toBeInTheDocument();
    expect(screen.queryByText('Doc description')).not.toBeInTheDocument();
  });

  it('does not render subtitles on generated mirror pages', () => {
    renderDoc(
      {content_kind: 'mirror', useDescriptionAsSubtitle: true},
      '@site/docs/agents/human/playbook/frame/frame.md',
    );

    expect(screen.queryByText('Doc description')).not.toBeInTheDocument();
  });

  it('renders reference pages as institutionally maintained', () => {
    renderDoc(
      {
        content_kind: 'reference',
        authors: ['trilemma-foundation'],
      },
      '@site/docs/human/authors.mdx',
    );

    expect(screen.getByText(/Maintained by/i)).toBeInTheDocument();
    expect(
      screen.getByRole('link', {name: 'Trilemma Foundation'}),
    ).toBeInTheDocument();
  });

  it('renders foundation pages with personal authors using By', () => {
    renderDoc(
      {
        content_kind: 'foundation',
        authors: ['mohammad-ashkani'],
      },
      '@site/docs/human/playbook/frame/frame.md',
    );

    expect(screen.getByText(/^By/i)).toBeInTheDocument();
    expect(screen.getByRole('link', {name: 'Mohammad Ashkani'})).toHaveAttribute(
      'href',
      '/authors/mohammad-ashkani',
    );
    expect(screen.queryByText(/Maintained by/i)).not.toBeInTheDocument();
  });

  it('renders module pages with normal author bylines', () => {
    renderDoc(
      {
        authors: ['mohammad-ashkani'],
      },
      '@site/docs/human/playbook/frame/frame.md',
    );

    expect(screen.getByText(/^By/i)).toBeInTheDocument();
    expect(screen.getByRole('link', {name: 'Mohammad Ashkani'})).toHaveAttribute(
      'href',
      '/authors/mohammad-ashkani',
    );
    expect(screen.queryByText(/Maintained by/i)).not.toBeInTheDocument();
  });

  it('renders unknown authors as read-time-only metadata', () => {
    renderDoc(
      {authors: [123, 'unknown-author']},
      '@site/docs/human/playbook/unknown.md',
    );

    expect(screen.getByText('1 min read')).toBeInTheDocument();
    expect(screen.queryByText(/^By/i)).not.toBeInTheDocument();
  });

  it('keeps bylines on-site even when the author has an external profile URL', () => {
    renderDoc(
      {authors: ['matt-faltyn']},
      '@site/docs/human/playbook/on-site.md',
      {includeReadTime: false},
    );

    const byline = screen.getByRole('link', {name: 'Matt Faltyn'});
    expect(byline).toHaveAttribute('href', '/authors/matt-faltyn');
    expect(byline).not.toHaveAttribute('href', 'https://www.mattfaltyn.com');
    expect(byline).not.toHaveAttribute('target');
  });

  it('links authors without profile URLs to their native profile', () => {
    authorsById.set('plain-author', {id: 'plain-author', name: 'Plain Author'});
    try {
      renderDoc(
        {authors: ['plain-author']},
        '@site/docs/human/playbook/plain-author.md',
        {includeReadTime: false},
      );
      expect(screen.getByRole('link', {name: 'Plain Author'})).toHaveAttribute(
        'href',
        '/authors/plain-author',
      );
    } finally {
      authorsById.delete('plain-author');
    }
  });

  it('separates multiple authors', () => {
    renderDoc(
      {authors: ['mohammad-ashkani', 'trilemma-foundation']},
      '@site/docs/human/playbook/coauthored.md',
    );
    expect(
      screen.getByRole('link', {name: 'Mohammad Ashkani'}).parentElement,
    ).toHaveTextContent('By Mohammad Ashkani, Trilemma Foundation');
  });

  it('renders a duplicated frontmatter author only once', () => {
    renderDoc(
      {authors: ['mohammad-ashkani', 'mohammad-ashkani']},
      '@site/docs/human/playbook/duplicate-author.md',
      {includeReadTime: false},
    );
    expect(screen.getAllByRole('link', {name: 'Mohammad Ashkani'})).toHaveLength(1);
    expect(
      screen.getByRole('link', {name: 'Mohammad Ashkani'}).parentElement,
    ).toHaveTextContent('By Mohammad Ashkani');
  });

  it('drops unknown coauthors from native byline links', () => {
    renderDoc(
      {authors: ['unknown-author', 'rowan-lindsay']},
      '@site/docs/human/playbook/mixed.md',
      {includeReadTime: false},
    );

    expect(screen.getByRole('link', {name: 'Rowan Lindsay'})).toHaveAttribute(
      'href',
      '/authors/rowan-lindsay',
    );
    expect(screen.queryByText('unknown-author')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', {name: 'Rowan Lindsay'}).parentElement,
    ).toHaveTextContent('By Rowan Lindsay');
  });

  it('keeps the byline when the markdown title is explicit or hidden', () => {
    renderDoc(
      {authors: ['mohammad-ashkani']},
      '@site/docs/human/explicit.md',
      {contentTitle: 'Explicit title'},
    );
    expect(screen.queryByRole('heading', {name: 'Doc Title'})).not.toBeInTheDocument();
    expect(screen.getByText(/^By/i)).toBeInTheDocument();
    expect(screen.getByText('1 min read')).toBeInTheDocument();

    cleanup();

    renderDoc(
      {authors: ['mohammad-ashkani'], hide_title: true},
      '@site/docs/human/hidden.md',
    );
    expect(screen.queryByRole('heading', {name: 'Doc Title'})).not.toBeInTheDocument();
    expect(screen.getByText(/^By/i)).toBeInTheDocument();
    expect(screen.getByText('1 min read')).toBeInTheDocument();
  });

  it('omits an empty byline and still synthesizes the title when needed', () => {
    renderDoc({}, '@site/docs/human/no-metadata.md', {includeReadTime: false});
    expect(screen.getByRole('heading', {name: 'Doc Title'})).toBeInTheDocument();
    expect(screen.queryByText(/min read/)).not.toBeInTheDocument();
  });
});
