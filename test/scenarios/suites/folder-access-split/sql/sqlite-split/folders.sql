WITH RECURSIVE
  "fixedpoint_0" (
    "member",
    "t0_typeCode",
    "t0_val",
    "t1_typeCode",
    "t1_val"
  ) AS (
    SELECT
      '["has_access",2]' AS "member",
      NULL AS "t0_typeCode",
      NULL AS "t0_val",
      NULL AS "t1_typeCode",
      NULL AS "t1_val"
    WHERE
      0
    UNION
    SELECT
      '["has_access",2]' AS "member",
      "r1"."t0_typeCode" AS "t0_typeCode",
      "r1"."t0_val" AS "t0_val",
      "r1"."t1_typeCode" AS "t1_typeCode",
      "r1"."t1_val" AS "t1_val"
    FROM
      "relation_1" AS "r1"
    UNION
    SELECT
      '["has_access",2]' AS "member",
      "r3"."t0_typeCode" AS "t0_typeCode",
      "r3"."t0_val" AS "t0_val",
      "r2"."t0_typeCode" AS "t1_typeCode",
      "r2"."t0_val" AS "t1_val"
    FROM
      "relation_2" AS "r2",
      "fixedpoint_0" AS "r3"
    WHERE
      "r3"."member" = '["has_access",2]'
      AND "r2"."t1_typeCode" IS "r3"."t1_typeCode"
      AND "r2"."t1_val" IS "r3"."t1_val"
  ),
  "relation_0" AS (
    SELECT
      "t0_typeCode",
      "t0_val",
      "t1_typeCode",
      "t1_val"
    FROM
      "fixedpoint_0"
    WHERE
      "member" = '["has_access",2]'
  ),
  "relation_1" AS (
    SELECT
      "r4"."t1_type_code" AS "t0_typeCode",
      "r4"."t1_val" AS "t0_val",
      "r4"."t2_type_code" AS "t1_typeCode",
      "r4"."t2_val" AS "t1_val"
    FROM
      "fact_grant_2" AS "r4"
  ),
  "relation_2" AS (
    SELECT
      "r5"."t1_type_code" AS "t0_typeCode",
      "r5"."t1_val" AS "t0_val",
      "r5"."t2_type_code" AS "t1_typeCode",
      "r5"."t2_val" AS "t1_val"
    FROM
      "fact_parent_2" AS "r5"
  ),
  "relation_3" AS (
    SELECT
      "r6"."t0_typeCode" AS "t0_typeCode",
      "r6"."t0_val" AS "t0_val",
      "r6"."t1_typeCode" AS "t1_typeCode",
      "r6"."t1_val" AS "t1_val"
    FROM
      (
        SELECT
          "r7"."t0_typeCode" AS "t0_typeCode",
          "r7"."t0_val" AS "t0_val",
          "r7"."t1_typeCode" AS "t1_typeCode",
          "r7"."t1_val" AS "t1_val"
        FROM
          "relation_0" AS "r7"
      ) AS "r6"
    WHERE
      "r6"."t0_typeCode" IS 1
      AND "r6"."t0_val" IS ?1
  )
SELECT
  "r8"."t1_typeCode" AS "t0_typeCode",
  CASE
    WHEN "r8"."t1_typeCode" = 3 THEN CAST(CAST("r8"."t1_val" AS INTEGER) AS TEXT)
    ELSE "r8"."t1_val"
  END AS "t0_val"
FROM
  "relation_3" AS "r8"
WHERE
  "r8"."t0_typeCode" IS 1
  AND "r8"."t0_val" IS ?1
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"}]
