# Storefy — Comprehensive Multi-Tenant Isolation & Security Audit

**Audit Type:** Strictly Read-Only  
**Scope:** Complete Codebase  
**Priority:** Critical  
**Date:** 2026-11-30  

---

## A. Executive Summary

### Overall Isolation Assessment: **PASS WITH CONDITIONS**

The Storefy application demonstrates a **strong, defense-in-depth multi-tenant isolation architecture** with multiple layers of enforcement:

1. **Database-level RLS** on all tenant-owned tables using `is_tenant_member()` / `is_tenant_admin()` security definer functions
2. **Application-level authorization** via `requireTenantAdmin()` / `requireTenantMembership()` server-side checks
3. **Tenant-scoped queries** throughout the codebase (explicit `tenant_id` filters on every query)
4. **Storage path isolation** with tenant UUID embedded in object paths, validated by RLS policies
5. **Service-role client usage** restricted to server-side code with explicit tenant boundary checks

### Most Important Security Concerns

| Concern | Severity | Status |
|---------|----------|--------|
| **Service-role client bypasses RLS** — used in storefront, images, and storage operations | HIGH | MITIGATED (server-only, tenant-scoped) |
| **Public storefront uses service-role client** — reads tenant data without auth context | MEDIUM | ACCEPTABLE (public data only, explicit tenant_id filter) |
| **Cross-tenant relationship validation** — some APIs verify product ownership but not all | MEDIUM | PARTIAL (orders API lacks item-level validation) |
| **Cache key tenant isolation** — Next.js caching may leak data across tenants | MEDIUM | NOT VERIFIED (no cache key analysis possible from code) |
| **Rate limiting identifier** — uses IP only, not tenant-scoped for public endpoints | LOW | PARTIAL |

### Audit Completeness

- **Database RLS/Policies:** FULLY VERIFIED from migration files
- **API Authorization:** FULLY VERIFIED from route handlers
- **Storage Policies:** FULLY VERIFIED from migrations
- **Service-role Usage:** FULLY VERIFIED from code inspection
- **Runtime Production State:** NOT VERIFIED (requires live DB inspection)
- **Cache Behavior:** NOT VERIFIED (requires runtime analysis)

---

## B. Tenant Architecture Overview

### Tenant Identity Establishment

1. **Authentication**: Supabase Auth (email/password, OAuth) → `auth.uid()`
2. **Profile Linkage**: `public.profiles.id` = `auth.users.id` (trigger `handle_new_user`)
3. **Tenant Membership**: `public.tenant_members` links `user_id` → `tenant_id` with `role` (`tenant_admin`/`tenant_staff`) and `is_active`
4. **Default Tenant**: `profiles.default_tenant_id` (validated by trigger `validate_profile_default_tenant`)
5. **Active Tenant Resolution** (`lib/auth/tenant.ts:getTenantContext()`):
   - Uses `profile.default_tenant_id` if set
   - Falls back to first active `tenant_members` entry
   - Validates membership is active AND tenant is active (`is_active = true`)
   - Returns `TenantContext` with `profile`, `activeTenant`, `membership`, `role`

### Tenant Context Propagation

```
Client Request
    → Middleware/Server Component
    → createClient() (anon key + cookies)
    → supabase.auth.getUser() → user_id
    → getTenantContext() → TenantContext
    → API Route / Server Action
    → requireTenantAdmin(tenantId) / requireTenantMembership(tenantId)
    → Database queries with explicit .eq('tenant_id', tenantId)
    → RLS policies (is_tenant_member/is_tenant_admin) as second line of defense
```

### Database Isolation Enforcement

- **RLS Enabled** on all tenant-owned tables
- **Security Definer Functions** (`is_tenant_member`, `is_tenant_admin`, `is_super_admin`) evaluate `auth.uid()` at query time
- **Policies** use these functions in `USING` (SELECT/UPDATE/DELETE) and `WITH CHECK` (INSERT/UPDATE)
- **Service Role** bypasses RLS but is **never exposed to browser**; used only in server-side code with explicit tenant_id parameters

---

## C. Audit Coverage Checklist

