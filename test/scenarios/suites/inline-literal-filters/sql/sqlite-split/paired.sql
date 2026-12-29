SELECT
  "s1"."t1_type_code" AS "t0_typeCode",
  CASE
    WHEN "s1"."t1_type_code" = 3 THEN printf('%lld', "s1"."t1_val")
    ELSE "s1"."t1_val"
  END AS "t0_val"
FROM
  "fact_assignment_3" AS "s1"
WHERE
  "s1"."t2_type_code" = 1
  AND "s1"."t2_val" = 'admin'
  AND "s1"."t3_type_code" = 1
  AND "s1"."t3_val" = 'active'
UNION ALL
SELECT
  "s2"."t1_type_code" AS "t0_typeCode",
  CASE
    WHEN "s2"."t1_type_code" = 3 THEN printf('%lld', "s2"."t1_val")
    ELSE "s2"."t1_val"
  END AS "t0_val"
FROM
  "fact_assignment_3" AS "s2"
WHERE
  "s2"."t2_type_code" = 1
  AND "s2"."t2_val" = 'editor'
  AND "s2"."t3_type_code" = 1
  AND "s2"."t3_val" = 'pending'
-- Parameters: []
