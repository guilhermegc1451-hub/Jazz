export type WorkspaceId = 'madeireira' | 'personal';

export interface BaseRow {
  id: string;
  workspace_id: WorkspaceId;
  created_at: string;
  updated_at: string;
}

/* ---------- Madeireira Ideal (marketing) ---------- */

export const PUBLICATION_STATUSES = ['planejado', 'publicado', 'arquivado'] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

export const PUBLICATION_FORMATS = ['feed', 'reels', 'story', 'carrossel'] as const;
export type PublicationFormat = (typeof PUBLICATION_FORMATS)[number];

export interface Publication extends BaseRow {
  title: string;
  caption: string;
  category: string;
  status: PublicationStatus;
  /** Local wall-clock time, "YYYY-MM-DDTHH:mm" */
  scheduled_at: string;
  media_path: string | null;
  media_width: number | null;
  media_height: number | null;
  /** Absent on rows from a database that has not run the phase 1 migration. */
  format?: PublicationFormat;
}

export interface Story extends BaseRow {
  /** "YYYY-MM-DD" */
  story_date: string;
  position: number;
  media_path: string;
  media_width: number | null;
  media_height: number | null;
  note: string;
}

export const MEDIA_CATEGORIES = ['posts', 'stories', 'banners', 'campanhas', 'produtos', 'referencias', 'outros'] as const;
export type MediaCategory = (typeof MEDIA_CATEGORIES)[number];

export interface MediaItem extends BaseRow {
  name: string;
  category: MediaCategory;
  path: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  tags: string;
}

export const IDEA_STATUSES = ['ideia', 'producao', 'aprovacao', 'pronto', 'publicado'] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];
export const IDEA_PRIORITIES = ['baixa', 'media', 'alta'] as const;
export type IdeaPriority = (typeof IDEA_PRIORITIES)[number];
export const IDEA_FORMATS = ['post', 'carrossel', 'story', 'reels', 'banner', 'campanha'] as const;
export type IdeaFormat = (typeof IDEA_FORMATS)[number];

export interface Idea extends BaseRow {
  title: string;
  description: string;
  priority: IdeaPriority;
  format: IdeaFormat;
  status: IdeaStatus;
  progress: number;
  due_date: string | null;
}

export interface CalendarNote extends BaseRow {
  note_date: string;
  title: string;
  description: string;
}

export interface InstagramProfile extends BaseRow {
  username: string;
  display_name: string;
  category_label: string;
  bio: string;
  link: string;
  avatar_path: string | null;
  /** Free text exactly as shown on Instagram (e.g. "1.234"); never computed. */
  followers_label: string;
  following_label: string;
  /** Planned-profile ordering (publication ids). Preview-only; never touches publications. */
  planned_order: string[];
  /** Images uploaded only to simulate the grid. Not publications. */
  preview_items: PreviewItem[];
}

export interface PreviewItem {
  id: string;
  media_path: string;
  media_width: number | null;
  media_height: number | null;
  added_at: string;
}

/* ---------- Pessoal / Jazzbit (business) ---------- */

export interface Customer extends BaseRow {
  company: string;
  contact_name: string;
  email: string;
  phone: string;
  document: string;
  city: string;
  notes: string;
}

export interface WebsiteProduct extends BaseRow {
  name: string;
  category: string;
  description: string;
  /** cents */
  price: number;
  promo_price: number | null;
  delivery_days: number | null;
  cover_path: string | null;
  features: string[];
  active: boolean;
}

export const PRICING_CATEGORIES = [
  'Landing Pages',
  'Sites Institucionais',
  'Lojas Virtuais',
  'Sites Personalizados',
  'Manutenção',
  'Serviços Adicionais',
] as const;

export interface PricingExtra {
  label: string;
  /** cents */
  value: number;
}

export interface PricingEntry extends BaseRow {
  category: string;
  service: string;
  description: string;
  price: number;
  promo_price: number | null;
  maintenance_fee: number | null;
  extras: PricingExtra[];
}

