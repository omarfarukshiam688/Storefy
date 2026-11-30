# Storefy Project Status Audit Report

**Project:** Storefy — Multi-tenant SaaS e-commerce platform  
**Stack:** Next.js 16, React 19, TypeScript, Tailwind v4, shadcn/ui + Radix, Supabase (Auth/Storage/PostgreSQL + RLS), pnpm  
**Audit Type:** Evidence-based architectural / security / production-readiness audit  
**Scope:** Read-only inspection (no code, migrations, env vars, or dependency changes)  
**Date:** 2026-11-07  
**Working Dir:** `C:\Users\Lenovo\Documents\Project\Storefy`

---

## Executive Summary

Storefy is a fully built-out, multi-tenant e-commerce SaaS with a complete feature surface: tenant onboarding, product catalog (with images), cart, checkout, orders, customers, reviews, team/invitations, analytics, announcements, notifications (email/in-app/telegram), rate limiting, storage-based resource usage, and platform super-admin controls. The codebase is clean, well-structured, uses zod validation throughout, separates Supabase server/client/admin clients, and applies RLS consistently.

However, **production readiness is currently blocked by confirmed defects** that must be fixed before launch:

1. **Notifications DELETE permission mismatch (CONFIRMED BUG):** Migration `034_create_notifications.sql` grants only `select, update` on `public.notifications` to `authenticated`, but `app/api/notifications/[id]/route.ts` performs DELETE. Any delete request from an authenticated user will fail RLS (403/500).
2. **No global middleware:** No `middleware.ts` exists. Route protection is implemented per-page/API only. Unauthenticated users can reach protected routes before client-side checks fire.
3. **Email-confirmation lockout risk:** `config.toml` sets `enable_confirmations = false`, but `app/dashboard/layout.tsx` redirects to `/verify-email` when `email_confirmed_at` is null — users can be permanently locked out of the dashboard.
4. **No payment gateway integration:** `payment_method`/`payment_status` fields exist and are hardcoded to `'pending'` at checkout. **SSLCommerz (or any gateway) is NOT integrated** — no real payment capture, webhook, or success/failure handling exists.

Estimated effort to production readiness: **2–4 weeks** depending on payment gateway scope.

---

## Answers to Audit Questions

### Q1. Does the app have a functional dashboard for tenants and super admins?

**PARTIAL / COMPLETE (UI), PARTIAL (backend guards).**

- Tenant dashboard: `app/dashboard/page.tsx` + `lib/dashboard/index.ts` (`getDashboardStats`) — overview stats, recent orders, low-stock alerts. Tenant-specific pages exist: products, orders, customers, reviews, analytics, settings, announcements, notifications, team, storefront, upgrade, onboarding.
- Super-admin dashboard: `app/platform/overview/page.tsx` + `lib/platform/index.ts` — platform-wide stats (tenants, users, revenue, orders), tenant list, plans, users, settings, announcements.
- Role enforcement: `lib/auth/tenant.ts` (`requireTenantAdmin`, `getTenantContext`), `config/roles.ts` (hierarchy: super_admin 100, tenant_admin 50, tenant_staff 10). Dashboard layout redirects unauthenticated users to `/login`.
- **Gap:** No global middleware — protection is per-page/API only. Unauthenticated requests reach protected routes before client checks fire.

### Q2. Is there multi-tenant data isolation via RLS, and is it enforced consistently?

**COMPLETE for schema/RLS; PARTIAL for enforcement consistency.**

- All 17 core tables have RLS policies (migrations `007`–`031`). Policies keyed on `tenant_id` / `auth.uid()` / `tenant_members` membership. `authenticated` role granted `select, insert, update, delete` per table via migration grants.
- `lib/auth/tenant.ts` `getTenantContext()` resolves tenant + role from `tenant_members` + `profiles`. `requireTenantAdmin()` / `requireTenantMember()` enforce on API routes.
- **Gap:** Notification DELETE grant missing (see Critical Bugs). Some page components rely on client-side role checks without server re-validation in every path.

### Q3. Are authentication flows (login, signup, password reset) complete and secure?

**COMPLETE (UI + validation); NOT VERIFIED (email provider wiring).**

- `app/auth/login/page.tsx`, `lib/auth/session.ts` (`getAuthUser`), zod schemas in `lib/validation/auth.ts` (signIn 8+ char password, signUp, forgot/reset with match refine).
- Supabase Auth used; `config.toml` `enable_confirmations = false`.
- **Gap:** No `middleware.ts` for session enforcement. Forgot/reset pages were not fully read — email provider (Resend) wiring for reset emails not confirmed. `sendNotification` exists but email-send path for auth resets not traced.

