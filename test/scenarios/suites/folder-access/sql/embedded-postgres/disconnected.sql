SELECT
  EXISTS (
    WITH RECURSIVE
      "verdict_walk_0" ("node") AS (
        SELECT
          $1::text COLLATE "C" AS "node"
        WHERE
          $1::text IS NOT NULL
        UNION
        SELECT
          "rel_parent_2"."parent"
        FROM
          "verdict_walk_0" AS "w1"
          JOIN "public"."parents" AS "rel_parent_2" ON "rel_parent_2"."child" = "w1"."node"
        WHERE
          "rel_parent_2"."parent" IS NOT NULL
      )
    SELECT
      1
    FROM
      "public"."grants" AS "rel_grant_3"
      JOIN "verdict_walk_0" AS "w4" ON "rel_grant_3"."folder" = "w4"."node"
    WHERE
      "rel_grant_3"."actor" = $2::text
  ) AS result
-- Parameters: ["orphan","alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"}]
