"d"."id" IS NOT NULL
AND EXISTS (
  WITH RECURSIVE
    "verdict_walk_0" ("node") AS (
      SELECT
        "d"."id" COLLATE "C" AS "node"
      WHERE
        "d"."id" IS NOT NULL
      UNION
      SELECT
        "rel_parent_2"."parent"
      FROM
        "verdict_walk_0" AS "w1"
        JOIN "public"."parents" AS "rel_parent_2" ON "rel_parent_2"."child" = "w1"."node"
      WHERE
        "rel_parent_2"."parent" IS NOT NULL
    ) (
      SELECT
        1
      FROM
        (
          SELECT
            "rel_grant_3"."actor" COLLATE "C" AS "v0",
            "d"."id" COLLATE "C" AS "v1"
          FROM
            "public"."grants" AS "rel_grant_3"
            JOIN "verdict_walk_0" AS "w4" ON "rel_grant_3"."resource" = "w4"."node"
          WHERE
            "rel_grant_3"."actor" = $2::text
        ) AS "r5"
      WHERE
        "r5"."v1" = "d"."id"
    )
  EXCEPT
  (
    SELECT
      1
    WHERE
      'alice' = $2::text
      AND 'blocked' = "d"."id"
  )
)
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
