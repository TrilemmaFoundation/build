import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';
import { PageSection } from '../components/ControlSurface';

export default function Home() {
  return (
    <Layout description="An open source knowledge hub by Trilemma Foundation for our community of builders.">
      <main className="bt-shell tf-dark">
        <div className="bt-page">
          <PageSection
            title="Turn Data Into Value"
            description="An open source knowledge hub by Trilemma Foundation for our community of builders"
            variant="hero"
          >
            <div className="bt-hero-actions" role="group" aria-label="Choose your path">
              <Link
                className="bt-hero-button bt-hero-button--primary"
                to="/docs/request-for-microproducts"
              >
                Humans
              </Link>
              <Link className="bt-hero-button bt-hero-button--agents" to="/agents">
                Agents
              </Link>
            </div>
          </PageSection>
        </div>
      </main>
    </Layout>
  );
}
