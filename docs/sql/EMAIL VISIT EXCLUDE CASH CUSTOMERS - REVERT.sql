-- back to showing the two walk-in cash customers in the visit email
update public.customers set visit_exclude = false where branch_id = 1 and itrade_code in ('5004005145','5004005177');
