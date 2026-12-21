SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY
-- Parameters: []

SAVEPOINT verdict_filter_chunk
-- Parameters: []

WITH RECURSIVE
  filter_candidates (node) AS (
    SELECT
      node COLLATE "C"
    FROM
      unnest($5::text::text[]) AS candidate (node)
  ),
  verdict_walk (candidate, node) AS (
    SELECT
      node,
      node
    FROM
      filter_candidates
    WHERE
      $2::text COLLATE "C" = $3::text
    UNION
    SELECT
      path.candidate,
      s."parent" COLLATE "C"
    FROM
      verdict_walk AS path
      JOIN "public"."parents" AS s ON s."child" COLLATE "C" = path.node
    WHERE
      s."parent" IS NOT NULL
  )
SELECT DISTINCT
  E'identity:Document'::text AS t0_tag,
  path.candidate AS t0_value
FROM
  verdict_walk AS path
WHERE
  (
    EXISTS (
      SELECT
        1
      FROM
        "public"."direct_grants" AS s
      WHERE
        s."user_id" COLLATE "C" = $1::text
        AND s."document_id" COLLATE "C" = path.node
    )
    OR EXISTS (
      SELECT
        1
      FROM
        "public"."shared_grants" AS s
      WHERE
        s."user_id" COLLATE "C" = $1::text
        AND s."document_id" COLLATE "C" = path.node
    )
  )
  AND NOT EXISTS (
    SELECT
      1
    FROM
      "public"."blocks" AS s
    WHERE
      $2::text COLLATE "C" = $4::text
      AND s."user_id" COLLATE "C" = $1::text
      AND s."document_id" COLLATE "C" = path.candidate
  )
-- Parameters: ["alice","read","read","read","{\"leaf\",\"blocked\",\"root\",\"missing\"}"]

RELEASE SAVEPOINT verdict_filter_chunk
-- Parameters: []
