SELECT
  1
FROM
  (
    SELECT
      "s1"."t1_type_code" AS "t0_typeCode",
      "s1"."t1_val" AS "t0_value",
      3 AS "t1_typeCode",
      1 AS "t1_value",
      "s1"."t2_type_code" AS "t2_typeCode",
      "s1"."t2_val" AS "t2_value"
    FROM
      "fact_member_2" AS "s1"
    UNION ALL
    SELECT
      "s2"."t1_type_code" AS "t0_typeCode",
      "s2"."t1_val" AS "t0_value",
      3 AS "t1_typeCode",
      2 AS "t1_value",
      "s2"."t2_type_code" AS "t2_typeCode",
      "s2"."t2_val" AS "t2_value"
    FROM
      "fact_member_2" AS "s2"
    UNION ALL
    SELECT
      "s3"."t1_type_code" AS "t0_typeCode",
      "s3"."t1_val" AS "t0_value",
      3 AS "t1_typeCode",
      1 AS "t1_value",
      "s3"."t2_type_code" AS "t2_typeCode",
      "s3"."t2_val" AS "t2_value"
    FROM
      "fact_member_2" AS "s3"
  ) AS "r4"
WHERE
  "r4"."t0_typeCode" = 3
  AND "r4"."t0_value" = CAST(?1 AS INTEGER)
  AND "r4"."t1_typeCode" = 3
  AND "r4"."t1_value" = CAST(?2 AS INTEGER)
  AND "r4"."t2_typeCode" = 3
  AND "r4"."t2_value" = CAST(?3 AS INTEGER)
-- Parameters: [7,99,8]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"number"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"number"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"constant","valueType":"number"},"encodedComponent":"val"}]
