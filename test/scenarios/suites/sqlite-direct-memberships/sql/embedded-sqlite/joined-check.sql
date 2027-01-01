SELECT
  1
FROM
  "main"."memberships" AS "s1"
WHERE
  "s1"."user_id" >= ''
  AND CASE typeof("s1"."user_id")
    WHEN 'text' THEN 1
    WHEN 'null' THEN 0
    ELSE json('')
  END
  AND CASE typeof("s1"."team_id")
    WHEN 'text' THEN 1
    WHEN 'null' THEN 0
    ELSE json('')
  END
  AND "s1"."user_id" COLLATE BINARY = ?1
  AND (
    EXISTS (
      SELECT
        1
      FROM
        "main"."grants" AS "s2"
      WHERE
        "s2"."team_id" >= ''
        AND CASE typeof("s2"."team_id")
          WHEN 'text' THEN 1
          WHEN 'null' THEN 0
          ELSE json('')
        END
        AND CASE typeof("s2"."action")
          WHEN 'text' THEN 1
          WHEN 'null' THEN 0
          ELSE json('')
        END
        AND "s2"."team_id" COLLATE BINARY = "s1"."team_id"
        AND "s2"."action" COLLATE BINARY = 'read'
    )
    OR (
      ?2 = "s1"."team_id"
      AND ?3 = 'read'
    )
  )
-- Parameters: ["alice","ops","read"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"context-term","factIndex":0,"argumentPosition":0,"encodedComponent":"val"},{"kind":"context-term","factIndex":0,"argumentPosition":1,"encodedComponent":"val"}]
