SELECT
  "r1"."t1_type_code" AS "t0_typeCode",
  CASE
    WHEN "r1"."t1_type_code" = 3 THEN CAST(CAST("r1"."t1_val" AS INTEGER) AS TEXT)
    ELSE "r1"."t1_val"
  END AS "t0_val"
FROM
  "fact_value_1" AS "r1"
-- Parameters: []
