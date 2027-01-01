SELECT
  "s2"."t1_type_code" AS "t0_typeCode",
  CASE
    WHEN "s2"."t1_type_code" = 3 THEN printf('%lld', "s2"."t1_val")
    ELSE "s2"."t1_val"
  END AS "t0_val"
FROM
  "fact_role_3" AS "s1"
  JOIN "fact_belongs_to_2" AS "s2" ON "s2"."t2_type_code" = "s1"."t3_type_code"
  AND "s2"."t2_val" = "s1"."t3_val"
WHERE
  "s1"."t2_type_code" = 1
  AND "s1"."t2_val" = 'admin'
  AND "s1"."t1_type_code" = 18
  AND "s1"."t1_val" = ?1
UNION ALL
SELECT
  "s4"."t1_type_code" AS "t0_typeCode",
  CASE
    WHEN "s4"."t1_type_code" = 3 THEN printf('%lld', "s4"."t1_val")
    ELSE "s4"."t1_val"
  END AS "t0_val"
FROM
  "fact_role_3" AS "s3"
  JOIN "fact_belongs_to_2" AS "s4" ON "s4"."t2_type_code" = "s3"."t3_type_code"
  AND "s4"."t2_val" = "s3"."t3_val"
WHERE
  "s3"."t2_type_code" = 1
  AND "s3"."t2_val" = 'editor'
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        "fact_blocked_1" AS "s5"
      WHERE
        "s5"."t1_type_code" = "s4"."t1_type_code"
        AND "s5"."t1_val" = "s4"."t1_val"
    )
  )
  AND "s3"."t1_type_code" = 18
  AND "s3"."t1_val" = ?1
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"}]
