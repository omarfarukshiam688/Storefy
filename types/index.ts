export type TenantRole = "tenant_admin" | "tenant_staff";

export interface Plan {
  id: string;
  name: string;
  description: string | null;
  price_monthly: number;
  product_limit: number;
  archived_product_limit: number;
  order_limit: number;
  storage_limit_bytes: number;
  features: Record<string, unknown>;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  subdomain: string | null;
  custom_domain: string | null;
  settings: Record<string, unknown>;
  plan_id: string;
  is_active: boolean;
  suspension_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  name: string | null;
  email: string | null;
  avatar_url: string | null;
  default_tenant_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TenantMember {
  id: string;
  tenant_id: string;
  user_id: string;
  role: TenantRole;
  is_active: boolean;
  invited_by: string | null;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TenantInvitation {
  id: string;
  tenant_id: string;
  email: string;
  role: TenantRole;
  token: string;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
}

export interface SuperAdmin {
  user_id: string;
  created_at: string;
}

export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'suspended' | 'canceled' | 'expired';

export interface Subscription {
  id: string;
  tenant_id: string;
  plan_id: string;
  status: SubscriptionStatus;
  billing_cycle_anchor: string;
  current_period_start: string;
  current_period_end: string;
  trial_start: string | null;
  trial_end: string | null;
  grace_period_end: string | null;
  canceled_at: string | null;
  cancel_at_period_end: boolean;
  suspended_at: string | null;
  ended_at: string | null;
  scheduled_plan_id: string | null;
  scheduled_plan_change_at: string | null;
  downgrade_request_id: string | null;
  created_at: string;
  updated_at: string;
}

export type PaymentPurpose = 'subscription_initial' | 'subscription_renewal' | 'subscription_upgrade' | 'subscription_downgrade' | 'manual_topup' | 'refund';

export type PaymentProvider = 'bkash' | 'sslcommerz' | 'stripe' | 'manual' | 'system';

export type BillingPaymentStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'refunded' | 'verification_required';

export type VerificationDecision = 'approved' | 'rejected';

export interface PaymentVerificationAudit {
  id: string;
  payment_id: string;
  admin_user_id: string;
  decision: VerificationDecision;
  previous_status: BillingPaymentStatus;
  new_status: BillingPaymentStatus;
  reason: string | null;
  created_at: string;
}

export interface Payment {
  id: string;
  tenant_id: string;
  subscription_id: string | null;
  purpose: PaymentPurpose;
  provider: PaymentProvider;
  amount: number;
  currency: string;
  status: BillingPaymentStatus;
  provider_transaction_id: string | null;
  idempotency_key: string;
  metadata: Record<string, unknown>;
  verified_by: string | null;
  verified_at: string | null;
  failure_reason: string | null;
  verification_notes: string | null;
  renewal_period_start: string | null;
  renewal_period_end: string | null;
  target_plan_id: string | null;
  expected_amount: number | null;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  tenant_id: string;
  name: string;
  slug: string;
  description: string | null;
  short_description: string | null;
  sku: string | null;
  price: number;
  compare_at_price: number | null;
  currency: string;
  stock_status: "in_stock" | "out_of_stock" | "preorder" | "backorder";
  is_active: boolean;
  is_archived: boolean;
  is_featured: boolean;
  metadata: Record<string, unknown>;
  category_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  tenant_id: string;
  name: string;
  slug: string;
  description: string | null;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type OrderStatus = 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled';

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export interface Order {
  id: string;
  tenant_id: string;
  order_number: string;
  customer_name: string;
  customer_email: string | null;
  phone_number: string;
  district: string;
  delivery_address: string;
  subtotal: number;
  delivery_charge: number;
  payment_method: string;
  payment_status: PaymentStatus;
  order_status: OrderStatus;
  customer_id: string | null;
  notes: string | null;
  confirmed_at: string | null;
  processing_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  tenant_id: string;
  order_id: string;
  product_id: string | null;
  product_name_snapshot: string;
  product_price: number;
  weight: number;
  quantity: number;
  item_total: number;
  created_at: string;
}

export type CustomerStatus = 'active' | 'inactive' | 'blocked';

export interface Customer {
  id: string;
  tenant_id: string;
  name: string;
  phone: string;
  email: string | null;
  address: string | null;
  district: string | null;
  notes: string | null;
  status: CustomerStatus;
  created_at: string;
  updated_at: string;
}

export type ReviewStatus = 'pending' | 'approved' | 'rejected' | 'hidden';

export interface Review {
  id: string;
  tenant_id: string;
  product_id: string;
  customer_id: string | null;
  order_id: string;
  order_item_id: string | null;
  rating: number;
  review_text: string;
  status: ReviewStatus;
  created_at: string;
  updated_at: string;
  customer_name?: string | null;
  product_name?: string | null;
}

export interface ReviewSummary {
  average_rating: number;
  total_reviews: number;
  distribution: Record<number, number>;
}

export interface ReviewFilters {
  search?: string;
  status?: 'pending' | 'approved' | 'rejected' | 'hidden' | 'all';
  sort_by?: 'created_at' | 'updated_at' | 'rating' | 'product_name';
  sort_order?: 'asc' | 'desc';
  page?: number;
  page_size?: number;
}

export interface PaginatedReviews {
  reviews: Review[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface FAQ {
  id: string;
  tenant_id: string;
  question: string;
  answer: string;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductImage {
  id: string;
  tenant_id: string;
  product_id: string;
  storage_path: string;
  url: string | null;
  display_order: number;
  is_primary: boolean;
  alt_text: string | null;
  mime_type: string;
  file_size: number;
  width: number | null;
  height: number | null;
  original_filename: string;
  crop_x: number;
  crop_y: number;
  crop_scale: number;
  crop_rotation: number;
  created_at: string;
  updated_at: string;
}

export type StorefrontSectionKey =
  | 'hero'
  | 'categories'
  | 'featured_products'
  | 'why_choose_us'
  | 'about_us'
  | 'reviews'
  | 'contact'
  | 'footer';

export interface TenantStorefrontSection {
  id: string;
  tenant_id: string;
  section_key: StorefrontSectionKey;
  is_enabled: boolean;
  display_order: number;
  config: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface HeroSectionConfig {
  heading: string;
  subheading: string;
  cta_label: string;
  cta_destination: string;
  image_path: string | null;
}

export interface BenefitsItem {
  icon: string;
  title: string;
  description: string;
}

export interface WhyChooseUsSectionConfig {
  heading: string;
  description: string;
  benefits: BenefitsItem[];
}

export interface AboutUsSectionConfig {
  heading: string;
  description: string;
  image_path: string | null;
}

export interface ReviewsSectionConfig {
  heading: string;
  description: string;
}

export interface CategoriesSectionConfig {
  heading: string;
  description: string;
}

export interface FeaturedProductsSectionConfig {
  heading: string;
  description: string;
}

export interface ContactSectionConfig {
  heading: string;
  description: string;
}

export interface FooterSectionConfig {
  description: string;
}

export interface RateLimitLog {
  id: string;
  tenant_id: string | null;
  identifier: string;
  action: string;
  created_at: string;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export type NotificationType =
  | 'order.created'
  | 'order.status_changed'
  | 'review.created'
  | 'announcement.published';

export interface Notification {
  id: string;
  tenant_id: string | null;
  recipient_user_id: string;
  type: NotificationType;
  title: string;
  message: string;
  target_type: string | null;
  target_id: string | null;
  read_at: string | null;
  created_at: string;
}

export type SearchResultType = 'product' | 'order' | 'customer' | 'review' | 'team' | 'announcement';

export interface SearchResultItem {
  id: string;
  type: SearchResultType;
  title: string;
  description: string;
  href: string;
  meta?: string;
}

export interface DocumentationSection {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  display_order: number;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface DocumentationPage {
  id: string;
  section_id: string;
  title: string;
  slug: string;
  content: string;
  excerpt: string | null;
  cover_image_path: string | null;
  display_order: number;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BlogCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  display_order: number;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export type VideoPlatform = 'youtube' | 'facebook';

export interface BlogVideo {
  id: string;
  category_id: string | null;
  title: string;
  slug: string;
  description: string | null;
  thumbnail_path: string;
  video_platform: VideoPlatform;
  video_url: string;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BlogArticle {
  id: string;
  category_id: string | null;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string;
  cover_image_path: string | null;
  author_name: string | null;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export type ChangelogEntryType = 'feature' | 'improvement' | 'bug_fix' | 'security';

export interface ChangelogRelease {
  id: string;
  version: string;
  release_date: string;
  summary: string | null;
  image_path: string | null;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ChangelogEntry {
  id: string;
  release_id: string;
  type: ChangelogEntryType;
  title: string;
  description: string | null;
  display_order: number;
  created_at: string;
  updated_at: string;
}
