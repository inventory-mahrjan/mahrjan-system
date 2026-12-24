SELECT d.id AS van_day_id, k.item_id,
    COALESCE(l.qty, 0::numeric) AS load,
    COALESCE(s.sale, 0::numeric) AS sale,
    COALESCE(s.grv, 0::numeric) AS grv,
    COALESCE(r.good, 0::numeric) AS good,
    COALESCE(r.damage, 0::numeric) AS damage,
    COALESCE(r.expiry, 0::numeric) AS expiry,
    COALESCE(r.waste, 0::numeric) AS waste,
    COALESCE(r.foc, 0::numeric) AS foc,
    COALESCE(r.total, 0::numeric) AS total_return,
    COALESCE(l.qty, 0::numeric) - COALESCE(s.sale, 0::numeric) + COALESCE(s.grv, 0::numeric) AS expected_return,
    GREATEST(COALESCE(r.total, 0::numeric) - (COALESCE(l.qty, 0::numeric) - COALESCE(s.sale, 0::numeric) + COALESCE(s.grv, 0::numeric)), 0::numeric) AS excess,
    GREATEST(COALESCE(l.qty, 0::numeric) - COALESCE(s.sale, 0::numeric) + COALESCE(s.grv, 0::numeric) - COALESCE(r.total, 0::numeric), 0::numeric) AS short,
    COALESCE(s.sale_value, 0::numeric) AS sale_value,
    COALESCE(s.grv_value, 0::numeric) AS grv_value,
        CASE
            WHEN COALESCE(l.qty, 0::numeric) = 0::numeric AND COALESCE(s.sale, 0::numeric) > 0::numeric THEN 'SALE_WITHOUT_LOAD'::text
            ELSE NULL::text
        END AS flag
   FROM public.van_day d
     CROSS JOIN LATERAL ( SELECT a.item_id FROM public.loading_lines a WHERE a.van_day_id = d.id
                          UNION SELECT b.item_id FROM public.return_lines b WHERE b.van_day_id = d.id
                          UNION SELECT c.item_id FROM public.sales_lines c WHERE c.van_day_id = d.id AND NOT c.cancelled) k
     LEFT JOIN public.loading_lines l ON l.van_day_id = d.id AND l.item_id = k.item_id
     LEFT JOIN public.return_lines r ON r.van_day_id = d.id AND r.item_id = k.item_id
     LEFT JOIN LATERAL ( SELECT sum(CASE WHEN x.tran_type = 'CR'::text THEN x.qty_base ELSE 0::numeric END) AS sale,
            sum(CASE WHEN x.tran_type <> 'CR'::text THEN - x.qty_base ELSE 0::numeric END) AS grv,
            sum(CASE WHEN x.tran_type = 'CR'::text THEN x.net_incl_vat ELSE 0::numeric END) AS sale_value,
            sum(CASE WHEN x.tran_type <> 'CR'::text THEN - x.net_incl_vat ELSE 0::numeric END) AS grv_value
           FROM public.sales_lines x WHERE x.van_day_id = d.id AND x.item_id = k.item_id AND NOT x.cancelled) s ON true
