INSERT INTO shops VALUES
  ('thane-bakehouse','The Bakehouse','Thane West',19.218,72.976,1),
  ('thane-market','Fresh Market','Thane West',19.210,72.980,1),
  ('thane-basket','Daily Basket','Thane West',19.216,72.974,1),
  ('mumbai-bakehouse','The Bakehouse','Mumbai',19.067,72.879,1),
  ('navi-market','Fresh Market','Navi Mumbai',19.035,73.023,1)
ON CONFLICT(id) DO NOTHING;

INSERT INTO products VALUES
  ('bread','Sourdough loaf','The Bakehouse','Bakery','bread'),
  ('berries','Strawberry box','Fresh Market','Produce','fruit'),
  ('milk','Fresh dairy milk','Daily Basket','Dairy','milk'),
  ('spinach','Baby spinach','Fresh Market','Produce','leaf'),
  ('pasta','Penne pasta','Daily Basket','Pantry','pasta'),
  ('croissant','Butter croissant','The Bakehouse','Bakery','croissant')
ON CONFLICT(id) DO NOTHING;

INSERT INTO batches (id,product_id,shop_id,price_paise,original_paise,stock,date_type,date_at,pickup_until)
SELECT 'local-'||column1,column2,column3,column4,column5,column6,column7,
  unixepoch('now',column8)*1000,unixepoch('now',column8,'-1 hour')*1000
FROM (VALUES
  ('1','bread','thane-bakehouse',4800,12000,6,'Best before','+1 day'),
  ('2','berries','thane-market',7500,15000,8,'Use by','+2 days'),
  ('3','milk','thane-basket',2500,4000,12,'Use by','+2 days'),
  ('4','spinach','thane-market',3500,7000,5,'Use by','+1 day'),
  ('5','pasta','thane-basket',5500,11000,9,'Best before','+14 days'),
  ('6','croissant','thane-bakehouse',3600,9000,4,'Best before','+1 day'),
  ('7','bread','mumbai-bakehouse',4800,12000,6,'Best before','+1 day'),
  ('8','berries','navi-market',7500,15000,8,'Use by','+2 days')
) WHERE true ON CONFLICT(id) DO NOTHING;

INSERT INTO batch_search
SELECT b.id,p.name,p.brand,p.category,s.name,s.locality
FROM batches b JOIN products p ON p.id=b.product_id JOIN shops s ON s.id=b.shop_id
WHERE NOT EXISTS (SELECT 1 FROM batch_search WHERE batch_id=b.id);
