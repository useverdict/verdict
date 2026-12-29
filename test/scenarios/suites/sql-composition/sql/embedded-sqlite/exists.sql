"d"."id" IS NOT NULL
AND EXISTS (
  WITH RECURSIVE -- Recursive predicate: readable/2
    "verdict_walk_0" ("t0_value", "t1_value") AS (
      SELECT
        "s1"."actor" AS "t0_value",
        "s1"."resource" AS "t1_value"
      FROM
        "grants" AS "s1"
      WHERE
        "s1"."actor" >= ''
        AND CASE
          WHEN "s1"."actor" IS NULL THEN 0
          WHEN typeof("s1"."actor") = 'text' THEN 1
          ELSE json('invalid SQLite source value')
        END
        AND "s1"."resource" IS NOT NULL
        AND CASE
          WHEN "s1"."resource" IS NULL THEN 0
          WHEN typeof("s1"."resource") = 'text' THEN 1
          ELSE json('invalid SQLite source value')
        END
      UNION
      SELECT
        "r3"."t0_value" AS "t0_value",
        "s2"."child" AS "t1_value"
      FROM
        "parents" AS "s2"
        CROSS JOIN "verdict_walk_0" AS "r3"
      WHERE
        "s2"."child" >= ''
        AND CASE
          WHEN "s2"."child" IS NULL THEN 0
          WHEN typeof("s2"."child") = 'text' THEN 1
          ELSE json('invalid SQLite source value')
        END
        AND "s2"."parent" IS NOT NULL
        AND CASE
          WHEN "s2"."parent" IS NULL THEN 0
          WHEN typeof("s2"."parent") = 'text' THEN 1
          ELSE json('invalid SQLite source value')
        END
        AND "r3"."t1_value" = "s2"."parent"
    )
  SELECT
    1
  FROM
    "verdict_walk_0" AS "r4"
  WHERE
    NOT (
      EXISTS (
        SELECT
          1
        WHERE
          'alice' = "r4"."t0_value"
          AND 'read' = 'read'
          AND 'blocked' = "r4"."t1_value"
      )
    )
    AND "r4"."t0_value" = ?2
    AND 'read' = 'read'
    AND "r4"."t1_value" = "d"."id"
)
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"}]
