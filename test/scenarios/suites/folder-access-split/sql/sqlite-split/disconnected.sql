WITH RECURSIVE
  "direct_reachability_walk" AS (
    SELECT
      1 AS "node_type",
      ?1 AS "node_value"
    UNION
    SELECT
      "edge"."t2_type_code",
      "edge"."t2_val"
    FROM
      "direct_reachability_walk" AS "walk"
      CROSS JOIN "fact_parent_2" AS "edge" ON "walk"."node_type" IS "edge"."t1_type_code"
      AND "walk"."node_value" IS "edge"."t1_val"
  )
SELECT
  1 AS "unit"
WHERE
  EXISTS (
    SELECT
      1
    FROM
      "direct_reachability_walk" AS "walk"
      JOIN "fact_grant_2" AS "terminal" ON "walk"."node_type" IS "terminal"."t2_type_code"
      AND "walk"."node_value" IS "terminal"."t2_val"
    WHERE
      "terminal"."t1_type_code" IS 1
      AND "terminal"."t1_val" IS ?2
  )
-- Parameters: ["orphan","alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"}]