### Q4. Is the checkout + order flow complete end-to-end?

**PARTIAL — order creation COMPLETE; payment processing MISSING.**

- `app/api/checkout/route.ts`: rate-limited (5/hr per IP), validates cart items against products (active, not archived, not out of stock), enforces plan `order_limit`, creates `orders` + `order_items`, upserts `customers`, sends order-created email + in-app notification.
- `payment_method: 'pending'`, `payment_status: 'pending'` hardcoded — **no payment gateway integration**. No SSLCommerz/Stripe/Razorpay found (grep returned zero matches for `sslcommerz|stripe|razorpay|bkash|nagad`). No webhook handler, no payment success/failure pages, no transaction table.
- Cart is localStorage-only (`lib/cart/cart-context.tsx`) — not persisted server-side; lost on device/browser change.

### Q5. Are notifications (in-app, email, telegram) implemented and working?

**PARTIAL — in-app COMPLETE; email PARTIAL; telegram COMPLETE (best-effort); DELETE BROKEN.**

- In-app: `lib/notifications/in-app.ts` (`createNotification`, `createNotificationsForTenantMembers`), `notification_logs` table, `app/api/notifications/route.ts` (list), `app/api/notifications/[id]/route.ts` (mark-read + DELETE).
- Email: `lib/notifications/service.ts` (`sendNotification`), Resend provider `lib/notifications/providers/resend.ts`, templates in `lib/notifications/templates/`. Order-created email sent from checkout.
- Telegram: `lib/notifications/telegram/service.ts` + `provider.ts`, platform events (user.signup, tenant.created, payment.received), best-effort (`.catch(() => {})`), graceful degradation when `TELEGRAM_BOT_TOKEN`/`CHAT_ID` unset.
- **CONFIRMED BUG:** Migration `034_create_notifications.sql` grants only `select, update` to `authenticated` on `public.notifications` — DELETE in `[id]/route.ts` will fail RLS.

### Q6. Is SSLCommerz (or any payment gateway) integrated?

**MISSING — not integrated.**

- Zero matches for `sslcommerz|stripe|razorpay|bkash|nagad` across the codebase.
- Checkout hardcodes `payment_method: 'pending'` and `payment_status: 'pending'`. No webhook endpoint, no payment callback, no transaction/refund table, no gateway config in `.env.example` (only Supabase, Resend, Telegram vars).

### Q7. Are file/image uploads (products, store assets) handled securely with signed URLs?

**COMPLETE.**

- `lib/storage/index.ts`: `getProductImageSignedUrl`, `getStoreAssetSignedUrl` (Supabase Storage signed URLs, 3600s expiry, optional image transform). `lib/storefront/images.ts` enriches product images with signed URLs; handles `http://`/`https://` passthrough.
- `app/api/products/[id]/images/route.ts`, `reorder`, upload with zod validation (`lib/validation/product-image.ts`).
- Storage buckets not inspected — bucket RLS / public access not verified.

### Q8. Is rate limiting implemented and does it protect checkout/auth?

**COMPLETE.**

- `lib/rate-limit/index.ts`: `checkRateLimit` / `recordRateLimit` using Supabase `rate_limit_log` table, sliding-window by key + action + tenant. Checkout: 5 requests/hr per IP (`app/api/checkout/route.ts:12`). Rate-limit RLS in `031_rate_limit_log_rls.sql`.

### Q9. Are there admin tools for tenant management, plans, and platform oversight?

**COMPLETE.**

- Platform: `app/platform/{tenants,plans,users,settings,announcements,overview}`. `lib/platform/index.ts` (`getPlatformOverview`, `getPlatformTenants`, `getPlatformPlans`, `getPlatformUsers`, `getPlatformSettings`, `getPlatformAnnouncements`).
- Tenant management: `lib/tenants/index.ts` (`createTenantForUser`, `updateTenantSettings`, `isSlugAvailable`), API `app/api/tenants/create`, `check-slug`, `[tenantId]/settings`.
- Plans: `lib/plans/index.ts` + `usage.ts` (`getTenantResourceUsage` via Supabase Storage `info()`), `app/api/platform/plans`.
- Role hierarchy: `config/roles.ts` (super_admin 100, tenant_admin 50, tenant_staff 10).

### Q10. Is the codebase ready for production deployment?

