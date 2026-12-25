-- Mark existing approved merchant applications as verified shops so shops created without radar coordinates can list directly
UPDATE shops SET verified=1
WHERE verified=0 AND id IN (
  SELECT shop_id FROM merchant_applications WHERE status='approved'
);