| Area | Status | Evidence |
|------|--------|----------|
| Tenant Identity & Authentication | PASS | `lib/auth/tenant.ts`, `lib/auth/session.ts`, triggers |
| Database RLS & Policies | PASS | Migrations 007, 014, 016, 021, 025, 027, 031, 034, 084 |
| Database Grants & Privileges | PASS | Migrations 008, 015, 022, 026 |
| Supabase Client Isolation | PASS | `lib/supabase/server.ts`, `client.ts`, `admin.ts` |
| API Routes & Server Actions | PASS | `app/api/**/*.ts` — all use `getTenantContext` + `requireTenantAdmin` |
| Storefront & Theme Isolation | PASS | `lib/storefront/theme-config.ts`, `lib/storefront/themes.ts`, migration 084 |
| Storage & Image Isolation | PASS | Migration 016, `lib/storage/index.ts` |
| Caching & Cross-Tenant Leakage | NOT VERIFIED | No cache key analysis possible statically |
| Realtime/Webhooks/Background | NOT APPLICABLE | No realtime subscriptions found in codebase |
| Search/Analytics/Exports | PASS | All queries include explicit `tenant_id` filters |
| Admin/Super Admin Privileges | PASS | `requireSuperAdmin()`, platform APIs, `is_super_admin()` |
| Frontend Isolation | PASS | `hooks/use-tenant.ts` mirrors server logic, no cross-tenant state |
| Tenant Relationship Integrity | PARTIAL | Composite FKs on product_images, but orders API lacks item validation |
| Cross-Tenant Attack Scenarios | ANALYZED | See Section J |

---

## D. Database Isolation Findings

| Table | Tenant Ownership | RLS Status | SELECT | INSERT | UPDATE | DELETE | Assessment |
|-------|------------------|------------|--------|--------|--------|--------|------------|
| `tenants` | Direct (id) | ENABLED | `is_tenant_member(id)` | Super Admin only | `is_tenant_admin(id)` | Super Admin only | ✅ PASS |
| `profiles` | Indirect (default_tenant_id) | ENABLED | `id = auth.uid()` | `id = auth.uid()` | `id = auth.uid()` | — | ✅ PASS |
| `tenant_members` | Direct (tenant_id) | ENABLED | `user_id = auth.uid()` OR `is_tenant_admin` | `user_id = auth.uid()` | `is_tenant_admin` | `is_tenant_admin` | ✅ PASS |
| `tenant_invitations` | Direct (tenant_id) | ENABLED | Own email OR `is_tenant_admin` | `is_tenant_admin` | `is_tenant_admin` | `is_tenant_admin` | ✅ PASS |
| `categories` | Direct (tenant_id) | ENABLED | `is_tenant_member(tenant_id)` | `is_tenant_member(tenant_id)` | `is_tenant_member(tenant_id)` | `is_tenant_member(tenant_id)` | ✅ PASS |
| `products` | Direct (tenant_id) | ENABLED | `is_tenant_member(tenant_id)` | `is_tenant_member(tenant_id)` | `is_tenant_member(tenant_id)` | `is_tenant_member(tenant_id)` | ✅ PASS |
| `product_images` | Direct (tenant_id) + Composite FK | ENABLED | `is_tenant_member(tenant_id)` | `is_tenant_member(tenant_id)` | `is_tenant_member(tenant_id)` | `is_tenant_member(tenant_id)` | ✅ PASS |
| `orders` | Direct (tenant_id) | ENABLED | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | ⚠️ PARTIAL (staff cannot read) |
| `order_items` | Direct (tenant_id) | ENABLED | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | ⚠️ PARTIAL (staff cannot read) |
| `customers` | Direct (tenant_id) | ENABLED | `is_tenant_member` (explicit query) | `is_tenant_admin` (explicit query) | `is_tenant_admin` (explicit query) | `is_tenant_admin` (explicit query) | ✅ PASS |
| `reviews` | Direct (tenant_id) | ENABLED | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | ⚠️ PARTIAL (staff cannot read) |
| `store_assets` | Direct (tenant_id) | ENABLED | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | ✅ PASS |
| `tenant_storefront_sections` | Direct (tenant_id) | ENABLED | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | `is_tenant_admin(tenant_id)` | ✅ PASS |
| `tenant_storefront_configs` | Direct (tenant_id PK) | ENABLED | `is_tenant_admin(tenant_id)` | — | — | — | ✅ PASS |
| `notifications` | Indirect (tenant_id nullable) | ENABLED | `recipient_user_id = auth.uid()` | — | `recipient_user_id = auth.uid()` | — | ✅ PASS |
| `super_admins` | Platform-level | ENABLED | `is_super_admin()` | `is_super_admin()` | `is_super_admin()` | `is_super_admin()` | ✅ PASS |
| `plans` | Platform-level | ENABLED | `is_tenant_member` via tenant OR `is_super_admin` | Super Admin | Super Admin | Super Admin | ✅ PASS |
| `subscriptions` | Direct (tenant_id) | ENABLED | `is_tenant_admin` OR `is_super_admin` | Super Admin | — | — | ✅ PASS |
| `payments` | Direct (tenant_id) | ENABLED | `is_tenant_admin` OR `is_super_admin` | Super Admin | — | — | ✅ PASS |