**NOT READY — BLOCKED.**

- Build/typecheck not run (read-only audit). No `middleware.ts` (auth/session redirects are handled by root `proxy.ts`). Notifications DELETE broken. Email-confirmation lockout risk. No payment gateway. `.env.example` exists but no `.env` verified. No tests directory found.

---

## Feature Completion Matrix

| Feature | Status | Evidence / Notes |
|---|---|---|
| Multi-tenant architecture | COMPLETE | 17 tables RLS-isolated by `tenant_id`; `getTenantContext()` |
| Tenant onboarding (create + slug check) | COMPLETE | `app/api/tenants/create`, `check-slug`; `lib/tenants` |
| Plans & usage limits | COMPLETE | `lib/plans`; `order_limit` enforced at checkout |
| Product catalog (CRUD + images) | COMPLETE | `app/api/products/*`; signed URLs via `lib/storage` |
| Cart | COMPLETE (client only) | `lib/cart/cart-context.tsx` — localStorage, not server-persisted |
| Checkout + orders | PARTIAL | Order creation complete; **no payment gateway** |
| Customers | COMPLETE | `lib/customers`; `app/api/customers` |
| Reviews | COMPLETE | `lib/reviews`; status pending/approved/rejected/hidden |
| Team / invitations | COMPLETE | `lib/team`; invitations + role updates |
| Notifications (in-app) | COMPLETE | `lib/notifications/in-app`; `notification_logs` |
| Notifications (email/Resend) | PARTIAL | Provider + templates exist; reset-email wiring NOT VERIFIED |
| Notifications (telegram) | COMPLETE (best-effort) | `lib/notifications/telegram`; platform events |
| Notifications DELETE | **BROKEN** | Missing DELETE grant (migration 034) |
| Rate limiting | COMPLETE | `lib/rate-limit`; checkout 5/hr/IP |
| Analytics | COMPLETE | `lib/analytics`; revenue by `payment_status='paid'` |
| Announcements | COMPLETE | `lib/announcements`; platform + tenant |
| Store assets (logo/favicon/hero) | COMPLETE | `lib/storefront/images`; signed URLs |
| Super-admin platform dashboard | COMPLETE | `app/platform/*`; `lib/platform` |
| Auth (login/signup/reset) | COMPLETE (UI) | `lib/auth/session`; zod schemas |
| Email confirmation | CONFIG CONFLICT | `enable_confirmations = false` but layout redirects to `/verify-email` |
| Payment gateway (SSLCommerz/other) | **MISSING** | Zero matches; `payment_status` hardcoded `'pending'` |
| Global middleware | **MISSING** | No `middleware.ts`; per-route protection only |
| Tests | MISSING | No `__tests__` / `*.test.*` directory found |

---

## Critical Bugs & Security Risks

### CB-1: Notifications DELETE permission mismatch (CLOSED — PRODUCTION VERIFIED)
- **File:** `supabase/migrations/034_create_notifications.sql` grants only `select, update` on `public.notifications` to `authenticated`.
- **File:** `app/api/notifications/[id]/route.ts` performs DELETE.
- **Impact:** Authenticated users cannot delete notifications — returns 403/500. Breaks notification-center UX.
- **Fix applied:** Migration `035_add_delete_permission_notifications.sql` adds `grant delete on public.notifications to authenticated;` and policy `"Users can delete their own notifications"` with `USING (recipient_user_id = auth.uid())`.
- **Production verification:** Grant and policy confirmed present. Users can now delete only their own notifications. No further action required.

### CB-2: No global middleware (LOW)
- **Status:** OPEN (cleanup/review pending).
- **Next.js version:** 16.3.6 (from `package.json`).
- **Audit finding:** No confirmed unprotected sensitive routes. All protected routes have server-side authentication/authorization checks running on every request (server components):
  - Dashboard (`/dashboard/*`): `requireAuthUser()` + `getTenantContext()` in `app/dashboard/layout.tsx`.
  - Platform (`/platform/*`): `requireSuperAdmin()` in `app/platform/layout.tsx`.
  - Tenant APIs: route-level `getTenantContext()`, `requireTenantAdmin()`, `requireTenantMembership()`.
  - Platform APIs: `requireSuperAdmin()` in each handler.
  - Storefront (`/s/[slug]/*`): intentionally public.
  - Auth & invitation routes: intentionally public.
