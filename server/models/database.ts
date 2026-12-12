import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const DB_PATH = path.resolve(DATA_DIR, 'sora.sqlite');

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS permissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS role_permissions (
    role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
  );

  CREATE TABLE IF NOT EXISTS institutions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    country TEXT NOT NULL DEFAULT '',
    city TEXT DEFAULT '',
    is_verified INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role_id INTEGER NOT NULL REFERENCES roles(id),
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    email_verified_at TEXT,
    verification_token TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    theme_mode TEXT NOT NULL DEFAULT 'system' CHECK (theme_mode IN ('light', 'dark', 'system')),
    theme_accent TEXT NOT NULL DEFAULT 'electric-blue',
    notification_prefs TEXT NOT NULL DEFAULT '{"semesters":true,"subjects":true,"notes":true,"documents":true,"admin":true,"push":false}',
    last_login_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    user_agent TEXT DEFAULT '',
    ip_address TEXT DEFAULT '',
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS academic_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    institution_id INTEGER REFERENCES institutions(id) ON DELETE SET NULL,
    institution_name TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT '',
    study_level TEXT NOT NULL DEFAULT '',
    field_of_study TEXT NOT NULL DEFAULT '',
    specialty TEXT NOT NULL DEFAULT '',
    current_academic_year TEXT NOT NULL DEFAULT '',
    avatar_url TEXT DEFAULT '',
    bio TEXT DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS academic_years (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    start_date TEXT DEFAULT '',
    end_date TEXT DEFAULT '',
    is_current INTEGER NOT NULL DEFAULT 0,
    is_archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS semesters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    period_start TEXT DEFAULT '',
    period_end TEXT DEFAULT '',
    is_archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS teaching_units (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    coefficient REAL,
    credits REAL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    teaching_unit_id INTEGER NOT NULL REFERENCES teaching_units(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    code TEXT DEFAULT '',
    description TEXT DEFAULT '',
    teacher TEXT DEFAULT '',
    coefficient REAL,
    credits REAL,
    color TEXT NOT NULL DEFAULT '#2563EB',
    icon TEXT NOT NULL DEFAULT 'BookOpen',
    is_favorite INTEGER NOT NULL DEFAULT 0,
    is_archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content_json TEXT NOT NULL DEFAULT '[]',
    plain_text TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Cours',
    is_pinned INTEGER NOT NULL DEFAULT 0,
    is_archived INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS folders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL,
    original_name TEXT NOT NULL,
    display_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    extension TEXT NOT NULL,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    storage_filename TEXT NOT NULL,
    description TEXT DEFAULT '',
    is_important INTEGER NOT NULL DEFAULT 0,
    is_flagged INTEGER NOT NULL DEFAULT 0,
    flag_reason TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS videos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    source_type TEXT NOT NULL DEFAULT 'url' CHECK (source_type IN ('url', 'upload')),
    url TEXT DEFAULT '',
    storage_filename TEXT DEFAULT '',
    platform TEXT NOT NULL DEFAULT 'other',
    thumbnail_url TEXT DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Cours magistral',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS saved_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    description TEXT DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Référence',
    domain TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS favorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    resource_type TEXT NOT NULL CHECK (resource_type IN ('subject', 'note', 'document', 'video', 'link')),
    resource_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, resource_type, resource_id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL DEFAULT 'info',
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    link_url TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    keys_json TEXT NOT NULL DEFAULT '{}',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    actor_email TEXT DEFAULT '',
    actor_role TEXT DEFAULT 'student',
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id INTEGER,
    details TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS application_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    app_name TEXT NOT NULL DEFAULT 'SORA',
    slogan TEXT NOT NULL DEFAULT 'Organise tes études, construis ta réussite.',
    logo_url TEXT DEFAULT '/icon.svg',
    primary_color TEXT NOT NULL DEFAULT '#0B162C',
    accent_color TEXT NOT NULL DEFAULT '#2563EB',
    max_file_size_mb INTEGER NOT NULL DEFAULT 25,
    allowed_extensions TEXT NOT NULL DEFAULT 'pdf,doc,docx,xls,xlsx,ppt,pptx,txt,png,jpg,jpeg,webp,gif,zip,mp4,webm',
    default_quota_mb INTEGER NOT NULL DEFAULT 500,
    maintenance_mode INTEGER NOT NULL DEFAULT 0,
    general_announcement TEXT DEFAULT '',
    terms_of_service TEXT NOT NULL DEFAULT 'SORA respecte la confidentialité stricte des données académiques personnelles de chaque étudiant. Les notes privées et documents personnels appartiennent exclusivement à leur auteur.',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS storage_quotas (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    quota_bytes INTEGER NOT NULL DEFAULT 524288000,
    used_bytes INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('wave', 'orange_money')),
    amount_fcfa INTEGER NOT NULL DEFAULT 15000,
    recipient_phone TEXT NOT NULL DEFAULT '+221 78 454 47 15',
    sender_phone TEXT NOT NULL,
    payer_name TEXT NOT NULL DEFAULT '',
    transaction_ref TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    admin_note TEXT DEFAULT '',
    reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
  CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
  CREATE INDEX IF NOT EXISTS idx_academic_years_user ON academic_years(user_id);
  CREATE INDEX IF NOT EXISTS idx_semesters_year ON semesters(academic_year_id);
  CREATE INDEX IF NOT EXISTS idx_tu_semester ON teaching_units(semester_id);
  CREATE INDEX IF NOT EXISTS idx_subjects_tu ON subjects(teaching_unit_id);
  CREATE INDEX IF NOT EXISTS idx_subjects_user ON subjects(user_id);
  CREATE INDEX IF NOT EXISTS idx_notes_subject ON notes(subject_id);
  CREATE INDEX IF NOT EXISTS idx_documents_subject ON documents(subject_id);
  CREATE INDEX IF NOT EXISTS idx_videos_subject ON videos(subject_id);
  CREATE INDEX IF NOT EXISTS idx_links_subject ON saved_links(subject_id);
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
  CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_logs(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status, created_at DESC);
`);

function ensureColumnExists(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

// Safe additive migrations for existing SQLite databases
ensureColumnExists('users', 'payment_status', `TEXT NOT NULL DEFAULT 'unpaid'`);
ensureColumnExists('users', 'paid_at', `TEXT`);
ensureColumnExists('application_settings', 'subscription_amount_fcfa', `INTEGER NOT NULL DEFAULT 15000`);
ensureColumnExists('application_settings', 'payment_phone_number', `TEXT NOT NULL DEFAULT '+221 78 454 47 15'`);

db.exec(`
  UPDATE users
  SET payment_status = 'exempt'
  WHERE role_id IN (SELECT id FROM roles WHERE slug = 'admin')
    AND payment_status != 'exempt';
`);

export const DEFAULT_PAYMENT_AMOUNT_FCFA = 15000;
export const DEFAULT_PAYMENT_PHONE = '+221 78 454 47 15';

export function seedReferenceData(): void {
  const insertRole = db.prepare(`INSERT OR IGNORE INTO roles (slug, name, description) VALUES (?, ?, ?)`);
  insertRole.run('student', 'Étudiant', 'Accès complet à son espace académique personnel.');
  insertRole.run('admin', 'Administrateur', 'Supervision de la plateforme, gestion des comptes, paramètres et espace académique personnel.');

  const permissions = [
    ['academics.manage', 'Gérer son parcours académique', 'Créer et organiser années, semestres, UE et matières'],
    ['resources.manage', 'Gérer ses ressources', 'Notes, documents, vidéos et liens personnels'],
    ['admin.dashboard', 'Accéder au tableau de bord admin', 'Consulter les statistiques globales de la plateforme'],
    ['admin.users.manage', 'Gérer les utilisateurs', 'Suspendre, réactiver, attribuer les rôles'],
    ['admin.academics.supervise', 'Superviser la structure académique', 'Consulter les statistiques agrégées des semestres et matières'],
    ['admin.storage.manage', 'Superviser le stockage', 'Gérer quotas, formats et fichiers signalés'],
    ['admin.settings.manage', 'Configurer la plateforme', 'Modifier identité, quotas et maintenance'],
    ['admin.logs.view', 'Consulter le journal d’activité', 'Auditer les événements système et actions administratives'],
  ];
  const insertPerm = db.prepare(`INSERT OR IGNORE INTO permissions (slug, name, description) VALUES (?, ?, ?)`);
  for (const [slug, name, desc] of permissions) {
    insertPerm.run(slug, name, desc);
  }

  const studentRole = db.prepare(`SELECT id FROM roles WHERE slug = 'student'`).get() as { id: number };
  const adminRole = db.prepare(`SELECT id FROM roles WHERE slug = 'admin'`).get() as { id: number };
  const allPerms = db.prepare(`SELECT id, slug FROM permissions`).all() as Array<{ id: number; slug: string }>;
  const insertRP = db.prepare(`INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)`);

  for (const p of allPerms) {
    insertRP.run(adminRole.id, p.id);
    if (p.slug.startsWith('academics.') || p.slug.startsWith('resources.')) {
      insertRP.run(studentRole.id, p.id);
    }
  }

  const institutions = [
    ['École Polytechnique de Thiès (EPT)', 'Sénégal', 'Thiès'],
    ['École Militaire de Santé (EMS)', 'Sénégal', 'Dakar'],
    ['École Supérieure Multinationale des Télécommunications (ESMT)', 'Sénégal', 'Dakar'],
    ['Prytanée Militaire de Saint-Louis (PMS)', 'Sénégal', 'Saint-Louis'],
    ['École Supérieure de Technologie et de Management (ESTM)', 'Sénégal', 'Dakar'],
    ['Université Cheikh Anta Diop (UCAD)', 'Sénégal', 'Dakar'],
    ['Université Gaston Berger (UGB)', 'Sénégal', 'Saint-Louis'],
    ['Université Alioune Diop de Bambey (UADB)', 'Sénégal', 'Bambey'],
    ['Université Assane Seck de Ziguinchor (UASZ)', 'Sénégal', 'Ziguinchor'],
    ['Sorbonne Université', 'France', 'Paris'],
    ['Université Paris-Saclay', 'France', 'Gif-sur-Yvette'],
    ['École Polytechnique Fédérale de Lausanne (EPFL)', 'Suisse', 'Lausanne'],
    ['Université de Montréal (UdeM)', 'Canada', 'Montréal'],
    ['Université Mohammed VI Polytechnique (UM6P)', 'Maroc', 'Benguerir'],
    ['Université Félix Houphouët-Boigny', 'Côte d’Ivoire', 'Abidjan'],
  ];
  const insertInst = db.prepare(`INSERT OR IGNORE INTO institutions (name, country, city) VALUES (?, ?, ?)`);
  for (const [name, country, city] of institutions) {
    insertInst.run(name, country, city);
  }

  db.prepare(`INSERT OR IGNORE INTO application_settings (id) VALUES (1)`).run();
}

export function logActivity(params: {
  userId: number | null;
  actorEmail?: string;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId?: number | null;
  details?: string;
}): void {
  db.prepare(`
    INSERT INTO activity_logs (user_id, actor_email, actor_role, action, entity_type, entity_id, details)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.userId ?? null,
    params.actorEmail ?? '',
    params.actorRole ?? 'student',
    params.action,
    params.entityType,
    params.entityId ?? null,
    params.details ?? ''
  );
}

