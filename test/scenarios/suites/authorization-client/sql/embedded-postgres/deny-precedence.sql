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
              "rel_direct_grant_3"."user_id" COLLATE "C" AS "v0",
              $1::text COLLATE "C" AS "v1"
            FROM
              "public"."direct_grants" AS "rel_direct_grant_3"
            WHERE
              "rel_direct_grant_3"."user_id" = $2::text
              AND "rel_direct_grant_3"."document_id" = "w4"."node"
            LIMIT
              1
          ) AS "seed5"
        UNION
        SELECT
          "seed8"."v0",
          "seed8"."v1"
        FROM
          "verdict_walk_0" AS "w7"
          CROSS JOIN LATERAL (
            SELECT
              "rel_shared_grant_6"."user_id" COLLATE "C" AS "v0",
              $1::text COLLATE "C" AS "v1"
            FROM
              "public"."shared_grants" AS "rel_shared_grant_6"
            WHERE
              "rel_shared_grant_6"."user_id" = $2::text
              AND "rel_shared_grant_6"."document_id" = "w7"."node"
            LIMIT
              1
          ) AS "seed8"
      ) AS "r9"
    WHERE
      "r9"."v0" = $2::text
      AND "r9"."v1" = $1::text
      AND NOT (
        EXISTS (
          SELECT
            1
          FROM
            "public"."blocks" AS "rel_blocked_10"
          WHERE
            "rel_blocked_10"."user_id" = $2::text
            AND "rel_blocked_10"."document_id" = $1::text
        )
      )
  ) AS result
-- Parameters: ["blocked","alice"]