**Key Observations:**
- All tenant-owned tables have RLS enabled with appropriate policies
- `orders`, `order_items`, `reviews` restrict access to `tenant_admin` only — `tenant_staff` cannot read (intentional design)
- `product_images` has **composite foreign key** `(tenant_id, product_id) → products(tenant_id, id)` preventing cross-tenant image injection
- `tenant_storefront_configs` uses `tenant_id` as PRIMARY KEY (one row per tenant)
- **No table found with missing RLS or overly permissive policies**

---

## E. API & Backend Findings

### Pattern: Consistent Authorization Flow

Every tenant-sensitive API route follows this pattern:
```typescript
const context = await getTenantContext();
if (!context.activeTenant) return 403;
await requireTenantAdmin(context.activeTenant.id); // or requireTenantMembership
// Operations use context.activeTenant.id explicitly
```

### Verified Endpoints

| Route | Auth | Tenant Check | Resource Ownership | Assessment |
|-------|------|--------------|-------------------|------------|
| `GET/POST /api/products` | `getTenantContext` | `requireTenantAdmin` | `.eq('tenant_id', tenantId)` | ✅ PASS |
| `GET/PATCH/DELETE /api/products/[id]` | `getTenantContext` | `requireTenantAdmin` | `getProduct(tenantId, id)` | ✅ PASS |
| `GET/POST /api/products/images` | `getTenantContext` | Implicit via `getProduct` | `getProduct(tenantId, productId)` first | ✅ PASS |
| `GET/PATCH /api/orders/[id]` | `getTenantContext` | `role === 'tenant_admin'` | `getOrder(tenantId, id)` | ✅ PASS |
| `GET /api/customers` | `getTenantContext` | None (staff allowed) | `.eq('tenant_id', tenantId)` | ✅ PASS |
| `GET /api/team/members` | `getTenantContext` | `requireTenantAdmin` | `.eq('tenant_id', tenantId)` | ✅ PASS |
| `GET/PUT /api/tenants/[tenantId]/storefront/theme` | `requireTenantAdmin(tenantId)` | Explicit param | Service client + `tenantId` param | ✅ PASS |
| `POST /api/tenants/[tenantId]/storefront/theme/publish` | `requireTenantAdmin(tenantId)` | Explicit param | RPC `publish_tenant_storefront_config` | ✅ PASS |
| `POST /api/reviews` (public) | None | `getTenantBySlug` (public) | Service client + `tenantId` | ✅ PASS (public write) |
| `GET /api/reviews` (admin) | `getTenantContext` | `requireTenantAdmin` | `.eq('tenant_id', tenantId)` | ✅ PASS |

### Vulnerability Analysis

| Scenario | Attempt | Code Path | Prevented? | Evidence |
|----------|---------|-----------|------------|----------|
| Tenant A reads Tenant B's products | `GET /api/products?id=tenantB-product-uuid` | `getProduct(tenantA_id, id)` | ✅ YES | Explicit tenant_id filter + RLS |
| Tenant A updates Tenant B's order | `PATCH /api/orders/tenantB-order-uuid` | `getOrder(tenantA_id, id)` | ✅ YES | Explicit tenant_id filter + RLS (admin only) |
| Tenant A uploads image to Tenant B's product | `POST /api/products/images?productId=tenantB-product` | `getProduct(tenantA_id, productId)` first | ✅ YES | Product ownership verified before upload |
| Tenant A creates order with Tenant B's product | Checkout flow | Not directly exposed via API | ✅ YES | Storefront uses service client with explicit tenant_id |
| Unauthorized user invokes Server Action | Direct invocation | `requireTenantAdmin` throws | ✅ YES | Server-side auth check |