export function createNotification(params: {
  userId: number;
  type: 'semester' | 'subject' | 'note' | 'document' | 'admin' | 'info';
  title: string;
  message: string;
  linkUrl?: string;
}): void {
  const userRow = db.prepare(`SELECT notification_prefs FROM users WHERE id = ?`).get(params.userId) as
    | { notification_prefs: string }
    | undefined;
  if (userRow) {
    try {
      const prefs = JSON.parse(userRow.notification_prefs) as Record<string, boolean>;
      const map: Record<string, string> = {
        semester: 'semesters',
        subject: 'subjects',
        note: 'notes',
        document: 'documents',
        admin: 'admin',
      };
      const key = map[params.type];
      if (key && prefs[key] === false) return;
    } catch {
      // Fallback to delivering notification
    }
  }
  db.prepare(`
    INSERT INTO notifications (user_id, type, title, message, link_url)
    VALUES (?, ?, ?, ?, ?)
  `).run(params.userId, params.type, params.title, params.message, params.linkUrl ?? '');
}

export function seedStarterAcademicSpace(userId: number, academicYearLabel: string, fieldOfStudy: string): void {
  const label = academicYearLabel.trim() || '2026-2027';
  const yearRes = db
    .prepare(`INSERT INTO academic_years (user_id, label, start_date, end_date, is_current) VALUES (?, ?, ?, ?, 1)`)
    .run(userId, label, '2026-09-15', '2027-06-30');
  const yearId = Number(yearRes.lastInsertRowid);

  const sem1Res = db
    .prepare(
      `INSERT INTO semesters (user_id, academic_year_id, name, description, period_start, period_end) VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      yearId,
      'Semestre 1',
      `Cours fondamentaux et méthodologie — ${fieldOfStudy || 'Formation universitaire'}`,
      '2026-09-15',
      '2027-01-31'
    );
  const sem1Id = Number(sem1Res.lastInsertRowid);

  db.prepare(
    `INSERT INTO semesters (user_id, academic_year_id, name, description, period_start, period_end) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(userId, yearId, 'Semestre 2', 'Approfondissement et projet de synthèse', '2027-02-01', '2027-06-30');

  const ue1Res = db
    .prepare(
      `INSERT INTO teaching_units (user_id, semester_id, code, title, description, coefficient, credits) VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(userId, sem1Id, 'UE-101', 'UE Fondamentale', 'Bases théoriques et concepts clés du semestre', 4, 12);
  const ue1Id = Number(ue1Res.lastInsertRowid);

  const ue2Res = db
    .prepare(
      `INSERT INTO teaching_units (user_id, semester_id, code, title, description, coefficient, credits) VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(userId, sem1Id, 'UE-102', 'UE Méthodologie & Outils', 'Travaux dirigés, analyse et méthodes numériques', 2, 6);
  const ue2Id = Number(ue2Res.lastInsertRowid);

  const sub1Res = db
    .prepare(
      `INSERT INTO subjects (user_id, teaching_unit_id, name, code, description, teacher, coefficient, credits, color, icon, is_favorite)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      userId,
      ue1Id,
      'Architecture & Systèmes',
      'MAT-101',
      'Conception modulaire, structures de données et modélisation rigoureuse.',
      'Pr. A. Diallo',
      2,
      6,
      '#2563EB',
      'Cpu'
    );
  const sub1Id = Number(sub1Res.lastInsertRowid);

  db.prepare(
    `INSERT INTO subjects (user_id, teaching_unit_id, name, code, description, teacher, coefficient, credits, color, icon, is_favorite)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
  ).run(
    userId,
    ue1Id,
    'Analyse & Probabilités',
    'MAT-102',
    'Calcul différentiel, séries et variables aléatoires appliquées.',
    'Dr. C. Moreau',
    2,
    6,
    '#7C3AED',
    'Sigma'
  );

  db.prepare(
    `INSERT INTO subjects (user_id, teaching_unit_id, name, code, description, teacher, coefficient, credits, color, icon, is_favorite)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
  ).run(
    userId,
    ue2Id,
    'Méthodologie Scientifique',
    'MET-103',
    'Rédaction académique, recherche bibliographique et soutenance orale.',
    'Mme N. Benali',
    2,
    6,
    '#16A34A',
    'BookOpen'
  );

  const initialBlocks = [
    { id: 'b1', type: 'h2', content: 'Plan du cours — Chapitre 1' },
    {
      id: 'b2',
      type: 'paragraph',
      content: 'Bienvenue dans ton éditeur de notes SORA. Chaque modification est sauvegardée automatiquement et reste consultable hors connexion.',
    },
    {
      id: 'b3',
      type: 'bullet',
      content: 'Structurer les concepts clés avec des titres, listes et tableaux',
    },
    {
      id: 'b4',
      type: 'bullet',
      content: 'Épingler les fiches de révision prioritaires avant les examens',
    },
    {
      id: 'b5',
      type: 'code',
      language: 'pseudo',
      content: 'Fonction OrganiserSemestre(UE, Matières):\n  Pour chaque matière dans UE:\n    Centraliser(notes, documents, vidéos, liens)',
    },
  ];

  db.prepare(
    `INSERT INTO notes (user_id, subject_id, title, content_json, plain_text, category, is_pinned)
     VALUES (?, ?, ?, ?, ?, ?, 1)`
  ).run(
    userId,
    sub1Id,
    'Fiche de synthèse — Introduction',
    JSON.stringify(initialBlocks),
    'Plan du cours Chapitre 1 Bienvenue dans ton éditeur de notes SORA Structurer les concepts clés',
    'Fiche de révision'
  );

  db.prepare(`INSERT INTO folders (user_id, subject_id, name) VALUES (?, ?, ?)`).run(userId, sub1Id, 'Supports de cours');
  db.prepare(`INSERT INTO folders (user_id, subject_id, name) VALUES (?, ?, ?)`).run(userId, sub1Id, 'Travaux dirigés');

  db.prepare(
    `INSERT INTO saved_links (user_id, subject_id, title, url, description, category, domain)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    userId,
    sub1Id,
    'MDN Web Docs — Documentation technique',
    'https://developer.mozilla.org/fr/',
    'Référence complète pour la documentation web et les standards modernes.',
    'Documentation',
    'developer.mozilla.org'
  );

  db.prepare(
    `INSERT INTO videos (user_id, subject_id, title, description, source_type, url, platform, thumbnail_url, category)
     VALUES (?, ?, ?, ?, 'url', ?, 'youtube', ?, ?)`
  ).run(
    userId,
    sub1Id,
    'Méthode efficace pour structurer ses révisions universitaires',
    'Capsule méthodologique pour organiser ses fiches et ses séances de révision.',
    'https://www.youtube.com/watch?v=ukLnPbIffxE',
    'https://i.ytimg.com/vi/ukLnPbIffxE/hqdefault.jpg',
    'Méthodologie'
  );

  createNotification({
    userId,
    type: 'info',
    title: 'Bienvenue sur SORA',
    message: 'Ton espace universitaire est prêt. Commence à enrichir tes matières et installe SORA sur ton appareil.',
    linkUrl: '/app',
  });
}

seedReferenceData();
