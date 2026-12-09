-- EMAIL VISIT EXCLUDE OLD HEAD NOS - CREATE (10-Dec-2026)
-- Same shop billed under a new head no in I Trade; the old head no is left out of the customer visit list
-- (visit_exclude). Sales and every other report are not changed. Merge these in I Trade when possible.
update public.customers set visit_exclude = true where not visit_exclude and (branch_id, itrade_code) in (
  (1,'20030001159'),  -- Liv Minimart            -> 20030001308
  (1,'1005002057'),   -- Loan to Malabar Tiffin  -> D/0682
  (1,'D/1302'),       -- Najm Al Ibdaa           -> 20030001306
  (1,'5004005143'),   -- Pee Kay Hypermarket     -> D/5143
  (2,'20030001190'),  -- Al Ashab Flour Mill     -> 20030001304
  (2,'10010079'),     -- Arij Al Madina          -> D/10079
  (2,'D/01286'),      -- Miza Express            -> D/0286
  (2,'10010077'));    -- Peekay Supermarket Al Ghail -> D/0077