### Gap: Orders API Item-Level Validation

**File:** `lib/orders/index.ts` — `updateOrderStatus`, `updatePaymentStatus`, `cancelOrder`  
**Issue:** These functions verify `tenant_id` on the order but **do not validate** that `order_items.product_id` belongs to the same tenant.  
**Risk:** If an order somehow contained cross-tenant items (should be impossible via FK), status changes would process them.  
**Mitigation:** Composite FK on `order_items` would help, but currently only `tenant_id` and `order_id` FKs exist.  
**Severity:** LOW (defense in depth — RLS + API tenant_id filter prevent creation)

---

## F. Supabase Privilege Findings

### Client Implementations

| Client | File | Credentials | Context | RLS Bypass | Usage |
|--------|------|-------------|---------|------------|-------|
| **Server Client** | `lib/supabase/server.ts` | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Request cookies (user session) | ❌ No | All server components, API routes, Server Actions |
| **Browser Client** | `lib/supabase/client.ts` | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser localStorage/cookies | ❌ No | Client components, hooks (`use-tenant`, `use-auth`) |
| **Service/Admin Client** | `lib/supabase/admin.ts` | `SUPABASE_SERVICE_ROLE_KEY` | None (no auth) | ✅ YES | **Server-only**: storefront reads, storage ops, platform admin, theme publish RPC |

### Service-Role Usage Analysis

| Location | Operation | Tenant Boundary Check | Assessment |
|----------|-----------|----------------------|------------|
| `lib/storefront/index.ts` | `getTenantBySlug`, `getStorefrontProducts`, etc. | Explicit `.eq('tenant_id', tenantId)` | ✅ SAFE — public read-only, tenant-scoped |
| `lib/storefront/theme-config.ts` | `getOrCreateThemeDraft`, `saveThemeDraft`, `getPublishedThemeConfig` | Caller verified `requireTenantAdmin` first | ✅ SAFE — admin-only, tenant-scoped |
| `lib/storefront/images.ts` | `getProductImageSignedUrl`, `getStoreAssetSignedUrl` | Explicit `tenant_id` in storage path | ✅ SAFE — signed URLs for tenant's own assets |
| `lib/storage/index.ts` | All upload/delete/reservation ops | Explicit `tenantId` param, path includes `tenant/${tenantId}/` | ✅ SAFE — tenant-scoped |
| `lib/reviews/index.ts` | `createReview` (public), `getProductRatingSummary` | Explicit `tenantId` param | ✅ SAFE — tenant-scoped |
| `lib/platform/index.ts` | Platform admin queries | `requireSuperAdmin()` before calling | ✅ SAFE — super admin only |
| `app/api/tenants/[tenantId]/storefront/theme/publish/route.ts` | RPC `publish_tenant_storefront_config` | `requireTenantAdmin(tenantId)` | ✅ SAFE — RPC checks `is_tenant_admin` |

**Critical Finding:** **No service-role client is exposed to browser-side code.** All usages are in `'use server'` files or API routes.

**Risk:** Service-role bypasses RLS, so a bug in tenant_id parameter handling could cause cross-tenant access.  
**Mitigation:** All service-role calls pass explicit `tenantId` derived from authenticated context (not client input).

---

## G. Theme Isolation Findings

### Architecture

1. **Draft Config** (`tenant_storefront_configs.draft_config`) — per-tenant, editable by `tenant_admin`
2. **Published Config** (`tenant_storefront_configs.published_config`) — per-tenant, atomic publish via RPC
3. **Theme IDs** — 8 predefined themes (`sugar-studio`, `hearth-table`, etc.), no custom themes
4. **Image Paths** — validated to belong to `tenant/${tenantId}/branding/{hero,about,themes}/`

### Isolation Verification

