SELECT
  "s1"."t1_type_code" AS "t0_typeCode",
  CASE
    WHEN "s1"."t1_type_code" = 3 THEN printf('%lld', "s1"."t1_val")
    ELSE "s1"."t1_val"
  END AS "t0_val"
FROM
  "fact_belongs_to_2" AS "s1"
  CROSS JOIN (
    SELECT
      "s2"."t1_type_code" AS "t0_typeCode",
      "s2"."t1_val" AS "t0_value",
      "s2"."t3_type_code" AS "t1_typeCode",
      "s2"."t3_val" AS "t1_value"
    FROM
      "fact_role_3" AS "s2"
    WHERE
      "s2"."t2_type_code" = 1
      AND "s2"."t2_val" = 'admin'
    UNION ALL
    SELECT
      "s3"."t1_type_code" AS "t0_typeCode",
      "s3"."t1_val" AS "t0_value",
      "s3"."t3_type_code" AS "t1_typeCode",
      "s3"."t3_val" AS "t1_value"
    FROM
      "fact_role_3" AS "s3"
    WHERE
      "s3"."t2_type_code" = 1
      AND "s3"."t2_val" = 'admin'
    UNION ALL
    SELECT
      "s4"."t1_type_code" AS "t0_typeCode",
      "s4"."t1_val" AS "t0_value",
      "s4"."t3_type_code" AS "t1_typeCode",
      "s4"."t3_val" AS "t1_value"
    FROM
      "fact_role_3" AS "s4"
    WHERE
      "s4"."t2_type_code" = 1
      AND "s4"."t2_val" = 'editor'
  ) AS "r5"
WHERE
  "r5"."t1_typeCode" = "s1"."t2_type_code"
  AND "r5"."t1_value" = "s1"."t2_val"
  AND "r5"."t0_typeCode" = 18
  AND "r5"."t0_value" = ?1
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"}]