- **Missing global middleware is not an authorization vulnerability** — the per-request server-component checks enforce authorization.
- **`proxy.ts` analysis:** File exists at project root but exports a function named `proxy` (not `middleware`). Next.js 16 only recognizes `export async function middleware()` from `middleware.ts` (or `.js`) in the project root or `src/`. The current `proxy.ts` is **dead code** — it is never invoked by the framework.
  - It contains auth redirect logic for `/login`, `/signup`, `/forgot-password`, `/verify-email` (redirects authenticated users to `/dashboard`) and `/admin`, `/platform`, `/dashboard` (redirects unauthenticated to `/login`).
  - Its `config.matcher` is valid for Next.js 16, but the export name is wrong.
- **No runtime security testing was completed**; this assessment is based on code inspection only.
- **Remediation options:**
  1. Rename `proxy.ts` → `middleware.ts` and export `middleware` (adds defense-in-depth session enforcement).
  2. Delete `proxy.ts` (cleanup dead code).
  3. Leave as-is (current per-route checks are sufficient).
- Does not block production.

### CB-3: Email-confirmation lockout risk (LOW — CLOSED)
- **Production verification (2026-11-30):**
  - `auth.users` unconfirmed user count: **0**.
  - Production "Confirm Email" setting: **OFF**.
  - Production Custom SMTP: **OFF**.
  - Normal signup is auto-confirmed when email confirmations are disabled (Supabase `MAILER_AUTOCONFIRM=true` behavior).
  - No `admin.createUser()` usage exists in the repository.
  - No user-facing email-change flow exists.
  - Dashboard email verification guard (`app/dashboard/layout.tsx` lines 21-22) is functioning as intended — only redirects genuinely unconfirmed users (legacy or edge cases).
- **Lockout conclusion:** The original HIGH/MEDIUM lockout claim was based on an incorrect assumption about Supabase auto-confirmation behavior. No existing unconfirmed users were found. No code or SQL changes are required.
- **Note on email delivery:** Custom SMTP is OFF. Supabase's default email service may still be in use; actual password-reset email delivery has **not been tested**. This is a separate operational concern, not a CB-3 lockout issue.

### SR-1: No payment gateway (HIGH — business risk, not security)
- **Status:** CONFIRMED MISSING
- **Evidence:** Zero matches for `sslcommerz|stripe|razorpay|bkash|nagad` across the entire codebase.
- **Checkout implementation:** `app/api/checkout/route.ts` lines 185-186 hardcode `payment_method: 'pending'` and `payment_status: 'pending'`.
- **No payment infrastructure exists:** No webhook endpoint, no payment callback handler, no transaction/refund table, no gateway configuration in `.env.example` (only Supabase, Resend, Telegram vars).
- **Impact:** Cannot accept real payments. Orders are created but payment is never captured. Revenue reporting in analytics filters by `payment_status='paid'` which will always be zero.
- **Required for production:** Integration of a payment gateway (SSLCommerz or alternative) with:
  1. Payment initiation endpoint (redirect to gateway)
  2. Webhook/callback handler for payment confirmation
  3. Success/failure pages
  4. Transaction records table
  5. Refund/cancellation flow

### SR-2: Environment / Secrets not verified (MEDIUM)
- **`.env.example` contents:** 8 variables documented (Supabase URL/anon key, Service role key, Site URL, Email provider/API key/from, Telegram bot token/chat ID).
- **Required variables for production:**
  - `NEXT_PUBLIC_SUPABASE_URL` — Supabase project URL
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase anon key (public)
  - `SUPABASE_SERVICE_ROLE_KEY` — Service role key (secret, server-only)
  - `NEXT_PUBLIC_SITE_URL` — Production site URL (for auth redirects, email links)
  - `EMAIL_PROVIDER` — `resend` for production
  - `EMAIL_API_KEY` — Resend API key (secret)
  - `EMAIL_FROM` — Verified sender address (e.g., `noreply@storefy.com`)
  - `TELEGRAM_BOT_TOKEN` — Optional, for platform notifications
  - `TELEGRAM_CHAT_ID` — Optional, for platform notifications
- **Missing from `.env.example` but likely needed:** Payment gateway credentials (e.g., `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_SANDBOX`).
- **Verification status:** **NOT VERIFIED** — Production hosting dashboard (Vercel/Netlify/etc.) environment variables must be manually checked. Never assume local `.env` matches Production.
- **Action required:** Owner must confirm all required variables are set in hosting dashboard with correct Production values. Check for accidentally committed secrets in git history.