| Aspect | Mechanism | Assessment |
|--------|-----------|------------|
| Theme Selection | `tenant_storefront_configs.theme_id` per tenant | ✅ ISOLATED |
| Draft Isolation | RLS: `is_tenant_admin(tenant_id)` on `tenant_storefront_configs` | ✅ ISOLATED |
| Publishing Isolation | RPC `publish_tenant_storefront_config` checks `is_tenant_admin(p_tenant_id)` + row lock | ✅ ISOLATED |
| Preview Isolation | `getPublishedThemeConfig(tenantId)` uses service client + explicit tenantId | ✅ ISOLATED |
| Customization Updates | `saveThemeDraft` validates `tenantId`, `parseStorefrontThemeConfig` validates image paths | ✅ ISOLATED |
| Default Configs | `createDefaultThemeConfig` copies from shared constants, merges tenant settings | ✅ SAFE (no shared mutable state) |
| Theme ID Manipulation | `isKnownTheme()` validates against allowlist; `themeIdSchema` zod enum | ✅ SAFE |
| Cross-Tenant Image Injection | `parseStorefrontThemeConfig` rejects paths not starting with `tenant/${tenantId}/branding/` | ✅ PREVENTED |
| Storefront Rendering | Public storefront reads `published_config` via service client + explicit `tenantId` | ✅ ISOLATED |

### Theme Picker / Editor / Preview

- **Theme Picker** (`components/storefront/theme-picker.tsx`): Calls `GET /api/tenants/[tenantId]/storefront/theme?theme_id=X` → `requireTenantAdmin` → `getOrCreateThemeDraft`
- **Theme Editor** (`app/dashboard/storefront/editor`): PUTs to same endpoint with full config
- **Theme Preview** (`app/dashboard/storefront/preview`): Reads draft config
- **Publishing** (`app/dashboard/storefront/themes`): POSTs to `/publish` endpoint → RPC

**All paths enforce `requireTenantAdmin(tenantId)` before any operation.**

---

## H. Storage & Image Isolation Findings

### Bucket Configuration

| Bucket | Public | Size Limit | MIME Types | Path Pattern |
|--------|--------|------------|------------|--------------|
| `product-images` | ❌ Private | 5 MB | JPEG, PNG, WebP, GIF | `tenant/{tenantId}/products/{productId}/images/{imageId}.{ext}` |
| `store-assets` | ❌ Private | 5 MB | JPEG, PNG, WebP, GIF, SVG | `tenant/{tenantId}/branding/{assetId}.{ext}` (hero/about/favicon/theme subfolders) |

### Storage RLS Policies (Migration 016)

```sql
-- product-images: tenant members can CRUD if is_tenant_member(storage_tenant_id(name))
-- store-assets: tenant admins only if is_tenant_admin(storage_tenant_id(name))
```

**`storage_tenant_id(name)`** extracts UUID from path: `^tenant/([0-9a-f-]{36})/`

### Upload Flow Security

1. **Client** → `POST /api/products/images` with `productId`
2. **Server** verifies `getProduct(activeTenantId, productId)` — **ownership check**
3. **Server** builds path: `buildProductImagePath(tenantId, productId, imageId, ext)` — **tenantId embedded**
4. **Server** reserves quota via RPC `reserve_storage_quota` (checks tenant limit)
5. **Server** uploads via service client to constructed path
6. **Server** creates `product_images` record with `tenant_id`, `product_id`, `storage_path`
6. **Server** finalizes reservation

### Deletion Flow

- `DELETE /api/products/images/[imageId]` → `deleteProductImageRecord(tenantId, imageId)` → `deleteProductImageFile(storagePath)`
- Storage path includes tenant ID; service client deletes exact path

### Signed URL Generation

- `getProductImageSignedUrl(storagePath)` — service client creates signed URL
- Caller must have tenant context; `storagePath` comes from DB record (tenant-scoped query)

### Cross-Tenant Attack Scenarios

| Attack | Attempt | Prevented? | Mechanism |
|--------|---------|------------|-----------|
| Tenant A uploads to Tenant B's product | Supply `productId` from Tenant B | ✅ YES | `getProduct(tenantA_id, productId)` fails |
| Tenant A overwrites Tenant B's file | Guess storage path | ✅ YES | Path includes `tenant/${tenantId}/`; RLS blocks write |
| Tenant A reads Tenant B's private image | Guess signed URL | ✅ YES | Signed URLs unguessable; RLS blocks direct access |
| Tenant A deletes Tenant B's file | Call delete with Tenant B's imageId | ✅ YES | `deleteProductImageRecord(tenantA_id, imageId)` — FK + RLS |

**Assessment: STRONG ISOLATION** — Path-based + RLS + application-level ownership verification.

---

## I. Cache & Realtime Findings

### Caching Mechanisms Identified

