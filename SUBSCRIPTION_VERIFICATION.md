# Subscription Entitlement Verification

## Test Tenant Subscription Data Investigation

### SQL Queries for Verification

```sql
-- 1. Get tenant basic info and plan_id
SELECT 
  id as tenant_id,
  name,
  slug,
  plan_id,
  is_active,
  settings->>'currency' as currency,
  created_at
FROM tenants
WHERE slug = '<TEST_TENANT_SLUG>' 
   OR id = '<TEST_TENANT_ID>';

-- 2. Get tenant's plan details
SELECT 
  p.id as plan_id,
  p.name as plan_name,
  p.order_limit,
  p.product_limit,
  p.price_monthly,
  p.is_active as plan_active
FROM tenants t
JOIN plans p ON p.id = t.plan_id
WHERE t.id = '<TEST_TENANT_ID>';

-- 3. Get subscription records for tenant
SELECT 
  s.id as subscription_id,
  s.tenant_id,
  s.plan_id,
  s.status,
  s.current_period_start,
  s.current_period_end,
  s.cancel_at_period_end,
  p.name as plan_name,
  p.order_limit,
  p.product_limit
FROM subscriptions s
JOIN plans p ON p.id = s.plan_id
WHERE s.tenant_id = '<TEST_TENANT_ID>'
ORDER BY s.current_period_end DESC;

-- 4. Check subscription statuses and validity
SELECT 
  s.id,
  s.status,
  CASE 
    WHEN s.status IN ('active', 'trialing') THEN 'VALID'
    WHEN s.status = 'past_due' THEN 'PAST_DUE (may be valid)'
    WHEN s.status IN ('suspended', 'canceled', 'expired') THEN 'INVALID'
    ELSE 'UNKNOWN'
  END as entitlement_status,
  s.current_period_end,
  NOW() as now,
  CASE 
    WHEN s.current_period_end > NOW() THEN 'NOT_EXPIRED'
    ELSE 'EXPIRED'
  END as expiry_status,
  p.order_limit
FROM subscriptions s
JOIN plans p ON p.id = s.plan_id
WHERE s.tenant_id = '<TEST_TENANT_ID>'
ORDER BY s.current_period_end DESC;

-- 5. Simulate getAuthoritativeOrderLimit logic
WITH latest_sub AS (
  SELECT s.plan_id, p.order_limit
  FROM subscriptions s
  JOIN plans p ON p.id = s.plan_id
  WHERE s.tenant_id = '<TEST_TENANT_ID>'
    AND s.status IN ('active', 'trialing', 'past_due', 'suspended', 'canceled', 'expired')
  ORDER BY s.current_period_end DESC
  LIMIT 1
),
tenant_plan AS (
  SELECT t.plan_id, p.order_limit
  FROM tenants t
  JOIN plans p ON p.id = t.plan_id
  WHERE t.id = '<TEST_TENANT_ID>' AND t.is_active
)
SELECT 
  'subscription' as source,
  ls.order_limit
FROM latest_sub ls
UNION ALL
SELECT 
  'tenant_fallback' as source,
  tp.order_limit
FROM tenant_plan tp
WHERE NOT EXISTS (SELECT 1 FROM latest_sub);
```

---

## Expected Behavior Verification

### Scenario 1: Valid Active Subscription
- **Subscription**: status = 'active', current_period_end > NOW()
- **Plan**: order_limit = 1000 (integer)
- **Expected**: Return 1000 ✓

### Scenario 2: Valid Trialing Subscription
- **Subscription**: status = 'trialing', current_period_end > NOW()
- **Plan**: order_limit = 100 (integer)
- **Expected**: Return 100 ✓

### Scenario 3: Past Due Subscription
- **Subscription**: status = 'past_due', current_period_end > NOW()
- **Plan**: order_limit = 500 (integer)
- **Expected**: Return 500 ✓ (per current code logic)

