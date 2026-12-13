import { render, screen } from '@testing-library/react';
import Home from '../index';

describe('Home page', () => {
  it('renders audience gate and primary paths', () => {
    render(<Home />);

    expect(screen.getByTestId('layout')).toBeInTheDocument();
    expect(screen.getByTestId('layout')).not.toHaveAttribute('data-title');
    expect(screen.getByRole('heading', { name: 'Turn Data Into Value' })).toBeInTheDocument();
    // The hero is dark ink: the tf-dark scope gives paper text and gold Labels.
    expect(screen.getByRole('main')).toHaveClass('tf-dark');
    expect(
      screen.getByText(
        'An open source knowledge hub by Trilemma Foundation for our community of builders',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Humans' })).toHaveAttribute(
      'href',
      '/docs/request-for-microproducts',
    );
    expect(screen.getByRole('link', { name: 'Agents' })).toHaveAttribute(
      'href',
      '/agents',
    );
  });
});
