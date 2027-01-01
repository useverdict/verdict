"d"."id" IS NOT NULL
AND EXISTS (
  WITH RECURSIVE -- Recursive predicate: readable/2
    "verdict_walk_0" ("v0", "v1") AS (
      SELECT
        "s1"."actor" AS "v0",
        "s1"."resource" AS "v1"
      FROM
        "grants" AS "s1"
      WHERE
        "s1"."actor" >= ''
        AND CASE typeof("s1"."actor")
          WHEN 'text' THEN 1
          WHEN 'null' THEN 0
          ELSE json('')
        END
        AND CASE typeof("s1"."resource")
          WHEN 'text' THEN 1
          WHEN 'null' THEN 0
          ELSE json('')
        END
      UNION
      SELECT
        "r2"."v0" AS "v0",
        "s3"."child" AS "v1"
      FROM
        "verdict_walk_0" AS "r2"
        JOIN "parents" AS "s3" ON "s3"."parent" COLLATE BINARY = "r2"."v1"
      WHERE
        "s3"."child" >= ''
        AND CASE typeof("s3"."child")
          WHEN 'text' THEN 1
          WHEN 'null' THEN 0
          ELSE json('')
        END
        AND CASE typeof("s3"."parent")
          WHEN 'text' THEN 1
          WHEN 'null' THEN 0
          ELSE json('')
        END
    )
  SELECT
    1
  FROM
    "verdict_walk_0" AS "r4"
  WHERE
    "r4"."v0" = ?2
    AND "r4"."v1" = "d"."id"
    AND NOT (
      (
        'alice' = ?2
        AND 'blocked' = "d"."id"
      )
    )
)
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"}]
