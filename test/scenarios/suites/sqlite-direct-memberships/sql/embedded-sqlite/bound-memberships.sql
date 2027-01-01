SELECT DISTINCT
  16 AS "t0_typeCode",
  "s1"."team_id" AS "t0_val"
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
UNION
SELECT
  16 AS "t0_typeCode",
  ?2 AS "t0_val"
WHERE
  ?3 = ?1
-- Parameters: ["alice","infra","alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"context-term","factIndex":0,"argumentPosition":1,"encodedComponent":"val"},{"kind":"context-term","factIndex":0,"argumentPosition":0,"encodedComponent":"val"}]
