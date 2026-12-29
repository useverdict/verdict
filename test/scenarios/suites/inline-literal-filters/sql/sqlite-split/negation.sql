SELECT
  "s1"."t1_type_code" AS "t0_typeCode",
  CASE
    WHEN "s1"."t1_type_code" = 3 THEN printf('%lld', "s1"."t1_val")
    ELSE "s1"."t1_val"
  END AS "t0_val"
FROM
  "fact_belongs_to_2" AS "s1"
  CROSS JOIN "fact_role_3" AS "s2"
WHERE
  "s2"."t2_type_code" = 1
  AND "s2"."t2_val" = 'admin'
  AND "s2"."t3_type_code" = "s1"."t2_type_code"
  AND "s2"."t3_val" = "s1"."t2_val"
  AND "s2"."t1_type_code" = 18
  AND "s2"."t1_val" = ?1
UNION ALL
SELECT
  "s3"."t1_type_code" AS "t0_typeCode",
  CASE
    WHEN "s3"."t1_type_code" = 3 THEN printf('%lld', "s3"."t1_val")
    ELSE "s3"."t1_val"
  END AS "t0_val"
FROM
  "fact_belongs_to_2" AS "s3"
  CROSS JOIN "fact_role_3" AS "s4"
WHERE
  "s4"."t2_type_code" = 1
  AND "s4"."t2_val" = 'editor'
  AND "s4"."t3_type_code" = "s3"."t2_type_code"
  AND "s4"."t3_val" = "s3"."t2_val"
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        "fact_blocked_1" AS "s5"
      WHERE
        "s5"."t1_type_code" = "s3"."t1_type_code"
        AND "s5"."t1_val" = "s3"."t1_val"
    )
  )
  AND "s4"."t1_type_code" = 18
  AND "s4"."t1_val" = ?1
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"}]