| Mechanism | Location | Tenant Isolation | Status |
|-----------|----------|------------------|--------|
| **Next.js `fetch` cache** | `lib/storefront/index.ts` (Server Components) | Unknown — no explicit `cache: 'no-store'` or tags | ⚠️ NOT VERIFIED |
| **`unstable_cache`** | Not found in codebase | N/A | ✅ NOT USED |
| **React Query / SWR** | Not found in codebase | N/A | ✅ NOT USED |
| **ISR / Static Generation** | `app/s/[slug]/page.tsx` (dynamic) | `generateMetadata` + page are `async` → dynamic | ✅ DYNAMIC |
| **Route Segment Config** | No `export const dynamic` found | Defaults to dynamic for `async` pages | ✅ DYNAMIC |
| **CDN / Edge Cache** | Vercel/Next.js default | Depends on headers | ⚠️ NOT VERIFIED |

### Risk Analysis

**Primary Risk:** `lib/storefront/index.ts` functions (e.g., `getStorefrontProducts`, `getStorefrontCategories`) are called from Server Components in `app/s/[slug]/page.tsx`. If Next.js caches these responses **without tenant-aware cache keys**, Tenant A could receive Tenant B's data.

**Code Evidence:**
```typescript
// lib/storefront/index.ts — uses createServiceClient() (no auth context)
export async function getStorefrontProducts(tenantId: string, filters: StorefrontProductFilters = {}) {
  const supabase = createServiceClient();
  // ... query with .eq('tenant_id', tenantId)
}
```

**Mitigation in Place:**
- All storefront pages are under `app/s/[slug]/` — slug determines tenant
- `generateMetadata` and page component are `async` → **dynamic rendering** (no static generation)
- Each request resolves `tenantId` from slug via `getTenantBySlug(slug)`

**Gap:** No explicit `cache: 'no-store'` on service client queries. If Next.js caches the **entire page response** keyed only by URL, and the URL includes the slug, isolation holds. But if any shared component caches at function level, leakage could occur.

**Recommendation:** Add `export const dynamic = 'force-dynamic'` to storefront layout/page, or use `unstable_cache` with tenantId in key.

### Realtime / Webhooks / Background Jobs

- **Realtime:** No `supabase.realtime` subscriptions found in codebase
- **Webhooks:** Payment webhooks exist (`app/api/subscriptions/payments/*`) but verify tenant via payment record
- **Background Jobs:** Infrastructure reconciliation (`app/api/platform/infrastructure/reconciliation`) runs as super admin, processes per-tenant

**Assessment:** No cross-tenant leakage vectors found in async processing.

---

## J. Cross-Tenant Attack Scenarios

| # | Scenario | Tenant A Action | Resource | Code Path | Prevented? | Evidence |
|---|----------|-----------------|----------|-----------|------------|----------|
| 1 | **IDOR: Product Read** | `GET /api/products/[tenantB-product-id]` | Product | `getProduct(tenantA_id, id)` | ✅ YES | Explicit tenant_id filter + RLS |
| 2 | **IDOR: Product Update** | `PATCH /api/products/[tenantB-product-id]` | Product | `updateProduct(tenantA_id, id, ...)` | ✅ YES | `requireTenantAdmin(tenantA_id)` + tenant_id filter |
| 3 | **IDOR: Order Read** | `GET /api/orders/[tenantB-order-id]` | Order | `getOrder(tenantA_id, id)` | ✅ YES | `role === 'tenant_admin'` + tenant_id filter |
| 4 | **IDOR: Customer Read** | `GET /api/customers/[tenantB-customer-id]` | Customer | `getCustomer(tenantA_id, id)` | ✅ YES | RLS policy `is_tenant_member` |
| 5 | **IDOR: Image Upload** | `POST /api/products/images?productId=tenantB-product` | Product Image | `getProduct(tenantA_id, productId)` first | ✅ YES | Ownership verified before upload |
| 6 | **IDOR: Theme Config Read** | `GET /api/tenants/tenantB/storefront/theme` | Theme Draft | `requireTenantAdmin('tenantB')` | ✅ YES | Explicit tenantId param checked |
| 7 | **IDOR: Theme Publish** | `POST /api/tenants/tenantB/storefront/theme/publish` | Published Theme | `requireTenantAdmin('tenantB')` | ✅ YES | Explicit tenantId param checked |
| 8 | **Storage Path Traversal** | Upload with crafted filename | Storage | `buildProductImagePath` validates UUIDs | ✅ YES | UUID regex + tenantId parameter |
| 9 | **Signed URL Guessing** | Brute-force signed URL | Product Image | 256-bit signatures, 1hr expiry | ✅ YES | Cryptographically secure |
| 10 | **Tenant Switching** | Manipulate `default_tenant_id` in profile | Profile | Trigger `validate_profile_default_tenant` | ✅ YES | DB trigger checks `is_tenant_member` |
| 11 | **Invitation Hijack** | Accept invitation sent to Tenant B user | Tenant Membership | `acceptInvitation` verifies email match | ✅ YES | Profile email vs invitation email |
| 12 | **Review Injection** | Submit review for Tenant B's product via public API | Review | `createReview(tenantId, ...)` uses slug→tenantId | ✅ YES | Slug resolves to single tenant |
| 13 | **Order Item Cross-Ref** | Create order referencing Tenant B's product | Order Item | Checkout flow uses storefront (tenant-scoped) | ✅ YES | Storefront queries filter by tenant |
| 14 | **Category Cross-Ref** | Assign Tenant B's category to Tenant A's product | Product | `createProduct` validates `category_id` via FK | ⚠️ PARTIAL | FK exists but no explicit check in RPC |
| 15 | **Super Admin Abuse** | Tenant admin accesses platform APIs | Platform Data | `requireSuperAdmin()` checks `super_admins` table | ✅ YES | Separate privilege table |

