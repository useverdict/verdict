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
      (
        SELECT
          "seed5"."v0",
          "seed5"."v1"
        FROM
          "verdict_walk_0" AS "w4"
          CROSS JOIN LATERAL (
            SELECT
              "rel_grant_3"."actor" COLLATE "C" AS "v0",
              $1::text COLLATE "C" AS "v1"
            FROM
              "public"."grants" AS "rel_grant_3"
            WHERE
              "rel_grant_3"."actor" = $2::text
              AND "rel_grant_3"."folder" = "w4"."node"
            LIMIT
              1
          ) AS "seed5"
      ) AS "r6"
    WHERE
      "r6"."v0" = $2::text
      AND "r6"."v1" = $1::text
  ) AS result
-- Parameters: ["orphan","alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"}]
