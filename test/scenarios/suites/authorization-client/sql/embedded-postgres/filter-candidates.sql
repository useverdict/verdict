SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY
-- Parameters: []

SAVEPOINT verdict_filter_chunk
-- Parameters: []

SELECT DISTINCT
  *
FROM
  (
    WITH RECURSIVE
      "verdict_walk_0" ("t0_value", "t1_value") AS (
        (
          SELECT
            "s1"."user_id" COLLATE "C" AS "t0_value",
            "s1"."document_id" COLLATE "C" AS "t1_value"
          FROM
            "public"."direct_grants" AS "s1"
          WHERE
            "s1"."user_id" IS NOT NULL
            AND "s1"."document_id" IS NOT NULL
            AND "s1"."user_id" = $1::text
          UNION
          SELECT
            "s2"."user_id" COLLATE "C" AS "t0_value",
            "s2"."document_id" COLLATE "C" AS "t1_value"
          FROM
            "public"."shared_grants" AS "s2"
          WHERE
            "s2"."user_id" IS NOT NULL
            AND "s2"."document_id" IS NOT NULL
            AND "s2"."user_id" = $1::text
        )
        UNION
        SELECT
          "hop6"."t0_value",
          "hop6"."t1_value"
        FROM
          "verdict_walk_0" AS "w5"
          CROSS JOIN LATERAL (
            SELECT
              "w5"."t0_value" COLLATE "C" AS "t0_value",
              "s3"."child" COLLATE "C" AS "t1_value"
            FROM
              "public"."parents" AS "s3"
            WHERE
              "s3"."child" IS NOT NULL
              AND "s3"."parent" IS NOT NULL
              AND "w5"."t1_value" = "s3"."parent"
            OFFSET
              0
          ) AS "hop6"
      )
    SELECT DISTINCT
      'identity:Document' AS "t0_tag",
      "a7"."v0" AS "t0_value"
    FROM
      unnest($2::text[]) AS "a7" ("v0")
      CROSS JOIN unnest($2::text[]) AS "a8" ("v0")
      CROSS JOIN unnest($2::text[]) AS "a9" ("v0")
      CROSS JOIN "verdict_walk_0" AS "r10"
    WHERE
      "r10"."t1_value" = "a9"."v0"
      AND "a9"."v0" = "a8"."v0"
      AND NOT (
        EXISTS (
          SELECT
            1
          FROM
            unnest($2::text[]) AS "a11" ("v0")
            CROSS JOIN "public"."blocks" AS "s12"
          WHERE
            "s12"."user_id" IS NOT NULL
            AND "s12"."document_id" IS NOT NULL
            AND "s12"."document_id" = "a11"."v0"
            AND "s12"."user_id" = "r10"."t0_value"
            AND 'read' = 'read'
            AND "a11"."v0" = "a8"."v0"
        )
      )
      AND "a8"."v0" = "a7"."v0"
      AND "r10"."t0_value" = $1::text
      AND 'read' = 'read'
  ) AS "verdict_distinct_bindings"
-- Parameters: ["alice","{\"leaf\",\"blocked\",\"root\",\"missing\"}"]

RELEASE SAVEPOINT verdict_filter_chunk
-- Parameters: []