### SR-3: Cart is localStorage-only (LOW)
- **Implementation:** `lib/cart/cart-context.tsx` — cart state stored in `localStorage` under key `storefy-cart-{tenantId}`.
- **Behavior:** Cart is per-browser, per-device. Not synced to server. Lost when user:
  - Clears browser data
  - Switches devices/browsers
  - Uses incognito/private mode
- **Security assessment:** No genuine security vulnerability. This is a **product limitation**, not a security risk. No sensitive data exposed; cart contains only product IDs, quantities, prices.
- **Impact on checkout reliability:** User may lose cart before completing checkout if they switch devices or clear storage. Acceptable for MVP; not acceptable for production checkout reliability.
- **Recommendation:** Migrate to server-side cart persistence (tied to `customers` table or anonymous session) before or alongside payment gateway integration. Not a blocker for launch if documented as known limitation.

---
## Production DELETE Policy Audit (2026-11-30)

### Summary
Full audit of all tables where `authenticated` has DELETE grant. Inspected RLS policies in repository migrations. **No confirmed cross-tenant DELETE vulnerability found.** All policies enforce tenant boundaries via `is_tenant_member`/`is_tenant_admin`/`is_super_admin`.

### Findings

#### CLOSED: Notifications DELETE
- **Status:** CLOSED — Production verified.
- **Grant:** `grant delete on public.notifications to authenticated;`
- **Policy:** `"Users can delete their own notifications"` — `USING (recipient_user_id = auth.uid())`
- **Role:** `authenticated`
- **Command:** `DELETE`
- **Verification:** Both grant and policy confirmed present in Production. Users can delete only their own notifications.

#### OPEN / BUSINESS DECISION: Categories DELETE
- **Status:** OPEN — requires business decision.
- **Table:** `public.categories`
- **Migration:** `supabase/migrations/014_product_category_rls.sql`
- **Current policy:** `is_tenant_member(tenant_id)` for DELETE
- **Effect:** Any tenant member (admin **or staff**) can delete categories within their tenant.
- **Risk assessment:** This is an **intra-tenant** permission concern only. Categories cannot be deleted across tenants because the policy checks `is_tenant_member(tenant_id)` which verifies membership in the *same* tenant as the category's `tenant_id`. Cross-tenant deletion is prevented by RLS.
- **Question for Storefy owner:** Are staff members intentionally allowed to delete categories? If not, policy should be tightened to `is_tenant_admin(tenant_id)` (matching the pattern used for products in some contexts, or matching store-assets which uses `is_tenant_admin`).

#### OPEN / BUSINESS DECISION: Product images DELETE
- **Status:** OPEN — requires business decision.
- **Table:** `public.product_images`
- **Migration:** `supabase/migrations/016_product_images_and_storage.sql`
- **Current policy:** `is_tenant_member(tenant_id)` for DELETE (both database table and Storage bucket `product-images`)
- **Effect:** Any tenant member (admin **or staff**) can delete product images within their tenant.
- **Risk assessment:** This is an **intra-tenant** permission concern only. The storage bucket policies also enforce `is_tenant_member(public.storage_tenant_id(name))` which extracts the tenant UUID from the object path. Cross-tenant deletion is prevented.
- **Question for Storefy owner:** Are staff members intentionally allowed to delete product images? If not, policy should be tightened to `is_tenant_admin(tenant_id)` (matching `store-assets` bucket which uses `is_tenant_admin`).

#### Other tables — NO UNEXPECTED RISK
All other tables with DELETE grants (`orders`, `order_items`, `products`, `customers`, `reviews`, `tenant_members`, `tenant_invitations`, `super_admins`, `store_assets`, `announcements`, `documentation_*`, `blog_*`, `changelog_*`) enforce tenant-admin or super-admin only. No cross-tenant deletion possible.

---
## Production Readiness Assessment

| Area | Status |
|---|---|
| Code structure / typing | READY |
| RLS + multi-tenant isolation | READY (CB-1 closed) |
| Auth UI + session | READY (CB-2 LOW cleanup only) |
| Tenant onboarding + plans | READY |
| Catalog + images + signed URLs | READY |
| Cart | PARTIAL (client-only, known limitation) |
| Checkout / orders | NOT READY (no payment gateway — SR-1) |
| Notifications | READY (CB-1 closed) |
| Rate limiting | READY |
| Analytics / announcements / team | READY |
| Global middleware | NOT READY (CB-2 — LOW, cleanup only) |
| Tests / CI | NOT READY (none found) |
| Env / secrets | NOT VERIFIED (SR-2) |

