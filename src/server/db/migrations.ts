/**
 * Migrations de la base SQLite, jouées dans l'ordre au démarrage (et après une restauration). Une migration publiée ne
 * change plus : on en ajoute une nouvelle.
 */
import type { DatabaseSync } from 'node:sqlite';

import { config } from '../config.js';
import { SEED_THEMES } from './refusal-themes.js';

export interface Migration {
  version: number;
  name: string;
  sql: string;
  /** Étape en code, jouée après le SQL dans la même transaction (conversion qui dépend du .env, par exemple) */
  after?: (database: DatabaseSync) => void;
}

/** Taux dollar → euro en vigueur : réglage enregistré, sinon .env (USD_TO_EUR) ou 0,92 */
function storedUsdToEur(database: DatabaseSync): number {
  const row = database.prepare("SELECT value FROM settings WHERE key = 'usdToEur'").get() as
    { value: string } | undefined;
  const rate = Number(row?.value);
  return Number.isFinite(rate) && rate >= 0.1 && rate <= 10 ? rate : config.usdToEur;
}

/**
 * Le dollar devient la monnaie de référence. Coût de chaque recherche en dollars (somme exacte des appels
 * enregistrés, sinon conversion de l'ancien montant en euros) et budgets enregistrés convertis en dollars.
 */
function moneyInUsd(database: DatabaseSync): void {
  const rate = storedUsdToEur(database);
  database
    .prepare(
      `UPDATE discovery_searches SET cost_usd = COALESCE(
        (SELECT SUM(cost_usd) FROM claude_usage WHERE claude_usage.search_id = discovery_searches.id),
        cost_eur / ?)`,
    )
    .run(rate);
  const renames: [string, string][] = [
    ['monthlyBudgetEur', 'monthlyBudgetUsd'],
    ['discoveryMaxEurPerSearch', 'discoveryMaxUsdPerSearch'],
  ];
  for (const [legacy, key] of renames) {
    const row = database.prepare('SELECT value FROM settings WHERE key = ?').get(legacy) as
      { value: string } | undefined;
    const eur = Number(row?.value);
    if (row && Number.isFinite(eur)) {
      database
        .prepare(
          'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO NOTHING',
        )
        .run(key, String(Math.round((eur / rate) * 100) / 100), new Date().toISOString());
    }
    database.prepare('DELETE FROM settings WHERE key = ?').run(legacy);
  }
}

/** Marque d'une base de l'outil de prospection (table meta), vérifiée avant une restauration */
/** Thèmes de départ des raisons de refus, dans l'ordre d'affichage */
function seedRefusalThemes(database: DatabaseSync): void {
  const now = new Date().toISOString();
  const insert = database.prepare(
    `INSERT INTO refusal_themes (slug, label, description, status, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, 'active', ?, ?, ?)`,
  );
  SEED_THEMES.forEach((theme, index) =>
    insert.run(theme.slug, theme.label, theme.description, (index + 1) * 10, now, now),
  );
}

