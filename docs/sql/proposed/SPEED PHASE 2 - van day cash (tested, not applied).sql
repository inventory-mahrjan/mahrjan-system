SELECT d.id AS van_day_id,
    COALESCE(sl.cash_sales, 0::numeric) AS cash_sales,
    COALESCE(sl.cash_returns, 0::numeric) AS cash_returns,
    COALESCE(sl.credit_sales, 0::numeric) AS credit_sales,
    COALESCE(c.collections, 0::numeric) AS collections,
    COALESCE(e.expenses, 0::numeric) AS expenses,
    COALESCE(sl.cash_sales, 0::numeric) + COALESCE(sl.cash_returns, 0::numeric) + COALESCE(c.collections, 0::numeric) - COALESCE(e.expenses, 0::numeric) AS cash_to_hand_over
   FROM public.van_day d
     LEFT JOIN LATERAL ( SELECT sum(x.net_incl_vat) FILTER (WHERE x.tender_type = 'Cash'::text AND x.tran_type = 'CR'::text) AS cash_sales,
            sum(x.net_incl_vat) FILTER (WHERE x.tender_type = 'Cash'::text AND x.tran_type <> 'CR'::text) AS cash_returns,
            sum(x.net_incl_vat) FILTER (WHERE x.tender_type = 'Credit'::text AND x.tran_type = 'CR'::text) AS credit_sales
           FROM public.sales_lines x WHERE x.van_day_id = d.id AND NOT x.cancelled) sl ON true
     LEFT JOIN LATERAL ( SELECT sum(y.amount) AS collections FROM public.collections y WHERE y.van_day_id = d.id) c ON true
     LEFT JOIN LATERAL ( SELECT sum(z.amount) AS expenses FROM public.expenses z WHERE z.van_day_id = d.id) e ON true
