SELECT DISTINCT
  *
FROM
  (
    WITH RECURSIVE
      verdict_walk (node) AS (
        SELECT
          s."document_id"::text COLLATE "C"
        FROM
          "public"."direct_grants" AS s
        WHERE
          $2::text COLLATE "C" = $3::text
          AND s."user_id" COLLATE "C" = $1::text
          AND s."document_id" IS NOT NULL
        UNION
        SELECT
          s."document_id"::text COLLATE "C"
        FROM
          "public"."shared_grants" AS s
        WHERE
          $2::text COLLATE "C" = $3::text
          AND s."user_id" COLLATE "C" = $1::text
          AND s."document_id" IS NOT NULL
        UNION
        SELECT
          s."child" COLLATE "C"
        FROM
          verdict_walk AS path
          JOIN "public"."parents" AS s ON s."parent" COLLATE "C" = path.node
        WHERE
          s."child" IS NOT NULL
      )
    SELECT
      E'identity:Document'::text AS t0_tag,
      path.node AS t0_value
    FROM
      verdict_walk AS path
    WHERE
      NOT EXISTS (
        SELECT
          1
        FROM
          "public"."blocks" AS s
        WHERE
          $2::text COLLATE "C" = $4::text
          AND s."user_id" COLLATE "C" = $1::text
          AND s."document_id" COLLATE "C" = path.node
      )
  ) AS "verdict_distinct_bindings"
-- Parameters: ["alice","read","read","read"]
