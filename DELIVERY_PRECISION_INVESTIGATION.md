# Delivery Charge Precision Investigation

## Issue Report
- **Reported**: Inside city charge of ৳90 displays as ৳89.98 in checkout
- **Status**: Under investigation - root cause not yet confirmed

---

## Data Flow Trace

### Stage 1: Admin Form Input
**File**: `components/admin/delivery-settings-form.tsx`
- Input type: `type="number" step="0.01"`
- Form register: `setValueAs: (v) => (v === "" ? undefined : Number(v))`
- Value sent: JavaScript `Number` (e.g., `90` or `90.00`)

### Stage 2: PATCH Request
**File**: `components/admin/delivery-settings-form.tsx:133-138`
```json
{
  "inside_city_charge": 90,
  "nearby_charge": 100,
  "outside_city_charge": 150,
  "currency": "BDT"
}
```

### Stage 3: Validation
**File**: `lib/validation/delivery.ts:4-8`
```typescript
const chargeSchema = z
  .number()
  .min(0, 'Delivery charge cannot be negative')
  .max(999999.99, 'Delivery charge is too high')
  .refine((value) => Number.isFinite(value), 'Invalid delivery charge');
```

### Stage 4: Database Storage
**File**: `lib/delivery/index.ts:26-28`
```typescript
inside_city_charge: Number(data.inside_city_charge) || 0,
nearby_charge: Number(data.nearby_charge) || 0,
outside_city_charge: Number(data.outside_city_charge) || 0,
```
**Table**: `tenant_delivery_settings`
**Columns**: `numeric(10,2)` - exact decimal storage

### Stage 5: Database Read (Delivery Quote API)
**File**: `app/api/checkout/delivery-quote/route.ts:65,73,77`
```typescript
deliveryCharge = Number(deliverySettings.inside_city_charge) || 0;
```

### Stage 6: Delivery Quote API Response
```json
{
  "deliveryCharge": 90,
  "deliveryZone": "inside_city",
  "zoneLabel": "Inside City",
  "currency": "BDT"
}
```

### Stage 7: Checkout Client Display
**File**: `app/s/[slug]/checkout/checkout-client.tsx:293`
```tsx
formatCurrency(deliveryQuote.deliveryCharge, currency)
```
**Function**: `lib/currency.ts:35-37`
```typescript
return `${symbol}${amount.toFixed(minDigits)}`;
```

### Stage 8: Order Creation
**File**: `app/api/checkout/route.ts:205,212,215`
```typescript
deliveryCharge = Number(deliverySettings.inside_city_charge) || 0;
```
Stored in `orders.delivery_charge` (numeric column)

---

## Potential Root Causes

### 1. Floating-Point Precision in JavaScript
- `Number(90)` → `90` (exact)
- But if any calculation: `90.00000000000001` or `89.99999999999999`
- **Mitigation**: `toFixed(2)` in `formatCurrency()` should handle this

### 2. PostgreSQL numeric(10,2) Driver Behavior
- Some drivers return `numeric` as string `"90.00"`
- Some return as JavaScript `Number` `90`
- `Number("90.00")` → `90` ✓
- But if driver returns with floating point: `89.99999999999999`

### 3. Currency Conversion (None Found)
- No currency conversion code in the delivery charge flow
- Delivery charge uses tenant's delivery settings currency directly

### 4. Stale Frontend State
- React Query / SWR caching
- Multiple quote requests racing
- **Check**: Network tab for actual API response values

---

## SQL Investigation Queries

### Query 1: Check Stored Values
```sql
-- Check actual stored values in tenant_delivery_settings
SELECT 
  tenant_id,
  inside_city_charge,
  nearby_charge,
  outside_city_charge,
  currency,
  pg_typeof(inside_city_charge) as charge_type
FROM tenant_delivery_settings
WHERE tenant_id = '<TEST_TENANT_ID>';
```

### Query 2: Check with Exact Precision
```sql
-- Check if values have hidden decimal places
SELECT 
  tenant_id,
  inside_city_charge,
  inside_city_charge::text as charge_text,
  inside_city_charge = 90 as is_exactly_90,
  round(inside_city_charge::numeric, 2) as rounded_charge
FROM tenant_delivery_settings
WHERE tenant_id = '<TEST_TENANT_ID>';
```

### Query 3: Check Orders Table
```sql
-- Check actual order delivery_charge values
SELECT 
  id,
  order_number,
  delivery_charge,
  delivery_charge::text as charge_text,
  delivery_zone,
  created_at
FROM orders
WHERE tenant_id = '<TEST_TENANT_ID>'
ORDER BY created_at DESC
LIMIT 10;
```

### Query 4: Simulate Driver Return Types
```sql
-- Test how different casts behave
SELECT 
  inside_city_charge,
  inside_city_charge::float as as_float,
  inside_city_charge::double precision as as_double,
  inside_city_charge::numeric(10,2) as as_numeric,
  inside_city_charge::text as as_text
FROM tenant_delivery_settings
WHERE tenant_id = '<TEST_TENANT_ID>';
```

---

## JavaScript Console Tests

Run in browser console on checkout page:

```javascript
// Check delivery quote API response
fetch('/api/checkout/delivery-quote', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ tenantSlug: 'your-tenant', district: 'Dhaka' })
}).then(r => r.json()).then(console.log);

// Check formatCurrency behavior
const formatCurrency = (amount, currency) => {
  const symbols = { BDT: '৳', USD: '$' };
  return `${symbols[currency] || currency}${amount.toFixed(2)}`;
};

console.log('90:', formatCurrency(90, 'BDT'));
console.log('90.0:', formatCurrency(90.0, 'BDT'));
console.log('89.99999999999999:', formatCurrency(89.99999999999999, 'BDT'));
console.log('89.98:', formatCurrency(89.98, 'BDT'));
```

---

## Test Procedure

1. **Create test tenant** with known values
2. **Set delivery charges**: Inside=90, Nearby=100, Outside=150
3. **Verify database**: Run Query 1 - confirm exact storage
4. **Call quote API**: Verify JSON response has `deliveryCharge: 90`
5. **Check checkout UI**: Verify displays `৳90.00`
6. **Place test order**: Check order in database (Query 3)

---

## Current Assessment

**No code-level root cause identified** in the current implementation:
- Database uses exact `numeric(10,2)` 
- JavaScript `Number()` preserves integers exactly up to 2^53
- `formatCurrency()` uses `toFixed(2)` for display
- No currency conversion in delivery charge flow

**Most likely causes if issue persists**:
1. Browser floating-point display artifact (fixed by `toFixed(2)`)
2. PostgreSQL driver returning unexpected numeric type
3. Race condition in quote API (multiple requests)
4. Browser extension interfering with number display

**Next step**: Execute SQL queries against test database to verify actual stored values.