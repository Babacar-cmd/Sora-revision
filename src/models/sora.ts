export interface AuthUser {
  id: number;
  roleId: number;
  roleSlug: 'student' | 'admin';
  roleName: string;
  firstName: string;
  lastName: string;
  email: string;
  emailVerifiedAt: string | null;
  status: 'active' | 'suspended';
  paymentStatus: 'unpaid' | 'pending' | 'paid' | 'rejected' | 'exempt';
  paidAt: string | null;
  hasPaidAccess: boolean;
  themeMode: 'light' | 'dark' | 'system';
  themeAccent: string;
  notificationPrefs: Record<string, boolean>;
  permissions: string[];
}

export interface AcademicProfile {
  id: number;
  user_id: number;
  institution_id: number | null;
  institution_name: string;
  country: string;
  study_level: string;
  field_of_study: string;
  specialty: string;
  current_academic_year: string;
  avatar_url: string;
  bio: string;
}

export interface AcademicYear {
  id: number;
  user_id: number;
  label: string;
  start_date: string;
  end_date: string;
  is_current: number;
  is_archived: number;
  created_at: string;
}

export interface Semester {
  id: number;
  user_id: number;
  academic_year_id: number;
  name: string;
  description: string;
  period_start: string;
  period_end: string;
  is_archived: number;
  created_at: string;
}

export interface TeachingUnit {
  id: number;
  user_id: number;
  semester_id: number;
  code: string;
  title: string;
  description: string;
  coefficient: number | null;
  credits: number | null;
  created_at: string;
}

export interface Subject {
  id: number;
  user_id: number;
  teaching_unit_id: number;
  name: string;
  code: string;
  description: string;
  teacher: string;
  coefficient: number | null;
  credits: number | null;
  color: string;
  icon: string;
  is_favorite: number;
  is_archived: number;
  created_at: string;
  updated_at: string;
  tu_code?: string;
  tu_title?: string;
  semester_name?: string;
  academic_year_label?: string;
  notes_count?: number;
  documents_count?: number;
  docs_count?: number;
  videos_count?: number;
  links_count?: number;
}

export type NoteBlockType =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'paragraph'
  | 'bullet'
  | 'numbered'
  | 'todo'
  | 'quote'
  | 'code'
  | 'table'
  | 'image'
  | 'link';

export interface NoteBlock {
  id: string;
  type: NoteBlockType;
  content: string;
  checked?: boolean;
  language?: string;
  rows?: string[][];
  url?: string;
  caption?: string;
}

export interface NoteItem {
  id: number;
  user_id: number;
  subject_id: number;
  title: string;
  content_json: string;
  plain_text: string;
  category: string;
  is_pinned: number;
  is_archived: number;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface NoteWithSubject extends NoteItem {
  subject_name: string;
  subject_code: string;
  subject_color: string;
  semester_name: string;
  tu_code: string;
}

export interface NoteSubjectSummary {
  id: number;
  name: string;
  code: string;
  color: string;
  semester_name: string;
}

export interface FolderItem {
  id: number;
  subject_id: number;
  name: string;
  created_at: string;
}

export interface DocumentItem {
  id: number;
  subject_id: number;
  folder_id: number | null;
  original_name: string;
  display_name: string;
  mime_type: string;
  extension: string;
  size_bytes: number;
  description: string;
  is_important: number;
  is_flagged: number;
  created_at: string;
  updated_at: string;
}

export interface VideoItem {
  id: number;
  subject_id: number;
  title: string;
  description: string;
  source_type: 'url' | 'upload';
  url: string;
  platform: string;
  thumbnail_url: string;
  category: string;
  size_bytes: number;
  created_at: string;
}

export interface SavedLinkItem {
  id: number;
  subject_id: number;
  title: string;
  url: string;
  description: string;
  category: string;
  domain: string;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  is_read: number;
  link_url: string;
  created_at: string;
}

export interface ActivityLogItem {
  id: number;
  user_id: number | null;
  actor_email: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: number | null;
  details: string;
  created_at: string;
}

export interface ApplicationSettings {
  app_name: string;
  slogan: string;
  logo_url: string;
  primary_color: string;
  accent_color: string;
  max_file_size_mb: number;
  allowed_extensions: string;
  default_quota_mb: number;
  maintenance_mode: number;
  general_announcement: string;
  terms_of_service: string;
  subscription_amount_fcfa?: number;
  payment_phone_number?: string;
}

export type PaymentProvider = 'wave' | 'orange_money';
export type PaymentRecordStatus = 'pending' | 'approved' | 'rejected';

export interface PaymentConfig {
  amountFcfa: number;
  merchantName: string;
  recipientPhone?: string;
  providers: Array<{ id: PaymentProvider; label: string }>;
}

export interface PaymentRecord {
  id: number;
  user_id: number;
  provider: PaymentProvider;
  amount_fcfa: number;
  recipient_phone?: string;
  sender_phone: string;
  payer_name: string;
  transaction_ref: string;
  status: PaymentRecordStatus;
  admin_note: string;
  reviewed_by: number | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  user_first_name?: string;
  user_last_name?: string;
  user_email?: string;
  reviewer_email?: string | null;
}
