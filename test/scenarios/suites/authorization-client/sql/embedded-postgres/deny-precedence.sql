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
      ) (
        SELECT
          1
        WHERE
          EXISTS (
            SELECT
              1
            FROM
              (
                SELECT
                  "rel_direct_grant_3"."user_id" COLLATE "C" AS "v0",
                  $1::text COLLATE "C" AS "v1"
                FROM
                  "public"."direct_grants" AS "rel_direct_grant_3"
                  JOIN "verdict_walk_0" AS "w4" ON "rel_direct_grant_3"."document_id" = "w4"."node"
                WHERE
                  "rel_direct_grant_3"."user_id" = $2::text
                UNION
                SELECT
                  "rel_shared_grant_5"."user_id" COLLATE "C" AS "v0",
                  $1::text COLLATE "C" AS "v1"
                FROM
                  "public"."shared_grants" AS "rel_shared_grant_5"
                  JOIN "verdict_walk_0" AS "w6" ON "rel_shared_grant_5"."document_id" = "w6"."node"
                WHERE
                  "rel_shared_grant_5"."user_id" = $2::text
              ) AS "r7"
          )
      )
    EXCEPT
    (
      SELECT
        1
      WHERE
        EXISTS (
          SELECT
            1
          FROM
            "public"."blocks" AS "rel_blocked_8"
          WHERE
            "rel_blocked_8"."user_id" = $2::text
            AND "rel_blocked_8"."document_id" = $1::text
        )
    )
  ) AS result
-- Parameters: ["blocked","alice"]
