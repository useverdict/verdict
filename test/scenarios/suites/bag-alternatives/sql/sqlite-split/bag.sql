SELECT
  "r4"."t0_typeCode" AS "t0_typeCode",
  CASE
    WHEN "r4"."t0_typeCode" = 3 THEN CAST(CAST("r4"."t0_val" AS INTEGER) AS TEXT)
    ELSE "r4"."t0_val"
  END AS "t0_val"
FROM
  (
    SELECT
      "r5"."t1_type_code" AS "t0_typeCode",
      "r5"."t1_val" AS "t0_val"
    FROM
      "fact_left_1" AS "r5"
    UNION ALL
    SELECT
      "r6"."t1_type_code" AS "t0_typeCode",
      "r6"."t1_val" AS "t0_val"
    FROM
      "fact_right_1" AS "r6"
  ) AS "r4"
-- Parameters: []