export const SALE_STATUSES = ['negociacao', 'fechada', 'aguardando', 'pago', 'cancelada'] as const;
export type SaleStatus = (typeof SALE_STATUSES)[number];
export const PAYMENT_METHODS = ['pix', 'dinheiro', 'transferencia', 'cartao', 'outro'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface Sale extends BaseRow {
  customer_id: string | null;
  /** Snapshot of the company name at the time of sale */
  company: string;
  contact_name: string;
  product_id: string | null;
  /** Snapshot of the product name; the price is preserved in amount */
  product_name: string;
  /** cents — historical price, never recalculated from the catalog */
  amount: number;
  sale_date: string;
  payment_method: PaymentMethod;
  status: SaleStatus;
  notes: string;
}

export interface Payment extends BaseRow {
  sale_id: string;
  amount: number;
  paid_at: string;
  method: PaymentMethod;
  notes: string;
}

export const PROJECT_STATUSES = ['novo', 'aguardando_info', 'desenvolvimento', 'revisao', 'aprovacao', 'concluido', 'entregue'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export interface Project extends BaseRow {
  name: string;
  customer_id: string | null;
  sale_id: string | null;
  website_type: string;
  value: number;
  start_date: string | null;
  deadline: string | null;
  status: ProjectStatus;
  preview_url: string;
  published_url: string;
  notes: string;
  delivered_at: string | null;
}

export interface Expense extends BaseRow {
  description: string;
  category: string;
  amount: number;
  expense_date: string;
  notes: string;
}

export const LEAD_STAGES = ['prospeccao', 'whatsapp', 'proposta', 'fechado', 'perdido'] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export interface Lead extends BaseRow {
  name: string;
  company: string;
  phone: string;
  source: string;
  product_id: string | null;
  /** cents */
  value: number;
  notes: string;
  stage: LeadStage;
  /** order inside the column */
  position: number;
  stage_changed_at: string;
  customer_id: string | null;
  sale_id: string | null;
  closed_at: string | null;
  /** Fase 3 */
  city?: string;
  /** yyyy-mm-dd — when to call this lead again (Fase 3) */
  next_contact?: string | null;
  /** OpenStreetMap reference (node/123) when the lead came from the Radar (Fase 3) */
  osm_ref?: string;
}

/** One row per workspace; free-form settings (Fase 3). */
export interface WorkspaceSettings extends BaseRow {
  data: Record<string, unknown>;
}

/** A business found by the Radar (OpenStreetMap). */
export interface Prospect {
  osm: string;
  name: string;
  cat: string;
  phone: string;
  addr: string;
  city: string;
  site: boolean;
  insta: boolean;
  hours: boolean;
  lat: number | null;
  lng: number | null;
  score: number;
}

/** A Radar search kept so its results can be reopened (Fase 3). */
export interface ProspectSearch extends BaseRow {
  label: string;
  country: string;
  segment: string;
  results: Prospect[];
}

export interface TableMap {
  marketing_publications: Publication;
  marketing_stories: Story;
  marketing_media: MediaItem;
  marketing_ideas: Idea;
  marketing_calendar: CalendarNote;
  instagram_profiles: InstagramProfile;
  customers: Customer;
  website_products: WebsiteProduct;
  pricing_entries: PricingEntry;
  sales: Sale;
  payments: Payment;
  projects: Project;
  expenses: Expense;
  leads: Lead;
  workspace_settings: WorkspaceSettings;
  prospect_searches: ProspectSearch;
}
export type TableName = keyof TableMap;

export const WORKSPACE_TABLES: Record<WorkspaceId, TableName[]> = {
  madeireira: [
    'marketing_publications',
    'marketing_stories',
    'marketing_media',
    'marketing_ideas',
    'marketing_calendar',
    'instagram_profiles',
    'workspace_settings',
  ],
  personal: ['customers', 'website_products', 'pricing_entries', 'sales', 'payments', 'projects', 'expenses', 'leads', 'workspace_settings', 'prospect_searches'],
};

export type NewRow<T extends BaseRow> = Omit<T, keyof BaseRow>;
