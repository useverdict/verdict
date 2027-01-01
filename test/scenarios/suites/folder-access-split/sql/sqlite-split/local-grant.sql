WITH RECURSIVE -- Recursive predicate: has_access/2
  "verdict_walk_0" ("k0", "v0", "k1", "v1") AS (
    SELECT
      "s1"."t1_type_code" AS "k0",
      "s1"."t1_val" AS "v0",
      "s1"."t2_type_code" AS "k1",
      "s1"."t2_val" AS "v1"
    FROM
      "fact_grant_2" AS "s1"
    WHERE
      "s1"."t1_type_code" = 1
      AND "s1"."t1_val" = ?1
    UNION
    SELECT
      "r2"."k0" AS "k0",
      "r2"."v0" AS "v0",
      "s3"."t1_type_code" AS "k1",
      "s3"."t1_val" AS "v1"
    FROM
      "verdict_walk_0" AS "r2"
      JOIN "fact_parent_2" AS "s3" ON "s3"."t2_type_code" = "r2"."k1"
      AND "s3"."t2_val" = "r2"."v1"
  )
SELECT
  1
FROM
  "verdict_walk_0" AS "r4"
WHERE
  "r4"."k0" = 1
  AND "r4"."v0" = ?1
  AND "r4"."k1" = 1
  AND "r4"."v1" = ?2
-- Parameters: ["alice","orphan"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"}]
