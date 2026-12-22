export const listingPlans = {
  monthly: { pricePaise: 199900, days: 30 },
  yearly: { pricePaise: 1999900, days: 365 },
  item: { pricePaise: 4900, days: null },
}

const day = 86_400_000

export async function billingOverview(db, shopId, now = Date.now()) {
  const info = await db.prepare(`
    SELECT
      (SELECT count(*) FROM merchant_listing_usage WHERE kind='free' AND owner_id=coalesce(
        (SELECT owner_id FROM merchant_billing_owners WHERE shop_id=?1),
        (SELECT user_id FROM merchant_applications WHERE shop_id=?1 ORDER BY created_at,id LIMIT 1),
        ?1)) AS freeUsed,
      (SELECT max(expires_at) FROM merchant_entitlements WHERE shop_id=?1 AND expires_at>?2) AS activeUntil,
      (SELECT count(*) FROM merchant_entitlements WHERE shop_id=?1 AND plan='item'
        AND reference NOT IN (SELECT entitlement_ref FROM merchant_listing_usage WHERE entitlement_ref IS NOT NULL)) AS credits
  `).bind(shopId, now).first()
  return { plans: listingPlans, freeRemaining: Math.max(0, 3 - info.freeUsed), activeUntil: info.activeUntil, credits: info.credits, pro: info.activeUntil != null, checkoutAvailable: false }
}

export async function grantPlan(db, shopId, plan, reference, now = Date.now()) {
  const days = listingPlans[plan].days
  return db.prepare(`
    INSERT INTO merchant_entitlements(reference,shop_id,plan,expires_at,created_at)
    SELECT ?1,?2,?3,CASE WHEN ?4 IS NULL THEN NULL
      ELSE max(?5,coalesce((SELECT max(expires_at) FROM merchant_entitlements WHERE shop_id=?2),0))+?4 END,?5
    WHERE EXISTS(SELECT 1 FROM shops WHERE id=?2)
    ON CONFLICT(reference) DO NOTHING
    RETURNING reference,shop_id AS shopId,plan,expires_at AS expiresAt
  `).bind(reference, shopId, plan, days == null ? null : days * day, now).first()
}