### Scenario 4: Suspended/Canceled/Expired Subscription
- **Subscription**: status IN ('suspended', 'canceled', 'expired')
- **Fallback**: Check tenant's plan_id
- **Expected**: Return tenant's plan order_limit ✓

### Scenario 5: No Subscription Record
- **Subscription**: No rows for tenant
- **Fallback**: Check tenant's plan_id
- **Expected**: Return tenant's plan order_limit ✓

### Scenario 6: Missing Plan Join (Subscription)
- **Subscription**: Exists but plan_id references deleted plan
- **Plan join**: Returns empty array
- **Current code**: Throws "Subscription plan not found"
- **Expected**: Controlled error (not runtime crash) ✓

### Scenario 7: Missing Plan Join (Tenant Fallback)
- **Tenant**: plan_id references deleted plan
- **Plan join**: Returns empty array
- **Current code**: Throws "Tenant plan not found"
- **Expected**: Controlled error (not runtime crash) ✓

### Scenario 8: order_limit is NULL
- **Plan**: order_limit = NULL (should not happen per schema CHECK)
- **Current code**: Throws "Invalid subscription plan order_limit"
- **Expected**: Controlled error ✓

### Scenario 9: order_limit is Non-Numeric
- **Plan**: order_limit = 'unlimited' (should not happen per schema integer)
- **Current code**: Throws "Invalid subscription plan order_limit"
- **Expected**: Controlled error ✓

---

## Code Behavior Summary (app/api/checkout/route.ts)

```typescript
async function getAuthoritativeOrderLimit(supabase, tenantId) {
  // 1. Try subscription first
  const subscription = await supabase
    .from('subscriptions')
    .select('plan_id, plan:plans!plan_id(order_limit)')
    .eq('tenant_id', tenantId)
    .in('status', ['active', 'trialing', 'past_due', 'suspended', 'canceled', 'expired'])
    .order('current_period_end', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (subscription) {
    // Null checks added
    if (!subscription.plan || subscription.plan.length === 0 || !subscription.plan[0]) {
      throw new Error('Subscription plan not found');
    }
    const orderLimit = subscription.plan[0].order_limit;
    if (typeof orderLimit !== 'number') {
      throw new Error('Invalid subscription plan order_limit');
    }
    return orderLimit; // Returns number
  }

  // 2. Fallback to tenant's plan
  const tenant = await supabase
    .from('tenants')
    .select('plan_id, plan:plans!plan_id(order_limit)')
    .eq('id', tenantId)
    .eq('is_active', true)
    .maybeSingle();

  if (!tenant) throw new Error('Tenant not found');
  if (!tenant.plan || tenant.plan.length === 0 || !tenant.plan[0]) {
    throw new Error('Tenant plan not found');
  }
  const orderLimit = tenant.plan[0].order_limit;
  if (typeof orderLimit !== 'number') {
    throw new Error('Invalid tenant plan order_limit');
  }
  return orderLimit;
}
```

---

## Verification Checklist for Test Tenant

| Check | Query | Expected Result |
|-------|-------|-----------------|
| Tenant exists | Query 1 | 1 row |
| Tenant has plan_id | Query 1 | UUID |
| Plan exists | Query 2 | 1 row, order_limit integer > 0 |
| Subscription exists | Query 3 | 0 or more rows |
| Latest subscription valid | Query 4 | status IN ('active', 'trialing', 'past_due') AND current_period_end > NOW() |
| order_limit is number | Query 2/3/4 | integer (not null, not string) |
| Fallback works | Query 5 | Returns order_limit from subscription OR tenant |

---

## If Database Access Unavailable

**The subscription data cannot be verified without database access.**

Required actions:
1. Run Query 1-5 against test/staging database
2. Confirm test tenant has valid subscription with numeric order_limit
3. If subscription missing, verify tenant has valid plan_id with order_limit

**Do not**:
- Bypass subscription validation in code
- Grant unlimited orders (order_limit = -1 or very large)
- Insert fake subscription records
- Change plan entitlement rules