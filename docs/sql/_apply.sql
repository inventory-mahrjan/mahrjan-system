-- BOM PREMIUM BROWN 6 TRAY - CREATE
-- MAHRJAN PREMIUM BROWN EGG 6's (item 17) uses its own tray, as in the iTrade manufacture recipe:
-- RM-1X6 TRAY MAHRJAN PREMIUM 6'S BROWN (item 91, 6299003948898) instead of RM-1X6 TRAY ROYAL KHALEEJ EGGS 6'S BROWN (item 71, barcode 6299067923762).
update public.item_recipe set raw_item_id = 91, updated_at = now() where id = 49 and fg_item_id = 17 and raw_item_id = 71;