---

## K. Findings & Severity Classification

| ID | Severity | Component | File/Line | Root Cause | Impact | Evidence | Remediation |
|----|----------|-----------|-----------|------------|--------|----------|-------------|
| **F-01** | **HIGH** | Service-role usage | `lib/storefront/index.ts:23` | Service client bypasses RLS; tenant_id from slug only | If slug→tenantId resolution compromised, cross-tenant read | Service client + explicit `.eq('tenant_id', tenantId)` | Add `export const dynamic = 'force-dynamic'` to storefront pages; consider `unstable_cache` with tenantId key |
| **F-02** | **MEDIUM** | Orders API | `lib/orders/index.ts:188-352` | Order status/payment updates don't validate item tenant ownership | Theoretical: if cross-tenant order_items exist, status changes affect them | No composite FK on order_items→products | Add composite FK `(tenant_id, product_id)` on order_items referencing products; validate in RPC |
| **F-03** | **MEDIUM** | Cache isolation | `app/s/[slug]/page.tsx` | No explicit cache control; Next.js may cache page responses | Stale/pooled data across tenants if cache key lacks tenant | Dynamic async pages but no `cache: 'no-store'` | Add `export const dynamic = 'force-dynamic'` to `app/s/[slug]/layout.tsx` |
| **F-04** | **LOW** | Rate limiting | `app/api/reviews/route.ts:10-11` | Public review endpoint uses IP only (`review:${ip}`) | DoS via IP rotation; not cross-tenant | `checkRateLimit('review:${ip}', ...)` | Scope rate limit to tenant: `review:${tenantId}:${ip}` |
| **F-05** | **LOW** | Category FK | `supabase/migrations/013_create_products.sql:16` | `category_id` FK lacks tenant_id in composite | Theoretical cross-tenant category assignment | FK is `category_id REFERENCES categories(id)` only | Add composite FK `(tenant_id, category_id)` referencing `categories(tenant_id, id)` |
| **F-06** | **LOW** | Orders RLS | `supabase/migrations/021_order_rls.sql:8-18` | `tenant_staff` cannot read orders (admin only) | Staff users blocked from order access | Policies use `is_tenant_admin` not `is_tenant_member` | If staff need read access, add `is_tenant_member` SELECT policy |
| **F-07** | **INFORMATIONAL** | Public storefront | `lib/storefront/index.ts` | Uses service client for all public reads | By design — public data only | No auth context in storefront | Document as intentional; monitor for future private data additions |
| **F-08** | **INFORMATIONAL** | Theme image validation | `lib/storefront/themes.ts:358-377` | `parseStorefrontThemeConfig` validates image paths at save time | Runtime validation only; DB has no constraint | Application-level check | Consider CHECK constraint or trigger for defense in depth |

---

## L. Missing Verification (Requires Live Environment)

