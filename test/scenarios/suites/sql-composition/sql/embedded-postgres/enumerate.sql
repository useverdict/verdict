SELECT
  "value" AS "document_id"
FROM
  (
    WITH RECURSIVE
      "verdict_walk_0" ("v0", "v1") AS (
        SELECT
          "rel_grant_1"."actor" COLLATE "C" AS "v0",
          "rel_grant_1"."resource" COLLATE "C" AS "v1"
        FROM
          "public"."grants" AS "rel_grant_1"
        WHERE
          "rel_grant_1"."resource" IS NOT NULL
          AND "rel_grant_1"."actor" = $2::text
        UNION
        SELECT
          "r2"."v0" COLLATE "C" AS "v0",
          "rel_parent_3"."child" COLLATE "C" AS "v1"
        FROM
          "verdict_walk_0" AS "r2"
          JOIN "public"."parents" AS "rel_parent_3" ON "rel_parent_3"."parent" = "r2"."v1"
        WHERE
          "rel_parent_3"."child" IS NOT NULL
      ) (
        SELECT DISTINCT
          "r4"."v1" AS "value"
        FROM
          "verdict_walk_0" AS "r4"
        WHERE
          "r4"."v0" = $2::text
      )
    EXCEPT
    (
      SELECT
        'blocked' AS "value"
      WHERE
        'alice' = $2::text
    )
  ) AS verdict_values
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
