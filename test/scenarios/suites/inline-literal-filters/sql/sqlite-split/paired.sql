SELECT
  "r4"."t0_typeCode" AS "t0_typeCode",
  CASE
    WHEN "r4"."t0_typeCode" = 3 THEN CAST(CAST("r4"."t0_val" AS INTEGER) AS TEXT)
    ELSE "r4"."t0_val"
  END AS "t0_val"
FROM
  (
    SELECT
      "r7"."t1_type_code" AS "t0_typeCode",
      "r7"."t1_val" AS "t0_val"
    FROM
      (
        SELECT
          "r6"."column1" AS "t0_typeCode",
          "r6"."column2" AS "t0_val",
          "r6"."column3" AS "t1_typeCode",
          "r6"."column4" AS "t1_val"
        FROM
          (
            VALUES
              (1, 'admin', 1, 'active'),
              (1, 'editor', 1, 'pending')
          ) AS "r6"
      ) AS "r5",
      "fact_assignment_3" AS "r7"
    WHERE
      "r5"."t0_typeCode" IS "r7"."t2_type_code"
      AND "r5"."t0_val" IS "r7"."t2_val"
      AND "r5"."t1_typeCode" IS "r7"."t3_type_code"
      AND "r5"."t1_val" IS "r7"."t3_val"
      AND 1
  ) AS "r4"
-- Parameters: []
