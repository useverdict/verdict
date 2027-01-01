SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY
-- Parameters: []

SAVEPOINT verdict_filter_chunk
-- Parameters: []

WITH RECURSIVE
  "verdict_walk_0" ("v0", "v1") AS (
    (
      SELECT
        "rel_direct_grant_1"."user_id" COLLATE "C" AS "v0",
        "rel_direct_grant_1"."document_id" COLLATE "C" AS "v1"
      FROM
        "public"."direct_grants" AS "rel_direct_grant_1"
      WHERE
        "rel_direct_grant_1"."document_id" IS NOT NULL
        AND "rel_direct_grant_1"."user_id" = $1::text
      UNION
      SELECT
        "rel_shared_grant_2"."user_id" COLLATE "C" AS "v0",
        "rel_shared_grant_2"."document_id" COLLATE "C" AS "v1"
      FROM
        "public"."shared_grants" AS "rel_shared_grant_2"
      WHERE
        "rel_shared_grant_2"."document_id" IS NOT NULL
        AND "rel_shared_grant_2"."user_id" = $1::text
    )
    UNION
    SELECT
      "r3"."v0" COLLATE "C" AS "v0",
      "rel_parent_4"."child" COLLATE "C" AS "v1"
    FROM
      "verdict_walk_0" AS "r3"
      JOIN "public"."parents" AS "rel_parent_4" ON "rel_parent_4"."parent" = "r3"."v1"
    WHERE
      "rel_parent_4"."child" IS NOT NULL
  )
SELECT DISTINCT
  'identity:Document' AS "t0_tag",
  "r5"."v1" AS "t0_value"
FROM
  "verdict_walk_0" AS "r5"
  JOIN unnest($2::text[]) AS "a6" ("v0") ON "a6"."v0" = "r5"."v1"
WHERE
  "r5"."v0" = $1::text
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        "public"."blocks" AS "rel_blocked_7"
        CROSS JOIN unnest($2::text[]) AS "a8" ("v0")
      WHERE
        "rel_blocked_7"."user_id" = $1::text
        AND "rel_blocked_7"."document_id" = "r5"."v1"
        AND "a8"."v0" = "r5"."v1"
    )
  )
-- Parameters: ["alice","{\"leaf\",\"blocked\",\"root\",\"missing\"}"]

RELEASE SAVEPOINT verdict_filter_chunk
-- Parameters: []
