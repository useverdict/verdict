SELECT
  1
FROM
  "main"."memberships" AS "s1"
WHERE
  "s1"."user_id" >= ''
  AND CASE
    WHEN "s1"."user_id" IS NULL THEN 0
    WHEN typeof("s1"."user_id") = 'text' THEN 1
    ELSE json('invalid SQLite source value')
  END
  AND "s1"."team_id" IS NOT NULL
  AND CASE
    WHEN "s1"."team_id" IS NULL THEN 0
    WHEN typeof("s1"."team_id") = 'text' THEN 1
    ELSE json('invalid SQLite source value')
  END
  AND (
    EXISTS (
      SELECT
        1
      FROM
        "main"."grants" AS "s2"
      WHERE
        "s2"."team_id" >= ''
        AND CASE
          WHEN "s2"."team_id" IS NULL THEN 0
          WHEN typeof("s2"."team_id") = 'text' THEN 1
          ELSE json('invalid SQLite source value')
        END
        AND "s2"."action" IS NOT NULL
        AND CASE
          WHEN "s2"."action" IS NULL THEN 0
          WHEN typeof("s2"."action") = 'text' THEN 1
          ELSE json('invalid SQLite source value')
        END
        AND "s2"."team_id" COLLATE BINARY = "s1"."team_id"
        AND "s2"."action" COLLATE BINARY = 'read'
    )
    OR EXISTS (
      SELECT
        1
      WHERE
        ?1 = "s1"."team_id"
        AND ?2 = 'read'
    )
  )
  AND "s1"."user_id" COLLATE BINARY = ?3
-- Parameters: ["ops","read","alice"]
-- Parameter origins: [{"kind":"context-term","factIndex":0,"argumentPosition":0,"encodedComponent":"val"},{"kind":"context-term","factIndex":0,"argumentPosition":1,"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"}]
