import Link from '@docusaurus/Link';
import CodeBlock from '@theme/CodeBlock';
import Layout from '@theme/Layout';

import cord from '../../../src/ui/brand/guide/assets/cord.webp';
import Switchboard from '../components/Switchboard';
import styles from './index.module.css';

const SAY = `transaction(() => {
  saveVisit(leadId, visitedAt);
  emit('visits.added', { leadId, data: { visitedAt } });
});`;
const HEAR = `on: {
  'visits.added': ({ leadId }) => {
    if (isRegular(leadId)) thank(leadId);
  },
},`;

export default function Home() {
  return (
    <Layout description="How to write modules for Décroche, a CRM for selling by phone.">
      <header className={styles.hero}>
        <img src={cord} alt="" width="1536" height="1024" />
        <div>
          <h1>Plug in what you need.</h1>
          <p>
            Décroche is a CRM for selling by phone. Everything around its core is a module you can
            switch off, move, or write yourself.
          </p>
          <Link className={styles.button} to="/docs/quick-start">
            Write your first module
          </Link>
        </div>
      </header>

      <main className={styles.main}>
        <section>
          <h2>Switch one on, see what it adds</h2>
          <p className={styles.lead}>
            A module says what it brings and where it would like to go. Your team moves it, renames
            it or hides it. It always looks like the rest of the app.
          </p>
          <Switchboard />
        </section>

        <section>
          <h2>Modules can talk to each other</h2>
          <p className={styles.lead}>
            One says what happened, another reacts. Neither imports the other, so either one can be
            switched off or removed.
          </p>
          <div className={styles.talk}>
            <CodeBlock language="ts" title="Visits">
              {SAY}
            </CodeBlock>
            <CodeBlock language="ts" title="Loyalty">
              {HEAR}
            </CodeBlock>
          </div>
          <Link to="/docs/communication">Events, services, hooks and slots</Link>
        </section>

        <section>
          <h2>What do you want to add?</h2>
          <ul className={styles.wants}>
            <li>
              <Link to="/docs/data#fields">A field on every client</Link>
              <p>A few lines in the manifest. The AI can fill it from their website.</p>
            </li>
            <li>
              <Link to="/docs/tutorials/another-trade">Another trade, or consumers</Link>
              <p>Restaurants, dentists, people: describe who you sell to.</p>
            </li>
            <li>
              <Link to="/docs/interface">A page, a tab, a block</Link>
              <p>Built with the app’s own components.</p>
            </li>
            <li>
              <Link to="/docs/remote">Something in another language</Link>
              <p>A web service becomes a module when you paste its address.</p>
            </li>
          </ul>
          <p className={styles.lead}>
            Anything else is in the <Link to="/docs/entry-points">list of entry points</Link>.
          </p>
        </section>
      </main>
    </Layout>
  );
}
