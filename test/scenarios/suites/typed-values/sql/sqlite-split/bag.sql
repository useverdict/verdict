SELECT
  "s1"."t1_type_code" AS "t0_typeCode",
  CASE
    WHEN "s1"."t1_type_code" = 3 THEN printf('%lld', "s1"."t1_val")
    ELSE "s1"."t1_val"
  END AS "t0_val"
FROM
  "fact_value_1" AS "s1"
-- Parameters: []
