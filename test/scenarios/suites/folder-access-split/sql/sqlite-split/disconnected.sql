WITH RECURSIVE -- Recursive predicate: has_access/2
  "verdict_walk_0" (
    "t0_typeCode",
    "t0_value",
    "t1_typeCode",
    "t1_value"
  ) AS (
    SELECT
      "s1"."t1_type_code" AS "t0_typeCode",
      "s1"."t1_val" AS "t0_value",
      "s1"."t2_type_code" AS "t1_typeCode",
      "s1"."t2_val" AS "t1_value"
    FROM
      "fact_grant_2" AS "s1"
    WHERE
      "s1"."t1_type_code" = 1
      AND "s1"."t1_val" = ?1
    UNION
    SELECT
      "r3"."t0_typeCode" AS "t0_typeCode",
      "r3"."t0_value" AS "t0_value",
      "s2"."t1_type_code" AS "t1_typeCode",
      "s2"."t1_val" AS "t1_value"
    FROM
      "fact_parent_2" AS "s2"
      CROSS JOIN "verdict_walk_0" AS "r3"
    WHERE
      "r3"."t1_typeCode" = "s2"."t2_type_code"
      AND "r3"."t1_value" = "s2"."t2_val"
  )
SELECT
  1
FROM
  "verdict_walk_0" AS "r4"
WHERE
  "r4"."t0_typeCode" = 1
  AND "r4"."t0_value" = ?1
  AND "r4"."t1_typeCode" = 1
  AND "r4"."t1_value" = ?2
-- Parameters: ["alice","orphan"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"}]