export const APP_MARKER = 'decroche';
/** Bases créées avant que l'application ait son propre dépôt : elles se restaurent toujours */
export const LEGACY_APP_MARKER = 'cabine-prospector';

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'initial',
    sql: `
      CREATE TABLE meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      INSERT INTO meta (key, value) VALUES ('app', '${APP_MARKER}');

      CREATE TABLE leads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        website TEXT,
        site_key TEXT,
        email TEXT,
        phone TEXT,
        phone_key TEXT,
        city TEXT,
        notes TEXT,
        source TEXT,
        status TEXT NOT NULL DEFAULT 'a_appeler',
        next_action_at TEXT,
        job_state TEXT NOT NULL DEFAULT 'idle',
        job_step TEXT,
        job_error TEXT,
        record_json TEXT,
        collection_json TEXT,
        siret_check_json TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX leads_site_key ON leads (site_key);
      CREATE INDEX leads_email ON leads (email);
      CREATE INDEX leads_phone_key ON leads (phone_key);
      CREATE INDEX leads_status ON leads (status);

      CREATE TABLE pages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        url TEXT NOT NULL,
        title TEXT,
        text TEXT NOT NULL,
        fetched_at TEXT NOT NULL
      );
      CREATE INDEX pages_lead ON pages (lead_id);

      CREATE TABLE call_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        at TEXT NOT NULL,
        outcome TEXT NOT NULL,
        note TEXT
      );
      CREATE INDEX call_logs_lead ON call_logs (lead_id);

      CREATE TABLE texts (
        lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        subject TEXT,
        body TEXT NOT NULL,
        language TEXT NOT NULL,
        generated_at TEXT NOT NULL,
        edited INTEGER NOT NULL DEFAULT 0,
        sent_at TEXT,
        PRIMARY KEY (lead_id, kind)
      );

      CREATE TABLE do_not_contact (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL,
        value TEXT NOT NULL,
        reason TEXT,
        created_at TEXT NOT NULL,
        UNIQUE (kind, value)
      );

      CREATE TABLE claude_usage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER REFERENCES leads (id) ON DELETE SET NULL,
        purpose TEXT NOT NULL,
        model TEXT NOT NULL,
        input_tokens INTEGER NOT NULL,
        output_tokens INTEGER NOT NULL,
        cache_write_tokens INTEGER NOT NULL,
        cache_read_tokens INTEGER NOT NULL,
        cost_usd REAL NOT NULL,
        cost_eur REAL NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX claude_usage_created ON claude_usage (created_at);
      CREATE INDEX claude_usage_lead ON claude_usage (lead_id);
    `,
  },
  {
    version: 2,
    name: 'discovery',
    sql: `
      CREATE TABLE discovery_searches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        prompt TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        geography TEXT,
        criteria_json TEXT NOT NULL,
        enrichments_json TEXT NOT NULL,
        queries_json TEXT NOT NULL,
        target_count INTEGER NOT NULL,
        model TEXT NOT NULL,
        verify_model TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        progress TEXT,
        error TEXT,
        stop_requested INTEGER NOT NULL DEFAULT 0,
        rounds INTEGER NOT NULL DEFAULT 0,
        cost_eur REAL NOT NULL DEFAULT 0,
        web_searches INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE discovery_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        search_id INTEGER NOT NULL REFERENCES discovery_searches (id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        website TEXT,
        domain TEXT,
        city TEXT,
        country TEXT,
        phone TEXT,
        email TEXT,
        instagram TEXT,
        google_maps_url TEXT,
        entity_type TEXT,
        discovery_note TEXT,
        criteria_json TEXT,
        enrichments_json TEXT,
        contact_sources_json TEXT,
        fit_score INTEGER,
        fit_reason TEXT,
        sources_json TEXT NOT NULL DEFAULT '[]',
        verify_state TEXT NOT NULL DEFAULT 'queued',
        verify_error TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        status_reason TEXT,
        lead_id INTEGER REFERENCES leads (id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX discovery_items_search ON discovery_items (search_id);
      CREATE INDEX discovery_items_domain ON discovery_items (domain);

      ALTER TABLE claude_usage ADD COLUMN search_id INTEGER REFERENCES discovery_searches (id) ON DELETE SET NULL;
      ALTER TABLE claude_usage ADD COLUMN web_search_requests INTEGER NOT NULL DEFAULT 0;
      CREATE INDEX claude_usage_search ON claude_usage (search_id);
    `,
  },
  {
    version: 3,
    name: 'settings',
    sql: `
      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 4,
    name: 'discovery-qualification',
    sql: `
      ALTER TABLE discovery_items ADD COLUMN mandatory_json TEXT;
      ALTER TABLE discovery_items ADD COLUMN checks_json TEXT;
      ALTER TABLE discovery_items ADD COLUMN found_via_json TEXT;
      ALTER TABLE discovery_items ADD COLUMN pages_read_json TEXT;
      ALTER TABLE discovery_items ADD COLUMN siret TEXT;
      ALTER TABLE discovery_searches ADD COLUMN queries_run_json TEXT NOT NULL DEFAULT '[]';
    `,
  },
  {
    version: 5,
    name: 'money-in-usd-and-search-cap',
    sql: `
      ALTER TABLE discovery_searches ADD COLUMN cost_usd REAL NOT NULL DEFAULT 0;
      ALTER TABLE discovery_searches ADD COLUMN max_usd REAL;
    `,
    after: moneyInUsd,
  },
  {
    version: 6,
    name: 'free-data-sources',
    sql: `
      -- Notre propre base d'établissements : chaque fiche reçue d'une source ouverte, normalisée
      CREATE TABLE source_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source TEXT NOT NULL,
        external_id TEXT NOT NULL,
        name TEXT,
        latitude REAL,
        longitude REAL,
        country TEXT,
        data_json TEXT NOT NULL,
        raw_json TEXT,
        license TEXT,
        fetched_at TEXT NOT NULL,
        UNIQUE (source, external_id)
      );
      CREATE INDEX source_records_geo ON source_records (latitude, longitude);

      -- Réponses des sources réutilisées pendant cacheDays (clé : source + paramètres)
      CREATE TABLE source_queries (
        key TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        params_json TEXT NOT NULL,
        record_keys_json TEXT NOT NULL,
        detail TEXT,
        fetched_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );

      CREATE TABLE geocode_cache (
        query TEXT PRIMARY KEY,
        result_json TEXT,
        fetched_at TEXT NOT NULL
      );

      -- Compteur mensuel des requêtes aux API à quota gratuit (Google Places), incrémenté avant chaque requête
      CREATE TABLE api_quota (
        source TEXT NOT NULL,
        month TEXT NOT NULL,
        used INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (source, month)
      );

      -- Réserve de candidats gratuits d'une recherche (fusionnés), versés dans discovery_items au fil des tours
      CREATE TABLE discovery_pool (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        search_id INTEGER NOT NULL REFERENCES discovery_searches (id) ON DELETE CASCADE,
        data_json TEXT NOT NULL,
        keys_json TEXT NOT NULL,
        score REAL NOT NULL DEFAULT 0,
        state TEXT NOT NULL,
        reason TEXT,
        item_id INTEGER REFERENCES discovery_items (id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX discovery_pool_search ON discovery_pool (search_id, state);

      ALTER TABLE discovery_searches ADD COLUMN sources_json TEXT;
      ALTER TABLE discovery_searches ADD COLUMN source_stats_json TEXT;
      ALTER TABLE discovery_items ADD COLUMN origins_json TEXT;
      ALTER TABLE discovery_items ADD COLUMN field_sources_json TEXT;
      ALTER TABLE discovery_items ADD COLUMN address TEXT;
      ALTER TABLE discovery_items ADD COLUMN latitude REAL;
      ALTER TABLE discovery_items ADD COLUMN longitude REAL;
    `,
  },
  {
    // Appels à OpenAI en plus de Claude ; les lignes existantes sont des appels à Claude
    version: 7,
    name: 'ai-providers',
    sql: `
      ALTER TABLE claude_usage ADD COLUMN provider TEXT NOT NULL DEFAULT 'claude';
      ALTER TABLE discovery_searches ADD COLUMN provider TEXT NOT NULL DEFAULT 'claude';
      ALTER TABLE discovery_searches ADD COLUMN verify_provider TEXT NOT NULL DEFAULT 'claude';
    `,
  },
  {
    // Une recherche rejouée avec l'autre fournisseur garde le lien vers la recherche d'origine
    version: 8,
    name: 'search-replay',
    sql: `
      ALTER TABLE discovery_searches ADD COLUMN replay_of INTEGER REFERENCES discovery_searches (id) ON DELETE SET NULL;
      CREATE INDEX discovery_searches_replay_of ON discovery_searches (replay_of);
    `,
  },
  {
    // Raison donnée en écartant un candidat, historique des écarts et consignes apprises injectées dans les
    // prompts ; chaque recherche fige les consignes en vigueur (texte + empreinte) pour garder un cache stable
    version: 9,
    name: 'reject-feedback-and-learned-rules',
    sql: `
      ALTER TABLE discovery_items ADD COLUMN reject_code TEXT;
      ALTER TABLE discovery_items ADD COLUMN reject_note TEXT;

      CREATE TABLE reject_feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        item_id INTEGER REFERENCES discovery_items (id) ON DELETE SET NULL,
        search_id INTEGER REFERENCES discovery_searches (id) ON DELETE SET NULL,
        search_prompt TEXT NOT NULL,
        reason TEXT,
        note TEXT,
        candidate_json TEXT NOT NULL,
        withdrawn_at TEXT,
        processed_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX reject_feedback_created ON reject_feedback (created_at);
      CREATE INDEX reject_feedback_item ON reject_feedback (item_id);
      CREATE INDEX reject_feedback_search ON reject_feedback (search_id);

      CREATE TABLE learned_rules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        text TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        origin TEXT NOT NULL DEFAULT 'ai',
        feedback_ids_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      ALTER TABLE discovery_searches ADD COLUMN rules_json TEXT;
      ALTER TABLE discovery_searches ADD COLUMN rules_hash TEXT;
    `,
  },
  {
    // Journal des événements d'un prospect autres que les appels. Le numéro 9
    // n'existe pas ; les migrations sont jouées par numéro, un trou ne gêne pas.
    version: 10,
    name: 'lead-events',
    sql: `
      CREATE TABLE lead_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        at TEXT NOT NULL,
        kind TEXT NOT NULL,
        detail TEXT
      );
      CREATE INDEX lead_events_lead ON lead_events (lead_id, at);
    `,
  },
  {
    // Trois propositions par e-mail, proposition choisie, fin de la séquence de relances
    version: 11,
    name: 'email-variants-and-follow-up',
    sql: `
      CREATE TABLE text_variants (
        lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        variant TEXT NOT NULL,
        subject TEXT NOT NULL,
        body TEXT NOT NULL,
        language TEXT NOT NULL,
        generated_at TEXT NOT NULL,
        PRIMARY KEY (lead_id, kind, variant)
      );
      ALTER TABLE texts ADD COLUMN variant TEXT;
      ALTER TABLE leads ADD COLUMN follow_up_stopped_at TEXT;
      ALTER TABLE leads ADD COLUMN follow_up_outcome TEXT;
    `,
  },
  {
    // Envoi automatique depuis des boîtes Google Workspace préchauffées (Inboxkit) et lecture des réponses.
    // Parcours du prospect (appeler ou écrire d'abord), boîtes d'envoi (mot de passe d'application chiffré en
    // AES-256-GCM), séquences validées dans « À envoyer », un e-mail par étape, messages reçus (une ligne par UID lu).
    version: 13,
    name: 'automatic-email-sending',
    sql: `
      ALTER TABLE leads ADD COLUMN journey TEXT NOT NULL DEFAULT 'call_first';
      ALTER TABLE leads ADD COLUMN reply_at TEXT;
      ALTER TABLE leads ADD COLUMN reply_excerpt TEXT;
      ALTER TABLE discovery_searches ADD COLUMN journey TEXT NOT NULL DEFAULT 'call_first';

      CREATE TABLE mailboxes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        address TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        password_enc TEXT NOT NULL,
        password_updated_at TEXT NOT NULL,
        daily_cap INTEGER NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        started_at TEXT NOT NULL,
        imap_uid_validity TEXT,
        imap_last_uid INTEGER NOT NULL DEFAULT 0,
        last_check_at TEXT,
        last_check_ok INTEGER,
        last_check_message TEXT,
        last_poll_at TEXT,
        last_poll_ok INTEGER,
        last_poll_message TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE email_sequences (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        mailbox_id INTEGER REFERENCES mailboxes (id) ON DELETE SET NULL,
        status TEXT NOT NULL,
        dry_run INTEGER NOT NULL DEFAULT 1,
        approved_at TEXT,
        started_at TEXT,
        finish_after TEXT,
        finished_at TEXT,
        stopped_at TEXT,
        stop_reason TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX email_sequences_lead ON email_sequences (lead_id, id);
      CREATE INDEX email_sequences_status ON email_sequences (status);

      CREATE TABLE outgoing_emails (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sequence_id INTEGER NOT NULL REFERENCES email_sequences (id) ON DELETE CASCADE,
        lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        step TEXT NOT NULL,
        mailbox_id INTEGER REFERENCES mailboxes (id) ON DELETE SET NULL,
        status TEXT NOT NULL,
        to_address TEXT NOT NULL,
        subject TEXT,
        body TEXT,
        scheduled_for TEXT,
        sent_at TEXT,
        dry_run INTEGER NOT NULL DEFAULT 1,
        message_id TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (sequence_id, step)
      );
      CREATE INDEX outgoing_emails_status ON outgoing_emails (status, scheduled_for);
      CREATE INDEX outgoing_emails_mailbox ON outgoing_emails (mailbox_id, sent_at);
      CREATE INDEX outgoing_emails_lead ON outgoing_emails (lead_id);
      CREATE INDEX outgoing_emails_message_id ON outgoing_emails (message_id);
      CREATE INDEX outgoing_emails_to ON outgoing_emails (to_address);

      CREATE TABLE inbound_emails (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        mailbox_id INTEGER NOT NULL REFERENCES mailboxes (id) ON DELETE CASCADE,
        uid INTEGER NOT NULL,
        uid_validity TEXT NOT NULL,
        message_id TEXT,
        kind TEXT NOT NULL,
        from_address TEXT,
        subject TEXT,
        excerpt TEXT,
        lead_id INTEGER REFERENCES leads (id) ON DELETE SET NULL,
        sequence_id INTEGER REFERENCES email_sequences (id) ON DELETE SET NULL,
        received_at TEXT,
        created_at TEXT NOT NULL,
        UNIQUE (mailbox_id, uid_validity, uid)
      );
    `,
  },
  {
    // Comptes utilisateurs (admin, commercial) et sessions à la place du mot de passe partagé. Les prospects
    // sont attribués à un compte ; appels, événements, validations d'envoi, textes modifiés et recherches retiennent
    // leur auteur. Les lignes existantes sont attribuées au premier admin quand il est créé (services/accounts).
    version: 14,
    name: 'user-accounts',
    sql: `
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'sales')),
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_login_at TEXT
      );

      -- Seule l'empreinte SHA-256 du jeton est gardée : une copie de la base ne permet pas d'ouvrir une session
      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        ip TEXT,
        user_agent TEXT
      );
      CREATE INDEX sessions_user ON sessions (user_id);
      CREATE INDEX sessions_expires ON sessions (expires_at);

      ALTER TABLE leads ADD COLUMN assigned_user_id INTEGER REFERENCES users (id) ON DELETE SET NULL;
      CREATE INDEX leads_assigned_user ON leads (assigned_user_id);
      ALTER TABLE call_logs ADD COLUMN user_id INTEGER REFERENCES users (id) ON DELETE SET NULL;
      ALTER TABLE lead_events ADD COLUMN user_id INTEGER REFERENCES users (id) ON DELETE SET NULL;
      ALTER TABLE email_sequences ADD COLUMN approved_by_user_id INTEGER REFERENCES users (id) ON DELETE SET NULL;
      ALTER TABLE texts ADD COLUMN edited_by_user_id INTEGER REFERENCES users (id) ON DELETE SET NULL;
      ALTER TABLE discovery_searches ADD COLUMN user_id INTEGER REFERENCES users (id) ON DELETE SET NULL;
      CREATE INDEX discovery_searches_user ON discovery_searches (user_id);
    `,
  },
  {
    // Raisons de refus (note d'origine gardée telle quelle, phrase de l'IA, thèmes, citation exacte), thèmes
    // gérés (dont ceux proposés par l'IA, en attente), synthèses gardées avec leur date et messages de recontact
    version: 15,
    name: 'refusal-reasons',
    sql: `
      CREATE TABLE refusal_themes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        label TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active',
        solution_available INTEGER NOT NULL DEFAULT 0,
        solution_text TEXT,
        solution_at TEXT,
        sort_order INTEGER NOT NULL DEFAULT 100,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE refusal_reasons (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        source TEXT NOT NULL,
        call_id INTEGER UNIQUE REFERENCES call_logs (id) ON DELETE SET NULL,
        event_id INTEGER UNIQUE REFERENCES lead_events (id) ON DELETE SET NULL,
        original_note TEXT NOT NULL,
        summary TEXT,
        quote TEXT,
        ai_state TEXT NOT NULL DEFAULT 'pending',
        ai_error TEXT,
        ai_cost_usd REAL NOT NULL DEFAULT 0,
        edited_by_hand INTEGER NOT NULL DEFAULT 0,
        refused_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX refusal_reasons_lead ON refusal_reasons (lead_id);
      CREATE INDEX refusal_reasons_refused_at ON refusal_reasons (refused_at);

      CREATE TABLE refusal_reason_themes (
        reason_id INTEGER NOT NULL REFERENCES refusal_reasons (id) ON DELETE CASCADE,
        theme_id INTEGER NOT NULL REFERENCES refusal_themes (id) ON DELETE CASCADE,
        PRIMARY KEY (reason_id, theme_id)
      );
      CREATE INDEX refusal_reason_themes_theme ON refusal_reason_themes (theme_id);

      CREATE TABLE refusal_syntheses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        filter_key TEXT NOT NULL,
        filters_json TEXT NOT NULL,
        reason_count INTEGER NOT NULL,
        content_json TEXT NOT NULL,
        cost_usd REAL NOT NULL,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX refusal_syntheses_key ON refusal_syntheses (filter_key, created_at);

      CREATE TABLE refusal_recontacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        reason_id INTEGER NOT NULL REFERENCES refusal_reasons (id) ON DELETE CASCADE,
        theme_id INTEGER NOT NULL REFERENCES refusal_themes (id) ON DELETE CASCADE,
        subject TEXT NOT NULL,
        body TEXT NOT NULL,
        language TEXT NOT NULL,
        cost_usd REAL NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        sent_at TEXT
      );
      CREATE INDEX refusal_recontacts_lead ON refusal_recontacts (lead_id, theme_id);
    `,
    after: seedRefusalThemes,
  },
  {
    // Une issue notée dans la session d'appels (appel, « ne plus contacter ») peut être annulée. On garde ce
    // qu'il faut pour tout remettre comme avant : statut, date de rappel, séquence d'e-mails, raison du refus, liste.
    version: 16,
    name: 'lead-undo',
    sql: `
      CREATE TABLE lead_undo (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
        label TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        undone_at TEXT
      );
      CREATE INDEX lead_undo_lead ON lead_undo (lead_id, id);
    `,
  },
  {
    // Vues enregistrées de la page Prospects, propres à chaque compte (onglets, filtres, vue par défaut)
    version: 17,
    name: 'lead-views',
    sql: `
      CREATE TABLE lead_views (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        filters_json TEXT NOT NULL,
        position INTEGER NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX lead_views_user ON lead_views (user_id, position);
      CREATE TABLE lead_views_seeded (
        user_id INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE
      );
    `,
  },
  {
    // Statuts gérés par l'admin. Chacun se comporte comme l'un des 8 statuts d'origine (role) ; l'appli pose
    // le statut « automatique » d'un comportement (appel noté, e-mail parti…). Les clés d'origine ne changent pas.
    version: 18,
    name: 'lead-statuses',
    sql: `
      CREATE TABLE lead_statuses (
        key TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        color TEXT NOT NULL,
        background TEXT NOT NULL,
        role TEXT NOT NULL,
        automatic INTEGER NOT NULL DEFAULT 0,
        is_default INTEGER NOT NULL DEFAULT 0,
        position INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO lead_statuses (key, label, color, background, role, automatic, is_default, position, created_at, updated_at)
      VALUES
        ('a_appeler', 'À appeler', '#2a628f', '#e4eff9', 'a_appeler', 1, 1, 0, datetime('now'), datetime('now')),
        ('pas_de_reponse', 'Appelé (pas de réponse)', '#56636f', '#eceff2', 'pas_de_reponse', 1, 0, 1, datetime('now'), datetime('now')),
        ('rappeler', 'Rappeler le…', '#92590a', '#fbf0dc', 'rappeler', 1, 0, 2, datetime('now'), datetime('now')),
        ('interesse', 'Intéressé', '#1f7a4a', '#e2f3e9', 'interesse', 1, 0, 3, datetime('now'), datetime('now')),
        ('lien_envoye', 'Lien envoyé', '#0d6b74', '#ddf1f2', 'lien_envoye', 1, 0, 4, datetime('now'), datetime('now')),
        ('compte_repris', 'Client gagné', '#ffffff', '#217a4b', 'compte_repris', 1, 0, 5, datetime('now'), datetime('now')),
        ('pas_interesse', 'Pas intéressé', '#6b6f75', '#f0f0f1', 'pas_interesse', 1, 0, 6, datetime('now'), datetime('now')),
        ('ne_plus_contacter', 'Ne plus contacter', '#a12626', '#fbe7e7', 'ne_plus_contacter', 1, 0, 7, datetime('now'), datetime('now'));
    `,
  },
  {
    // Tags libres posés sur les prospects (« a déjà un logiciel de réservation »…), communs à tous les comptes
    version: 19,
    name: 'lead-tags',
    sql: `
      CREATE TABLE lead_tags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        label TEXT NOT NULL UNIQUE COLLATE NOCASE,
        color TEXT NOT NULL,
        background TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE lead_tag_links (
        lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        tag_id INTEGER NOT NULL REFERENCES lead_tags (id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (lead_id, tag_id)
      );
      CREATE INDEX lead_tag_links_tag ON lead_tag_links (tag_id);
    `,
  },
  {
    // Concurrents (fiche, offre), leurs clients parmi les prospects et les prix relevés chez eux
    version: 20,
    name: 'competitors',
    sql: `
      CREATE TABLE competitors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        website TEXT,
        kind TEXT,
        pricing TEXT,
        strengths TEXT,
        weaknesses TEXT,
        pitch TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      ALTER TABLE leads ADD COLUMN competitor_id INTEGER REFERENCES competitors (id) ON DELETE SET NULL;
      CREATE INDEX leads_competitor ON leads (competitor_id);
      CREATE TABLE competitor_prices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        competitor_id INTEGER NOT NULL REFERENCES competitors (id) ON DELETE CASCADE,
        lead_id INTEGER REFERENCES leads (id) ON DELETE SET NULL,
        amount REAL NOT NULL,
        unit TEXT NOT NULL,
        plan TEXT,
        note TEXT,
        observed_at TEXT NOT NULL,
        user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX competitor_prices_competitor ON competitor_prices (competitor_id);
    `,
  },
  {
    // Un candidat d'une recherche peut être marqué « chez un concurrent » avant d'être gardé
    version: 21,
    name: 'discovery-item-competitor',
    sql: `
      ALTER TABLE discovery_items ADD COLUMN competitor_id INTEGER REFERENCES competitors (id) ON DELETE SET NULL;
    `,
  },
  {
    // L'IA lit le site du concurrent et remplit sa fiche (fonctionnalités, pages lues, dernière erreur)
    version: 22,
    name: 'competitor-analysis',
    sql: `
      ALTER TABLE competitors ADD COLUMN features TEXT;
      ALTER TABLE competitors ADD COLUMN analyzed_at TEXT;
      ALTER TABLE competitors ADD COLUMN analyzed_pages TEXT;
      ALTER TABLE competitors ADD COLUMN analysis_error TEXT;
    `,
  },
  {
    // La liste des prospects cherche leurs candidats par lead_id, sans index jusqu'ici
    version: 23,
    name: 'discovery-items-lead-index',
    sql: `
      CREATE INDEX discovery_items_lead ON discovery_items (lead_id);
      CREATE INDEX discovery_items_competitor ON discovery_items (competitor_id);
    `,
  },
  {
    // Pourquoi des établissements choisissent ce concurrent, et les signaux qui le montrent
    version: 24,
    name: 'competitor-reasons',
    sql: `
      ALTER TABLE competitors ADD COLUMN reasons TEXT;
      ALTER TABLE competitors ADD COLUMN signals TEXT;
      ALTER TABLE competitors ADD COLUMN signals_web_failed INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    // Prix affichés sur le site du concurrent, avec leur page (vide : prix noté par quelqu'un)
    version: 25,
    name: 'competitor-public-prices',
    sql: `
      ALTER TABLE competitor_prices ADD COLUMN source_url TEXT;
    `,
  },
  {
    // Ventes suivies à la main (lignes, paiements reçus) et devis. Supprimer un prospect garde ses ventes ;
    // supprimer une vente garde ses devis, pour ne jamais redonner un numéro déjà utilisé
    version: 26,
    name: 'sales',
    sql: `
      CREATE TABLE sales (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER REFERENCES leads (id) ON DELETE SET NULL,
        client_name TEXT NOT NULL,
        status TEXT NOT NULL,
        sold_on TEXT,
        deposit_percent INTEGER NOT NULL DEFAULT 0,
        lines TEXT NOT NULL,
        notes TEXT,
        user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX sales_lead ON sales (lead_id);
      CREATE TABLE sale_payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_id INTEGER NOT NULL REFERENCES sales (id) ON DELETE CASCADE,
        amount_cents INTEGER NOT NULL,
        recurring INTEGER NOT NULL DEFAULT 0,
        paid_on TEXT NOT NULL,
        note TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX sale_payments_sale ON sale_payments (sale_id);
      CREATE TABLE sale_quotes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sale_id INTEGER REFERENCES sales (id) ON DELETE SET NULL,
        number TEXT NOT NULL UNIQUE,
        issued_on TEXT NOT NULL,
        valid_until TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX sale_quotes_sale ON sale_quotes (sale_id);
    `,
  },
  {
    // Ce qu'on compte vendre, noté dès la revue d'un candidat puis repris sur le prospect (JSON SalesPlan)
    version: 27,
    name: 'sales-plan',
    sql: `
      ALTER TABLE leads ADD COLUMN sales_plan TEXT;
      ALTER TABLE discovery_items ADD COLUMN sales_plan TEXT;
    `,
  },
  {
    // Catalogue de produits à relier aux prospects. Les choix d'avant (JSON { kinds, note }) sont gardés en note
    version: 28,
    name: 'products',
    sql: `
      CREATE TABLE products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT,
        price_min_cents INTEGER,
        price_max_cents INTEGER,
        billing TEXT NOT NULL,
        archived INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
    after: (database) => {
      for (const table of ['leads', 'discovery_items']) {
        const rows = database
          .prepare(`SELECT id, sales_plan FROM ${table} WHERE sales_plan IS NOT NULL`)
          .all() as { id: number; sales_plan: string }[];
        for (const row of rows) {
          const plan = JSON.parse(row.sales_plan) as { kinds: string[]; note: string | null };
          const note = plan.note ?? (plan.kinds.join(', ') || null);
          database
            .prepare(`UPDATE ${table} SET sales_plan = ? WHERE id = ?`)
            .run(JSON.stringify({ productIds: [], note }), row.id);
        }
      }
    },
  },
  {
    // Un établissement peut être chez plusieurs concurrents ; celui déjà noté est repris
    version: 29,
    name: 'several-competitors',
    sql: `
      CREATE TABLE lead_competitors (
        lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        competitor_id INTEGER NOT NULL REFERENCES competitors (id) ON DELETE CASCADE,
        PRIMARY KEY (lead_id, competitor_id)
      ) WITHOUT ROWID;
      CREATE INDEX lead_competitors_competitor ON lead_competitors (competitor_id);
      INSERT INTO lead_competitors (lead_id, competitor_id)
        SELECT id, competitor_id FROM leads WHERE competitor_id IS NOT NULL;
      DROP INDEX leads_competitor;
      ALTER TABLE leads DROP COLUMN competitor_id;

      CREATE TABLE discovery_item_competitors (
        item_id INTEGER NOT NULL REFERENCES discovery_items (id) ON DELETE CASCADE,
        competitor_id INTEGER NOT NULL REFERENCES competitors (id) ON DELETE CASCADE,
        PRIMARY KEY (item_id, competitor_id)
      ) WITHOUT ROWID;
      CREATE INDEX discovery_item_competitors_competitor ON discovery_item_competitors (competitor_id);
      INSERT INTO discovery_item_competitors (item_id, competitor_id)
        SELECT id, competitor_id FROM discovery_items WHERE competitor_id IS NOT NULL;
      DROP INDEX discovery_items_competitor;
      ALTER TABLE discovery_items DROP COLUMN competitor_id;
    `,
  },
  {
    // Autres sites que le principal (page chez un concurrent…), tableau JSON d'adresses
    version: 30,
    name: 'other-websites',
    sql: `
      ALTER TABLE leads ADD COLUMN other_websites TEXT;
      ALTER TABLE discovery_items ADD COLUMN other_websites TEXT;
    `,
  },
  {
    // Entreprise du concurrent, informations légales et comptes publiés (CompanyInfo en JSON)
    version: 31,
    name: 'competitor-company',
    sql: 'ALTER TABLE competitors ADD COLUMN company_json TEXT;',
  },
  {
    // Situation pour laquelle un e-mail a été rédigé (EmailContext) ; NULL pour les textes d'avant
    version: 32,
    name: 'text-context',
    sql: `
      ALTER TABLE texts ADD COLUMN context TEXT;
      ALTER TABLE text_variants ADD COLUMN context TEXT;
    `,
  },
  {
    // Champs propres à chaque produit, remplis sur la fiche. « Site web » reçoit « Lien du site », qui reprend
    // les adresses saisies avec `siteUrl`
    version: 33,
    name: 'product-fields',
    sql: `
      ALTER TABLE products ADD COLUMN fields_json TEXT NOT NULL DEFAULT '[]';
      UPDATE products SET fields_json = '[{"id":"website-link","label":"Lien du site","type":"link"}]' WHERE id = 2;
      UPDATE leads
        SET sales_plan = json_remove(
          json_set(sales_plan, '$.values', json_object('website-link', json_extract(sales_plan, '$.siteUrl'))),
          '$.siteUrl')
        WHERE json_extract(sales_plan, '$.siteUrl') IS NOT NULL;
      UPDATE discovery_items
        SET sales_plan = json_remove(
          json_set(sales_plan, '$.values', json_object('website-link', json_extract(sales_plan, '$.siteUrl'))),
          '$.siteUrl')
        WHERE json_extract(sales_plan, '$.siteUrl') IS NOT NULL;
    `,
  },
  {
    // Entreprise du prospect, informations légales et comptes publiés (CompanyInfo en JSON)
    version: 34,
    name: 'lead-company',
    sql: 'ALTER TABLE leads ADD COLUMN company_json TEXT;',
  },
  {
    // « Rappeler » n'efface plus « Intéressé ». Les intéressés sortis de leur statut par un rappel le
    // retrouvent ; la date posée à l'instant de l'appel « Intéressé » n'est pas un rappel, elle est retirée.
    version: 35,
    name: 'keep-interested',
    sql: `
      UPDATE leads SET status = 'interesse'
        WHERE status IN ('rappeler', 'pas_de_reponse')
          AND (
            SELECT outcome FROM call_logs
              WHERE lead_id = leads.id AND outcome IN ('interesse', 'pas_interesse')
              ORDER BY at DESC, id DESC LIMIT 1
          ) = 'interesse';
      UPDATE leads SET next_action_at = NULL
        WHERE status = 'interesse' AND EXISTS (
          SELECT 1 FROM call_logs
            WHERE lead_id = leads.id AND outcome = 'interesse'
              AND ABS(julianday(call_logs.at) - julianday(leads.next_action_at)) * 86400 < 2
        );
    `,
  },
  {
    // E-mail à envoyer, prévu à la main, en plus d'un rappel. La vue « Aujourd'hui » ne s'ouvre plus toute
    // seule en arrivant sur Clients : elle cachait les autres.
    version: 36,
    name: 'email-todo',
    sql: `
      ALTER TABLE leads ADD COLUMN email_due_at TEXT;
      UPDATE lead_views SET is_default = 0 WHERE json_extract(filters_json, '$.segment') = 'today';
    `,
  },
  {
    version: 37,
    name: 'discovery-search-title',
    sql: 'ALTER TABLE discovery_searches ADD COLUMN title TEXT;',
  },
  {
    version: 38,
    name: 'sale-contracts',
    sql: `
      CREATE TABLE sale_contracts (
        sale_id INTEGER PRIMARY KEY REFERENCES sales(id) ON DELETE CASCADE,
        snapshot TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        finalized_at TEXT,
        accepted_on TEXT
      );
    `,
  },
  {
    version: 39,
    name: 'signed-sale-documents',
    sql: `
      CREATE TABLE signed_sale_documents (
        id INTEGER PRIMARY KEY,
        quote_id INTEGER UNIQUE REFERENCES sale_quotes (id) ON DELETE CASCADE,
        contract_sale_id INTEGER UNIQUE REFERENCES sale_contracts (sale_id) ON DELETE CASCADE,
        pdf BLOB NOT NULL,
        uploaded_at TEXT NOT NULL,
        CHECK ((quote_id IS NULL) != (contract_sale_id IS NULL))
      );
    `,
  },
  {
    version: 40,
    name: 'comment-reviews',
    sql: `
      ALTER TABLE lead_events ADD COLUMN include_in_ai INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE lead_events ADD COLUMN ai_summary TEXT;
      ALTER TABLE lead_events ADD COLUMN ai_error TEXT;
      ALTER TABLE call_logs ADD COLUMN include_in_ai INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE call_logs ADD COLUMN ai_summary TEXT;
      ALTER TABLE call_logs ADD COLUMN ai_error TEXT;
      UPDATE lead_events SET
        include_in_ai = COALESCE(json_extract(detail, '$.includeInAi'), 1),
        ai_summary = json_extract(detail, '$.summary'),
        ai_error = json_extract(detail, '$.error')
      WHERE kind = 'status_note' AND json_valid(detail);
    `,
  },
  {
    version: 41,
    name: 'business-expenses',
    sql: `
      CREATE TABLE business_expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
        frequency TEXT NOT NULL CHECK (frequency IN ('monthly', 'yearly', 'once')),
        starts_on TEXT NOT NULL,
        ends_on TEXT,
        included INTEGER NOT NULL DEFAULT 1 CHECK (included IN (0, 1)),
        CHECK (ends_on IS NULL OR (frequency <> 'once' AND ends_on >= starts_on))
      );
    `,
  },
  {
    version: 42,
    name: 'ai-client-searches',
    sql: `
      ALTER TABLE lead_views ADD COLUMN ai_json TEXT;
    `,
  },
  {
    version: 43,
    name: 'other-emails',
    sql: `
      ALTER TABLE leads ADD COLUMN other_emails TEXT;
    `,
  },
  {
    version: 44,
    name: 'email-recipients',
    sql: `
      ALTER TABLE lead_events ADD COLUMN recipients TEXT;
    `,
  },
  {
    version: 45,
    name: 'assistant',
    sql: `
      CREATE TABLE assistant_conversations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX assistant_conversations_user ON assistant_conversations (user_id, updated_at);
      CREATE TABLE assistant_turns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id INTEGER NOT NULL REFERENCES assistant_conversations (id) ON DELETE CASCADE,
        question TEXT NOT NULL,
        answer TEXT NOT NULL DEFAULT '',
        steps_json TEXT NOT NULL DEFAULT '[]',
        actions_json TEXT NOT NULL DEFAULT '[]',
        state TEXT NOT NULL CHECK (state IN ('running', 'done', 'stopped', 'failed')),
        error TEXT,
        cost_usd REAL NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX assistant_turns_conversation ON assistant_turns (conversation_id, id);
    `,
  },
  {
    version: 46,
    name: 'modules',
    sql: `
      -- Modules allumés ou éteints ; une ligne absente suit le choix par défaut du module
      CREATE TABLE modules (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL CHECK (source IN ('code', 'remote')),
        enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
        url TEXT,
        secret TEXT,
        manifest_json TEXT,
        permissions_json TEXT,
        updated_at TEXT NOT NULL,
        CHECK (source = 'code' OR (url IS NOT NULL AND secret IS NOT NULL AND manifest_json IS NOT NULL))
      );
      -- Étapes déjà jouées des tables de chaque module
      CREATE TABLE module_migrations (
        module_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        applied_at TEXT NOT NULL,
        PRIMARY KEY (module_id, version)
      );
    `,
  },
  {
    // Une seule séquence d'e-mails ouverte par prospect. Deux mises en file au même moment en créaient deux :
    // la plus récente reste, les autres sont arrêtées et gardées avec leurs e-mails déjà partis.
    version: 47,
    name: 'one-open-sequence',
    sql: `
      CREATE TEMP TABLE extra_sequences AS
        SELECT id FROM email_sequences AS s
        WHERE s.status IN ('pending_approval', 'active') AND EXISTS (
          SELECT 1 FROM email_sequences AS newer
          WHERE newer.lead_id = s.lead_id AND newer.id > s.id
            AND newer.status IN ('pending_approval', 'active')
        );
      UPDATE outgoing_emails
        SET status = 'canceled', error = 'Envois arrêtés', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE status IN ('pending_approval', 'scheduled')
          AND sequence_id IN (SELECT id FROM extra_sequences);
      UPDATE email_sequences
        SET status = CASE status WHEN 'pending_approval' THEN 'canceled' ELSE 'stopped' END,
          stop_reason = 'manual',
          stopped_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
          updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id IN (SELECT id FROM extra_sequences);
      DROP TABLE extra_sequences;
      CREATE UNIQUE INDEX email_sequences_one_open ON email_sequences (lead_id)
        WHERE status IN ('pending_approval', 'active');
    `,
  },
  {
    // Un client supprimé reste récupérable 30 jours, et ce qui touche aux ventes et aux suppressions est noté
    version: 48,
    name: 'trash-and-audit-log',
    sql: `
      ALTER TABLE leads ADD COLUMN deleted_at TEXT;
      ALTER TABLE leads ADD COLUMN deleted_by INTEGER REFERENCES users (id) ON DELETE SET NULL;
      CREATE INDEX leads_deleted ON leads (deleted_at) WHERE deleted_at IS NOT NULL;
      -- Toute lecture passe par ici : un client supprimé n'apparaît nulle part
      CREATE VIEW live_leads AS SELECT * FROM leads WHERE deleted_at IS NULL;

      -- Sans clé étrangère : le journal survit à ce qu'il raconte
      CREATE TABLE audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at TEXT NOT NULL,
        user_id INTEGER,
        user_name TEXT,
        action TEXT NOT NULL,
        lead_id INTEGER,
        sale_id INTEGER,
        subject TEXT,
        detail_json TEXT
      );
      CREATE INDEX audit_log_lead ON audit_log (lead_id);
      CREATE TRIGGER audit_log_keep BEFORE DELETE ON audit_log
        BEGIN SELECT RAISE(ABORT, 'Le journal ne s''efface pas'); END;
      CREATE TRIGGER audit_log_fixed BEFORE UPDATE OF at, user_id, user_name, action, lead_id, sale_id ON audit_log
        BEGIN SELECT RAISE(ABORT, 'Le journal ne se modifie pas'); END;
    `,
  },
  {
    // Le lien envoyé devient un fait à part : on peut l'avoir envoyé à quelqu'un d'intéressé comme à quelqu'un qui ne
    // l'est pas. Les rendez-vous ont leur table, et chaque numéro peut porter le nom de la personne qui répond.
    version: 49,
    name: 'link-sent-meetings-contact-names',
    sql: `
      ALTER TABLE leads ADD COLUMN link_sent_at TEXT;
      ALTER TABLE leads ADD COLUMN contact_names TEXT;
      DROP VIEW live_leads;
      CREATE VIEW live_leads AS SELECT * FROM leads WHERE deleted_at IS NULL;

      CREATE TABLE meetings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        at TEXT NOT NULL,
        place TEXT,
        contact_name TEXT,
        note TEXT,
        status TEXT NOT NULL DEFAULT 'planned',
        user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX meetings_lead ON meetings (lead_id, at);

      -- Un premier e-mail parti, ou l'étape « Lien envoyé » : il a reçu le lien
      UPDATE leads SET link_sent_at =
        (SELECT MIN(at) FROM lead_events WHERE lead_events.lead_id = leads.id AND kind = 'email_sent');
      UPDATE leads SET link_sent_at = updated_at
        WHERE link_sent_at IS NULL AND status IN (SELECT key FROM lead_statuses WHERE role = 'lien_envoye');

      -- Dates restées cachées sur des refus : elles redeviendraient visibles
      UPDATE leads SET next_action_at = NULL, email_due_at = NULL
        WHERE status IN (SELECT key FROM lead_statuses WHERE role = 'pas_interesse');

      -- L'envoi avait effacé son avis : on reprend le dernier qu'il a donné
      CREATE TEMP TABLE last_opinions AS
        SELECT leads.id AS lead_id, (
          SELECT opinion FROM (
            SELECT at, outcome AS opinion FROM call_logs
              WHERE call_logs.lead_id = leads.id AND outcome IN ('interesse', 'pas_interesse')
            UNION ALL
            SELECT at, CASE kind WHEN 'reply_negative' THEN 'pas_interesse' WHEN 'follow_up_resumed' THEN NULL ELSE 'interesse' END
              FROM lead_events WHERE lead_events.lead_id = leads.id
                AND kind IN ('reply_positive', 'meeting_booked', 'reply_negative', 'follow_up_resumed'))
          ORDER BY at DESC LIMIT 1) AS opinion
        FROM leads WHERE status IN (SELECT key FROM lead_statuses WHERE role = 'lien_envoye');
      UPDATE leads SET status = (SELECT opinion FROM last_opinions WHERE lead_id = leads.id)
        WHERE id IN (SELECT lead_id FROM last_opinions WHERE opinion IS NOT NULL);
      DROP TABLE last_opinions;

      -- Reste un statut de contact, pour ceux dont on ne connaît pas encore l'avis
      UPDATE lead_statuses SET label = 'Contacté par e-mail'
        WHERE key = 'lien_envoye' AND label = 'Lien envoyé';
      UPDATE lead_views
        SET filters_json = json_set(filters_json, '$.statuses', json('[]'), '$.link', 'sent')
        WHERE json_extract(filters_json, '$.statuses') = '["lien_envoye"]';
    `,
  },
  {
    // Un client peut être « Pas intéressé » et « Contacté par e-mail » : le statut reste le principal, les autres sont à
    // côté. Et on retient depuis quand on attend sa réponse, pour ne pas l'oublier.
    version: 50,
    name: 'several-statuses',
    sql: `
      ALTER TABLE leads ADD COLUMN also_statuses TEXT;
      ALTER TABLE leads ADD COLUMN awaiting_since TEXT;
      DROP VIEW live_leads;
      CREATE VIEW live_leads AS SELECT * FROM leads WHERE deleted_at IS NULL;

      -- Il a donné son avis, et il a reçu un e-mail
      UPDATE leads SET also_statuses = json_array(
          (SELECT key FROM lead_statuses WHERE role = 'lien_envoye' ORDER BY automatic DESC, position LIMIT 1))
        WHERE status IN (SELECT key FROM lead_statuses WHERE role IN ('interesse', 'pas_interesse'))
          AND EXISTS (SELECT 1 FROM lead_statuses WHERE role = 'lien_envoye')
          AND EXISTS (SELECT 1 FROM lead_events WHERE lead_events.lead_id = leads.id
            AND kind IN ('email_sent', 'message_sent'));

      -- Ceux à qui on a écrit et qui n'ont pas dit non
      UPDATE leads SET awaiting_since = NULLIF(MAX(COALESCE(link_sent_at, ''), COALESCE(
          (SELECT MAX(at) FROM lead_events WHERE lead_events.lead_id = leads.id
            AND kind IN ('email_sent', 'message_sent')), '')), '')
        WHERE reply_at IS NULL AND status NOT IN (SELECT key FROM lead_statuses
          WHERE role IN ('compte_repris', 'pas_interesse', 'ne_plus_contacter'));
    `,
  },
  {
    // Boîtes Hostinger à côté de Google, et chaque e-mail parti de Décroche avec ses ouvertures
    version: 51,
    name: 'sent-emails',
    sql: `
      ALTER TABLE mailboxes ADD COLUMN provider TEXT NOT NULL DEFAULT 'google';

      CREATE TABLE sent_emails (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER NOT NULL REFERENCES leads (id) ON DELETE CASCADE,
        mailbox_id INTEGER REFERENCES mailboxes (id) ON DELETE SET NULL,
        outgoing_id INTEGER REFERENCES outgoing_emails (id) ON DELETE CASCADE,
        event_id INTEGER REFERENCES lead_events (id) ON DELETE SET NULL,
        to_address TEXT NOT NULL,
        message_id TEXT NOT NULL UNIQUE,
        token TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        sent_at TEXT,
        opened_at TEXT,
        last_opened_at TEXT,
        opens INTEGER NOT NULL DEFAULT 0,
        maybe_opened_at TEXT
      );
      CREATE INDEX sent_emails_lead ON sent_emails (lead_id, sent_at);
      CREATE INDEX sent_emails_event ON sent_emails (event_id);
      CREATE INDEX sent_emails_mailbox ON sent_emails (mailbox_id, sent_at);
    `,
  },
  {
    // Alias : on écrit d'une adresse, on se connecte avec celle de la vraie boîte. Null : c'est la même. Et la signature
    // de chaque adresse, en HTML.
    version: 52,
    name: 'mailbox-login-and-signature',
    sql: `
      ALTER TABLE mailboxes ADD COLUMN login TEXT;
      ALTER TABLE mailboxes ADD COLUMN signature_html TEXT;
    `,
  },
  {
    // L'adresse d'où chacun écrit par défaut
    version: 53,
    name: 'preferred-mailbox',
    sql: `
      ALTER TABLE users ADD COLUMN preferred_mailbox_id INTEGER REFERENCES mailboxes (id) ON DELETE SET NULL;
    `,
  },
  {
    // À qui est chaque boîte : lui seul peut lire ses messages. Celles d'avant vont au premier administrateur.
    version: 54,
    name: 'mailbox-owner',
    sql: `
      ALTER TABLE mailboxes ADD COLUMN owner_user_id INTEGER REFERENCES users (id) ON DELETE SET NULL;
      UPDATE mailboxes SET owner_user_id = (
        SELECT id FROM users WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1);
    `,
  },
  {
    // Une réponse à quelqu'un qui n'est pas un client se suit aussi : elle n'a pas de client
    version: 55,
    name: 'sent-emails-without-client',
    sql: `
      CREATE TABLE sent_emails_next (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        lead_id INTEGER REFERENCES leads (id) ON DELETE CASCADE,
        mailbox_id INTEGER REFERENCES mailboxes (id) ON DELETE SET NULL,
        outgoing_id INTEGER REFERENCES outgoing_emails (id) ON DELETE CASCADE,
        event_id INTEGER REFERENCES lead_events (id) ON DELETE SET NULL,
        to_address TEXT NOT NULL,
        message_id TEXT NOT NULL UNIQUE,
        token TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        sent_at TEXT,
        opened_at TEXT,
        last_opened_at TEXT,
        opens INTEGER NOT NULL DEFAULT 0,
        maybe_opened_at TEXT
      );
      INSERT INTO sent_emails_next
        SELECT id, lead_id, mailbox_id, outgoing_id, event_id, to_address, message_id, token, created_at, sent_at,
          opened_at, last_opened_at, opens, maybe_opened_at FROM sent_emails;
      DROP TABLE sent_emails;
      ALTER TABLE sent_emails_next RENAME TO sent_emails;
      CREATE INDEX sent_emails_lead ON sent_emails (lead_id, sent_at);
      CREATE INDEX sent_emails_event ON sent_emails (event_id);
      CREATE INDEX sent_emails_mailbox ON sent_emails (mailbox_id, sent_at);
    `,
  },
  {
    // Suivre l'ouverture se choisit : e-mail par e-mail, et pour toute une suite automatique
    version: 56,
    name: 'open-tracking-choice',
    sql: `
      ALTER TABLE sent_emails ADD COLUMN tracked INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE email_sequences ADD COLUMN track_opens INTEGER NOT NULL DEFAULT 1;
    `,
  },
  {
    // Le journal : chaque ouverture, pas seulement la première et la dernière
    version: 57,
    name: 'open-log',
    sql: `
      CREATE TABLE sent_email_opens (
        id INTEGER PRIMARY KEY,
        sent_email_id INTEGER NOT NULL REFERENCES sent_emails (id) ON DELETE CASCADE,
        at TEXT NOT NULL
      );
      CREATE INDEX sent_email_opens_email ON sent_email_opens (sent_email_id, at);
      INSERT INTO sent_email_opens (sent_email_id, at)
        SELECT id, opened_at FROM sent_emails WHERE opened_at IS NOT NULL
        UNION
        SELECT id, last_opened_at FROM sent_emails WHERE last_opened_at IS NOT NULL;
    `,
  },
  {
    // Clés d'API tapées dans l'application, chiffrées (services/secrets)
    version: 58,
    name: 'api-keys',
    sql: `
      CREATE TABLE api_keys (
        name TEXT PRIMARY KEY,
        value_enc TEXT NOT NULL,
        hint TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        user_id INTEGER REFERENCES users (id) ON DELETE SET NULL
      );
    `,
  },
  {
    // Les mots du métier cherché, trouvés par le plan : { words, osm, naf, overture }
    version: 59,
    name: 'discovery-search-terms',
    sql: 'ALTER TABLE discovery_searches ADD COLUMN terms_json TEXT;',
  },
  {
    // « Client converti » : il a payé. `converted_from` : ses statuts d'avant, si son paiement est retiré. Le même que dans
    // l'outil d'où vient Décroche, avec son numéro : une base de là-bas l'a déjà et le saute.
    version: 1001,
    name: 'converted-clients',
    sql: `
      ALTER TABLE leads ADD COLUMN converted_from TEXT;
      UPDATE lead_statuses SET position = position + 1
        WHERE position > (SELECT position FROM lead_statuses WHERE key = 'compte_repris');
      INSERT INTO lead_statuses (key, label, color, background, role, automatic, is_default, position, created_at, updated_at)
        SELECT 'converti', 'Client converti', '#ffffff', '#0f5a32', 'converti', 1, 0, position + 1, datetime('now'), datetime('now')
        FROM lead_statuses WHERE key = 'compte_repris';
      UPDATE leads SET converted_from = (
          SELECT json_group_array(key) FROM (SELECT leads.status AS key
            UNION ALL SELECT value FROM json_each(COALESCE(leads.also_statuses, '[]')))), status = 'converti',
          awaiting_since = NULL
        WHERE id IN (SELECT sales.lead_id FROM sales JOIN sale_payments ON sale_payments.sale_id = sales.id)
          AND status NOT IN (SELECT key FROM lead_statuses WHERE role = 'ne_plus_contacter');
    `,
  },
  {
    // « Client gagné » devient « Client converti ». Sous un autre nom (« Compte repris »), il ne dit pas qu'on a été payé :
    // il reste, comme un statut libre.
    version: 60,
    name: 'won-is-converted',
    sql: `
      UPDATE lead_statuses SET role = 'libre', automatic = 0
        WHERE key = 'compte_repris' AND label <> 'Client gagné';
      CREATE TEMP TABLE renamed AS SELECT key FROM lead_statuses WHERE key = 'compte_repris' AND role <> 'libre';
      UPDATE leads SET status = 'converti' WHERE status IN (SELECT key FROM renamed);
      UPDATE leads SET also_statuses = (
          SELECT json_group_array(value) FROM json_each(leads.also_statuses) WHERE value <> 'compte_repris')
        WHERE also_statuses LIKE '%"compte_repris"%' AND EXISTS (SELECT 1 FROM renamed);
      UPDATE leads SET converted_from = replace(converted_from, '"compte_repris"', '"converti"')
        WHERE EXISTS (SELECT 1 FROM renamed);
      UPDATE lead_views SET filters_json = replace(filters_json, '"compte_repris"', '"converti"')
        WHERE EXISTS (SELECT 1 FROM renamed);
      UPDATE lead_statuses SET is_default = 1
        WHERE key = 'converti' AND EXISTS (SELECT 1 FROM lead_statuses WHERE key IN (SELECT key FROM renamed) AND is_default = 1);
      UPDATE lead_statuses SET position = position - 1
        WHERE EXISTS (SELECT 1 FROM renamed)
          AND position > (SELECT position FROM lead_statuses WHERE key = 'compte_repris');
      DELETE FROM lead_statuses WHERE key IN (SELECT key FROM renamed);
      DROP TABLE renamed;
    `,
  },
  {
    // Échéancier convenu pour une vente, noté par un module. Éteint, le sien ne compte plus ; allumé, il revient.
    version: 61,
    name: 'sale-plans',
    sql: `
      CREATE TABLE sale_plans (
        sale_id INTEGER NOT NULL REFERENCES sales (id) ON DELETE CASCADE,
        module_id TEXT NOT NULL,
        plan TEXT NOT NULL CHECK (json_valid(plan)),
        PRIMARY KEY (sale_id, module_id)
      ) WITHOUT ROWID;
    `,
  },
  {
    // Les fichiers des modules, sous le nom du leur. Leur contenu est ailleurs (services/files).
    version: 63,
    name: 'module-files',
    sql: `
      CREATE TABLE module_files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        module_id TEXT NOT NULL,
        lead_id INTEGER REFERENCES leads (id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        size INTEGER NOT NULL,
        storage_key TEXT NOT NULL UNIQUE,
        added_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
        added_at TEXT NOT NULL
      );
      CREATE INDEX idx_module_files_module ON module_files (module_id, added_at);
      CREATE INDEX idx_module_files_lead ON module_files (lead_id);
      CREATE INDEX idx_module_files_author ON module_files (added_by);
    `,
  },
  {
    // Les expéditeurs dont chacun a choisi de voir les images : les autres restent bloquées
    version: 62,
    name: 'mail-images',
    sql: `
      CREATE TABLE mail_images (
        user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        address TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (user_id, address)
      ) WITHOUT ROWID;
    `,
  },
];
