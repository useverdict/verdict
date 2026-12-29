SELECT DISTINCT
  16 AS "t0_typeCode",
  CASE
    WHEN 16 = 3 THEN printf('%lld', "s1"."team_id")
    ELSE "s1"."team_id"
  END AS "t0_val"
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
  AND "s1"."user_id" COLLATE BINARY = ?3
UNION
SELECT
  16 AS "t0_typeCode",
  CASE
    WHEN 16 = 3 THEN printf('%lld', ?2)
    ELSE ?2
  END AS "t0_val"
WHERE
  ?1 = ?3
-- Parameters: ["alice","infra","alice"]
-- Parameter origins: [{"kind":"context-term","factIndex":0,"argumentPosition":0,"encodedComponent":"val"},{"kind":"context-term","factIndex":0,"argumentPosition":1,"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"}]
