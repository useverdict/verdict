WITH RECURSIVE
  verdict_walk (node) AS (
    SELECT
      $3::text COLLATE "C"
    WHERE
      $2::text COLLATE "C" = $4::text
    UNION
    SELECT
      s."parent" COLLATE "C"
    FROM
      verdict_walk AS path
      JOIN "public"."parents" AS s ON s."child" COLLATE "C" = path.node
    WHERE
      s."parent" IS NOT NULL
  )
SELECT
  EXISTS (
    SELECT
      1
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
          $2::text COLLATE "C" = $5::text
          AND s."user_id" COLLATE "C" = $1::text
          AND s."document_id" COLLATE "C" = $3::text
      )
  ) AS result
-- Parameters: ["alice","read","blocked","read","read"]
