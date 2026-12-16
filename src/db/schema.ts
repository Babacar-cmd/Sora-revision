import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  roleSlug: text('role_slug').notNull().default('student'),
  roleName: text('role_name').notNull().default('Étudiant'),
  firstName: text('first_name').notNull().default('Utilisateur'),
  lastName: text('last_name').notNull().default('SORA'),
  email: text('email').notNull().unique(),
  emailVerifiedAt: timestamp('email_verified_at'),
  status: text('status').notNull().default('active'),
  paymentStatus: text('payment_status').notNull().default('unpaid'),
  paidAt: timestamp('paid_at'),
  hasPaidAccess: boolean('has_paid_access').notNull().default(false),
  themeMode: text('theme_mode').notNull().default('light'),
  themeAccent: text('theme_accent').notNull().default('electric-blue'),
  notificationPrefs: jsonb('notification_prefs')
    .$type<Record<string, boolean>>()
    .notNull()
    .default({
      notes: true,
      documents: true,
      videos: true,
      admin: true,
      reminders: true,
    }),
  storageQuotaMb: integer('storage_quota_mb').notNull().default(500),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const academicProfiles = pgTable('academic_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  institutionName: text('institution_name').notNull().default(''),
  country: text('country').notNull().default('Sénégal'),
  studyLevel: text('study_level').notNull().default(''),
  fieldOfStudy: text('field_of_study').notNull().default(''),
  specialty: text('specialty').notNull().default(''),
  currentAcademicYear: text('current_academic_year').notNull().default('2026-2027'),
  avatarUrl: text('avatar_url').notNull().default(''),
  bio: text('bio').notNull().default(''),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const appSettings = pgTable('app_settings', {
  id: integer('id').primaryKey().default(1),
  appName: text('app_name').notNull().default('SORA'),
  slogan: text('slogan').notNull().default('Organise tes études, construis ta réussite.'),
  logoUrl: text('logo_url').notNull().default('/icon.svg'),
  primaryColor: text('primary_color').notNull().default('#0B162C'),
  accentColor: text('accent_color').notNull().default('#2563EB'),
  maxFileSizeMb: integer('max_file_size_mb').notNull().default(25),
  allowedExtensions: text('allowed_extensions')
    .notNull()
    .default('pdf,doc,docx,xls,xlsx,ppt,pptx,txt,png,jpg,jpeg,webp,gif,zip,mp4,webm'),
  defaultQuotaMb: integer('default_quota_mb').notNull().default(500),
  maintenanceMode: integer('maintenance_mode').notNull().default(0),
  generalAnnouncement: text('general_announcement').notNull().default(''),
  termsOfService: text('terms_of_service')
    .notNull()
    .default(
      'SORA respecte la confidentialité stricte des données académiques personnelles de chaque étudiant. Les notes privées et documents personnels appartiennent exclusivement à leur auteur.'
    ),
  subscriptionAmountFcfa: integer('subscription_amount_fcfa').notNull().default(15000),
  merchantName: text('merchant_name').notNull().default('SORA · Compte Marchand'),
  paymentPhoneNumber: text('payment_phone_number').notNull().default('+221 78 454 47 15'),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull().default('wave'),
  amountFcfa: integer('amount_fcfa').notNull().default(15000),
  senderPhone: text('sender_phone').notNull(),
  payerName: text('payer_name').notNull().default(''),
  transactionRef: text('transaction_ref').notNull(),
  status: text('status').notNull().default('pending'),
  adminNote: text('admin_note').notNull().default(''),
  reviewedBy: integer('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const academicYears = pgTable('academic_years', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  startDate: text('start_date').notNull().default(''),
  endDate: text('end_date').notNull().default(''),
  isCurrent: integer('is_current').notNull().default(0),
  isArchived: integer('is_archived').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const semesters = pgTable('semesters', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  academicYearId: integer('academic_year_id')
    .notNull()
    .references(() => academicYears.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  periodStart: text('period_start').notNull().default(''),
  periodEnd: text('period_end').notNull().default(''),
  isArchived: integer('is_archived').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const teachingUnits = pgTable('teaching_units', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  semesterId: integer('semester_id')
    .notNull()
    .references(() => semesters.id, { onDelete: 'cascade' }),
  code: text('code').notNull().default(''),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  coefficient: doublePrecision('coefficient').notNull().default(0),
  credits: doublePrecision('credits').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  teachingUnitId: integer('teaching_unit_id')
    .notNull()
    .references(() => teachingUnits.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  code: text('code').notNull().default(''),
  description: text('description').notNull().default(''),
  teacher: text('teacher').notNull().default(''),
  coefficient: doublePrecision('coefficient').notNull().default(0),
  credits: doublePrecision('credits').notNull().default(0),
  color: text('color').notNull().default('#2563EB'),
  icon: text('icon').notNull().default('book'),
  isFavorite: integer('is_favorite').notNull().default(0),
  isArchived: integer('is_archived').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const notes = pgTable('notes', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  subjectId: integer('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  title: text('title').notNull().default('Nouvelle note'),
  contentJson: text('content_json').notNull().default('[]'),
  plainText: text('plain_text').notNull().default(''),
  category: text('category').notNull().default('Cours'),
  isPinned: integer('is_pinned').notNull().default(0),
  isArchived: integer('is_archived').notNull().default(0),
  version: integer('version').notNull().default(1),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const folders = pgTable('folders', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  subjectId: integer('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const documents = pgTable('documents', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  subjectId: integer('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  folderId: integer('folder_id').references(() => folders.id, { onDelete: 'set null' }),
  originalName: text('original_name').notNull(),
  displayName: text('display_name').notNull(),
  storageFilename: text('storage_filename').notNull().default(''),
  mimeType: text('mime_type').notNull().default('application/octet-stream'),
  extension: text('extension').notNull().default(''),
  sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
  description: text('description').notNull().default(''),
  isImportant: integer('is_important').notNull().default(0),
  isFlagged: integer('is_flagged').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const videos = pgTable('videos', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  subjectId: integer('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  sourceType: text('source_type').notNull().default('url'),
  url: text('url').notNull().default(''),
  storageFilename: text('storage_filename').notNull().default(''),
  mimeType: text('mime_type').notNull().default(''),
  platform: text('platform').notNull().default('Lien vidéo'),
  thumbnailUrl: text('thumbnail_url').notNull().default(''),
  category: text('category').notNull().default('Cours'),
  sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const savedLinks = pgTable('saved_links', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  subjectId: integer('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  url: text('url').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('Ressource'),
  domain: text('domain').notNull().default(''),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull().default('info'),
  title: text('title').notNull(),
  message: text('message').notNull().default(''),
  isRead: integer('is_read').notNull().default(0),
  linkUrl: text('link_url').notNull().default(''),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  actorEmail: text('actor_email').notNull().default(''),
  actorRole: text('actor_role').notNull().default('student'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull().default(''),
  entityId: integer('entity_id'),
  details: text('details').notNull().default(''),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(academicProfiles, {
    fields: [users.id],
    references: [academicProfiles.userId],
  }),
  payments: many(payments),
  academicYears: many(academicYears),
  notifications: many(notifications),
}));

export const academicProfilesRelations = relations(academicProfiles, ({ one }) => ({
  user: one(users, {
    fields: [academicProfiles.userId],
    references: [users.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  user: one(users, {
    fields: [payments.userId],
    references: [users.id],
  }),
}));
