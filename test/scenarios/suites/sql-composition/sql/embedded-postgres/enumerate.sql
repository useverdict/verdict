SELECT
  "value" AS "document_id"
FROM
  (
    WITH RECURSIVE
      "verdict_walk_0" ("t0_value", "t1_value") AS (
        SELECT
          "s1"."actor" COLLATE "C" AS "t0_value",
          "s1"."resource" COLLATE "C" AS "t1_value"
        FROM
          "public"."grants" AS "s1"
        WHERE
          "s1"."actor" IS NOT NULL
          AND "s1"."resource" IS NOT NULL
          AND "s1"."actor" = $2::text
        UNION
        SELECT
          "hop5"."t0_value",
          "hop5"."t1_value"
        FROM
          "verdict_walk_0" AS "w4"
          CROSS JOIN LATERAL (
            SELECT
              "w4"."t0_value" COLLATE "C" AS "t0_value",
              "s2"."child" COLLATE "C" AS "t1_value"
            FROM
              "public"."parents" AS "s2"
            WHERE
              "s2"."child" IS NOT NULL
              AND "s2"."parent" IS NOT NULL
              AND "w4"."t1_value" = "s2"."parent"
            OFFSET
              0
          ) AS "hop5"
      )
    SELECT DISTINCT
      "r6"."t1_value" AS "value"
    FROM
      "verdict_walk_0" AS "r6"
    WHERE
      NOT (
        EXISTS (
          SELECT
            1
          WHERE
            'alice' = "r6"."t0_value"
            AND 'read' = 'read'
            AND 'blocked' = "r6"."t1_value"
        )
      )
      AND "r6"."t0_value" = $2::text
      AND 'read' = 'read'
  ) AS verdict_values
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