**Verdict:** NOT production-ready. Blocked by SR-1 (payment gateway). CB-1 is CLOSED. CB-2 and CB-3 are LOW and do not block launch. SR-2 requires manual Production verification. SR-3 is a known product limitation.

---

## Next 5 Priorities (in order)

1. **Integrate payment gateway** — Add SSLCommerz (or target gateway) webhook handler, payment success/failure pages, transaction table; stop hardcoding `payment_status: 'pending'`. **BLOCKS PRODUCTION.**
2. **Verify Production environment variables** — Confirm all required vars (Supabase, Resend, Telegram, payment gateway) are set in hosting dashboard with correct values. Check git history for accidentally committed secrets. **BLOCKS PRODUCTION.**
3. **Decide Categories / Product images DELETE scope** — Confirm whether staff should be allowed to delete categories and product images; tighten RLS to `is_tenant_admin` if not. **Owner decision required.**
4. **Add tests + run typecheck/lint** — `pnpm typecheck`, `pnpm lint`, add unit/integration tests for checkout, RLS, notifications.
5. **Optional: Defense-in-depth middleware / `proxy.ts` cleanup** — CB-2 is LOW; decide whether to add a global middleware for centralized session enforcement (rename `proxy.ts` → `middleware.ts` and fix export) or remove the unused `proxy.ts` file.

**Additional (post-launch):**
- Verify email delivery (password reset) — Custom SMTP is OFF; confirm Supabase default email service delivers password-reset emails or configure production SMTP.
- Migrate cart to server-side persistence — improve checkout reliability across devices.

---

## Roadmap

| Phase | Focus | Est. Effort |
|---|---|---|
| P0 — Production unblock | SR-2 (env verification) + SR-1 (payment gateway) | 2–4 weeks |
| P1 — Reliability | Server-persisted cart, tests, CI, monitoring | 2–3 weeks |
| P2 — Polish | Email confirmation flow, reset-email verification, docs refresh, middleware | 1–2 weeks |

---

## Decision Questions for the Team

1. **Payment gateway:** Confirm target gateway (SSLCommerz was asked about but is not present). Should we integrate SSLCommerz specifically, or another provider?
2. **Categories / Product images DELETE scope:** Staff can currently delete categories and product images under tenant-member RLS. Should this be restricted to tenant admins only?
3. **Cart persistence:** Keep localStorage cart, or migrate to server-side cart tied to customers/orders?
4. **Tests:** Which test framework should be adopted (Vitest + React Testing Library, Playwright, etc.)?
5. **Email delivery (password reset):** Custom SMTP is OFF; verify Supabase default email service delivers password-reset emails or configure production SMTP.
6. **Middleware / proxy.ts:** Rename proxy.ts → middleware.ts and export middleware for defense-in-depth, or delete the dead code?

---

## Evidence Index (key files inspected)

- `supabase/migrations/034_create_notifications.sql` — notifications schema + grants (missing DELETE)
- `supabase/migrations/035_add_delete_permission_notifications.sql` — notifications DELETE grant + owner-only RLS policy (applied, Production verified)
- `supabase/migrations/007_tenant_rls.sql` ... `031_rate_limit_log_rls.sql` — RLS policies + grants
- `supabase/migrations/014_product_category_rls.sql` — categories DELETE policy (tenant-member)
- `supabase/migrations/016_product_images_and_storage.sql` — product_images DELETE policy (tenant-member)
- `supabase/config.toml` — `enable_confirmations = false`
- `app/api/notifications/[id]/route.ts` — DELETE endpoint (fails RLS)
- `app/dashboard/layout.tsx` — `/verify-email` redirect guard
- `app/api/checkout/route.ts` — checkout; `payment_method: 'pending'`, `payment_status: 'pending'`
- `lib/cart/cart-context.tsx` — localStorage cart
- `lib/auth/tenant.ts` — `getTenantContext`, `requireTenantAdmin`
- `lib/validation/*.ts` — zod schemas (auth, checkout, tenant, product-image, team, review, order, announcement)
- `lib/notifications/{service,in-app,telegram/providers/resend,templates}` — notification stack
- `lib/platform/index.ts` — super-admin platform API
- `lib/storage/index.ts`, `lib/storefront/images.ts` — signed URLs
- `lib/rate-limit/index.ts` — rate limiting
- `config/roles.ts` — role hierarchy
- `.env.example` — env vars (no secrets)
- `app/api/tenants/create`, `check-slug`, `[tenantId]/settings` — tenant management







