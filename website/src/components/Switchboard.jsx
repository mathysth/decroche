/** Une petite application où l'on branche des modules : ce qu'ils ajoutent apparaît, et le sien se pose où l'on veut */
import { useState } from 'react';

import styles from './Switchboard.module.css';

const MODULES = [
  { id: 'find', name: 'Find', text: 'Looks for new clients' },
  { id: 'assistant', name: 'Assistant', text: 'Answers from your data' },
  { id: 'competitors', name: 'Competitors', text: 'Who they work with today' },
  { id: 'contracts', name: 'Contracts', text: 'One for each sale' },
];
const PLACES = [
  { id: 'menu', name: 'In the menu' },
  { id: 'tab', name: 'In a tab' },
  { id: 'block', name: 'In a block' },
];

function Switch({ id, name, text, on, toggle }) {
  return (
    <label className={styles.module}>
      <span>
        <strong>{name}</strong>
        <small>{text}</small>
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={() => toggle(id)} />
    </label>
  );
}

function Field({ label, children }) {
  return (
    <p className={styles.field}>
      <span>{label}</span>
      {children}
    </p>
  );
}

export default function Switchboard() {
  const [on, setOn] = useState({ find: true, competitors: true, weather: true });
  const [place, setPlace] = useState('block');
  const toggle = (id) => setOn((current) => ({ ...current, [id]: !current[id] }));
  const yours = on.weather ? place : null;

  const menu = [
    'Clients',
    on.assistant && 'Assistant',
    on.find && 'Find',
    yours === 'menu' && 'Weather',
    'Sales',
    'Settings',
  ].filter(Boolean);
  const tabs = ['Business', 'Record', yours === 'tab' && 'Weather', 'Sales', 'Notes'].filter(
    Boolean,
  );

  return (
    <div className={styles.board}>
      <div className={styles.list}>
        {MODULES.map((module) => (
          <Switch key={module.id} {...module} on={!!on[module.id]} toggle={toggle} />
        ))}
        <div className={styles.yours}>
          <Switch
            id="weather"
            name="Weather"
            text="This one is yours"
            on={!!on.weather}
            toggle={toggle}
          />
          <fieldset disabled={!on.weather}>
            <legend>Where it goes</legend>
            {PLACES.map(({ id, name }) => (
              <label key={id}>
                <input
                  type="radio"
                  name="place"
                  checked={place === id}
                  onChange={() => setPlace(id)}
                />
                <span>{name}</span>
              </label>
            ))}
          </fieldset>
        </div>
      </div>

      <div
        className={styles.app}
        role="img"
        aria-label={`The app, with ${menu.join(', ')} in its menu and ${tabs.join(', ')} on a client`}
      >
        <ul className={styles.menu}>
          {menu.map((name) => (
            <li key={name} data-current={name === 'Clients' || undefined}>
              {name}
            </li>
          ))}
        </ul>
        <div className={styles.client}>
          <ul className={styles.tabs}>
            {tabs.map((name) => (
              <li key={name} data-current={name === 'Business' || undefined}>
                {name}
              </li>
            ))}
          </ul>
          <p className={styles.name}>
            Villa Mirabel
            {on.find && <small>Found by a search, 86 out of 100</small>}
          </p>
          <div className={styles.blocks}>
            <section>
              <h4>Contact</h4>
              <Field label="City">Lyon</Field>
              <Field label="Phone">04 78 00 00 00</Field>
            </section>
            <section>
              <h4>Follow-up</h4>
              <Field label="Next">Call back Tuesday</Field>
              {on.competitors && <Field label="Already with">Rivalo</Field>}
              {on.contracts && <Field label="Contract">Signed on 5 January</Field>}
            </section>
            {yours === 'block' && (
              <section>
                <h4>Weather</h4>
                <Field label="In Lyon">12 °C, clear sky</Field>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
