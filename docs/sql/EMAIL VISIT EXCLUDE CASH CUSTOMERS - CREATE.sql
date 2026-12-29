-- EMAIL VISIT EXCLUDE CASH CUSTOMERS - CREATE (29-Dec-2026)
-- Walk-in cash customers are not shown in the customer visit email / Visit status (Al Quoz).
-- 5004005145 CASH CUSTOMER (STORE SALE), 5004005177 cash customer. Sales and reports are not affected.
update public.customers set visit_exclude = true where branch_id = 1 and itrade_code in ('5004005145','5004005177');
