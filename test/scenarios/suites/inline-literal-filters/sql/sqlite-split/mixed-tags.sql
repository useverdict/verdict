SELECT
  "s1"."t3_type_code" AS "t0_typeCode",
  CASE
    WHEN "s1"."t3_type_code" = 3 THEN printf('%lld', "s1"."t3_val")
    ELSE "s1"."t3_val"
  END AS "t0_val"
FROM
  "fact_rank_3" AS "s1"
WHERE
  "s1"."t2_type_code" = 1
  AND "s1"."t2_val" = '1'
  AND "s1"."t1_type_code" = 18
  AND "s1"."t1_val" = ?1
UNION ALL
SELECT
  "s2"."t3_type_code" AS "t0_typeCode",
  CASE
    WHEN "s2"."t3_type_code" = 3 THEN printf('%lld', "s2"."t3_val")
    ELSE "s2"."t3_val"
  END AS "t0_val"
FROM
  "fact_rank_3" AS "s2"
WHERE
  "s2"."t2_type_code" = 3
  AND "s2"."t2_val" = 1
  AND "s2"."t1_type_code" = 18
  AND "s2"."t1_val" = ?1
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"}]
