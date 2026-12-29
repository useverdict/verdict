"d"."id" IS NOT NULL
AND EXISTS (
  WITH RECURSIVE
    "verdict_walk_0" ("node") AS (
      SELECT
        "d"."id" COLLATE "C" AS "node"
      WHERE
        "d"."id" IS NOT NULL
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
            "s4"."actor" COLLATE "C" AS "t0_value",
            "d"."id" COLLATE "C" AS "t1_value"
          FROM
            "public"."grants" AS "s4"
          WHERE
            "s4"."actor" IS NOT NULL
            AND "s4"."resource" IS NOT NULL
            AND "s4"."resource" = "w5"."node"
          OFFSET
            0
        ) AS "seed6"
    ) AS "r7"
  WHERE
    NOT (
      EXISTS (
        SELECT
          1
        WHERE
          'alice' = "r7"."t0_value"
          AND 'read' = 'read'
          AND 'blocked' = "r7"."t1_value"
      )
    )
    AND "r7"."t0_value" = $2::text
    AND 'read' = 'read'
    AND "r7"."t1_value" = "d"."id"
)
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