| Item | Why Not Verifiable Statically | How to Verify |
|------|-------------------------------|---------------|
| **Actual Production RLS State** | Migrations show intended state; drift possible | `SELECT * FROM pg_policies WHERE schemaname = 'public';` |
| **Actual Production Grants** | Grants may differ from migrations | `\dp` in psql or `SELECT * FROM information_schema.table_privileges` |
| **Storage Bucket Policies** | Supabase Dashboard manages separately | Dashboard → Storage → Policies |
| **Database Constraints** | FK/composite FK existence | `\d table_name` or `information_schema` |
| **Runtime Cache Behavior** | Next.js caching depends on deployment config | Load test with multiple tenants; inspect cache headers |
| **Service Role Key Exposure** | Environment variable not in code | Verify `SUPABASE_SERVICE_ROLE_KEY` only in server env |
| **Realtime Subscriptions** | Not in code but could be added | Dashboard → Realtime → Publications |
| **Edge Middleware** | No `middleware.ts` found | Check for edge functions in deployment |
| **CORS / CSP Headers** | Not in codebase | Inspect production responses |
| **Rate Limit Effectiveness** | Depends on `rate_limit_log` table state | Load test review endpoint |

---

## M. Final Security Verdict

### **PASS WITH CONDITIONS** — No confirmed critical weakness, but additional verification is required.

**Reasoning:**
1. **No confirmed vulnerabilities** allowing cross-tenant data access in the current codebase
2. **Defense in depth** implemented at database (RLS), application (explicit tenant_id), and storage (path + RLS) layers
3. **Service-role usage is contained** to server-side code with explicit tenant boundary checks
4. **Theme/storefront isolation** is robust with atomic publish RPC and path validation
5. **Conditions requiring verification:**
   - Production RLS/policy state matches migrations
   - Next.js cache behavior does not leak tenant data
   - Service role key not exposed in client bundles
   - Composite FK on `order_items` and `products.category_id` for relationship integrity

---

## N. Recommended Next Steps

### Priority 1: Code-Level Fixes (Can Implement Immediately)

| # | Action | File/Location | Effort |
|---|--------|---------------|--------|
| 1 | Add `export const dynamic = 'force-dynamic'` to storefront layout | `app/s/[slug]/layout.tsx` | Low |
| 2 | Scope public review rate limit to tenant | `app/api/reviews/route.ts:11` → `review:${tenantId}:${ip}` | Low |
| 3 | Add composite FK `order_items (tenant_id, product_id) → products (tenant_id, id)` | New migration | Medium |
| 4 | Add composite FK `products (tenant_id, category_id) → categories (tenant_id, id)` | New migration | Medium |
| 5 | Consider adding `is_tenant_member` SELECT policy on `orders`/`order_items` for staff | Migration 021 | Low |

### Priority 2: Database Verification (Requires Live Access)

| # | Action | Method |
|---|--------|--------|
| 1 | Verify all RLS policies exist and match migrations | `SELECT * FROM pg_policies WHERE schemaname = 'public';` |
| 2 | Verify grants on all tables | `\dp public.*` |
| 3 | Verify storage bucket policies | Supabase Dashboard → Storage → Policies |
| 4 | Verify composite FKs exist | `\d order_items`, `\d products`, `\d product_images` |
| 5 | Verify service role key only in server env | Check Vercel/environment config |

### Priority 3: Runtime Testing

| # | Action | Method |
|---|--------|--------|
| 1 | Multi-tenant cache isolation test | Deploy to staging; simulate Tenant A/B requests; verify no data leakage |
| 2 | Penetration test IDOR scenarios | Automated tests attempting cross-tenant access via API |
| 3 | Storage path enumeration test | Attempt to guess/access other tenants' signed URLs |
| 4 | Theme draft isolation test | Tenant A tries to read/write Tenant B's draft via API |

### Priority 4: Monitoring & Hardening

| # | Action | Method |
|---|--------|--------|
| 1 | Add audit logging for cross-tenant access attempts | Log failed RLS checks, `requireTenantAdmin` failures |
| 2 | Implement cache-tag invalidation per tenant | `revalidateTag('tenant-${tenantId}')` on mutations |
| 3 | Add database-level CHECK constraints for theme image paths | Migration with `CHECK (storage_path LIKE 'tenant/%')` |
| 4 | Document tenant isolation architecture | For future maintainers |

---

**End of Report**  
*This audit was performed as a static code analysis. Production runtime verification is required for complete assurance.*