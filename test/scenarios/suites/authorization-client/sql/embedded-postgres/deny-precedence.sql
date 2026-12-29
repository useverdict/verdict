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
          "hop3"."node"
        FROM
          "verdict_walk_0" AS "w1"
          CROSS JOIN LATERAL (
            SELECT
              "s2"."parent" AS "node"
            FROM
              "public"."parents" AS "s2"
            WHERE
              "s2"."child" IS NOT NULL
              AND "s2"."parent" IS NOT NULL
              AND "s2"."child" = "w1"."node"
            OFFSET
              0
          ) AS "hop3"
      )
    SELECT
      1
    FROM
      (
        SELECT
          "seed6"."t0_value",
          "seed6"."t1_value"
        FROM
          "verdict_walk_0" AS "w5"
          CROSS JOIN LATERAL (
            SELECT
              "s4"."user_id" COLLATE "C" AS "t0_value",
              $1::text COLLATE "C" AS "t1_value"
            FROM
              "public"."direct_grants" AS "s4"
            WHERE
              "s4"."user_id" IS NOT NULL
              AND "s4"."document_id" IS NOT NULL
              AND "s4"."document_id" = "w5"."node"
            OFFSET
              0
          ) AS "seed6"
        UNION
        SELECT
          "seed9"."t0_value",
          "seed9"."t1_value"
        FROM
          "verdict_walk_0" AS "w8"
          CROSS JOIN LATERAL (
            SELECT
              "s7"."user_id" COLLATE "C" AS "t0_value",
              $1::text COLLATE "C" AS "t1_value"
            FROM
              "public"."shared_grants" AS "s7"
            WHERE
              "s7"."user_id" IS NOT NULL
              AND "s7"."document_id" IS NOT NULL
              AND "s7"."document_id" = "w8"."node"
            OFFSET
              0
          ) AS "seed9"
      ) AS "r10"
    WHERE
      NOT (
        EXISTS (
          SELECT
            1
          FROM
            "public"."blocks" AS "s11"
          WHERE
            "s11"."user_id" IS NOT NULL
            AND "s11"."document_id" IS NOT NULL
            AND "s11"."user_id" = "r10"."t0_value"
            AND 'read' = 'read'
            AND "s11"."document_id" = "r10"."t1_value"
        )
      )
      AND "r10"."t0_value" = $2::text
      AND 'read' = 'read'
      AND "r10"."t1_value" = $1::text
  ) AS result
-- Parameters: ["blocked","alice"]
