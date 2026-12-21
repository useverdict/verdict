SELECT
  "r1"."t1_typeCode" AS "t0_typeCode",
  CASE
    WHEN "r1"."t1_typeCode" = 3 THEN CAST(CAST("r1"."t1_val" AS INTEGER) AS TEXT)
    ELSE "r1"."t1_val"
  END AS "t0_val"
FROM
  (
    SELECT
      "t0" AS "t0_typeCode",
      "v0" AS "t0_val",
      "t1" AS "t1_typeCode",
      "v1" AS "t1_val"
    FROM
      (
        SELECT
          17 AS "t0",
          "application_source"."user_id" COLLATE BINARY AS "v0",
          16 AS "t1",
          "application_source"."team_id" COLLATE BINARY AS "v1"
        FROM
          "main"."memberships" AS "application_source"
        WHERE
          "application_source"."user_id" IS NOT NULL
          AND "application_source"."team_id" IS NOT NULL
          AND CASE
            WHEN NOT (
              "application_source"."user_id" IS NOT NULL
              AND "application_source"."team_id" IS NOT NULL
            ) THEN 0
            WHEN typeof("application_source"."user_id") = 'text'
            AND typeof("application_source"."team_id") = 'text' THEN 1
            ELSE json_extract('invalid SQLite source value', '$')
          END
      )
    UNION
    SELECT
      column1 AS "t0_typeCode",
      CAST(column2 AS TEXT) AS "t0_val",
      column3 AS "t1_typeCode",
      CAST(column4 AS TEXT) AS "t1_val"
    FROM
      (
        VALUES
          (?1, ?2, ?3, ?4)
      )
  ) AS "r1"
WHERE
  "r1"."t0_typeCode" IS 17
  AND "r1"."t0_val" IS ?5
-- Parameters: [17,"alice",16,"infra","alice"]
-- Parameter origins: [{"kind":"context-term","factIndex":0,"argumentPosition":0,"encodedComponent":"typeCode"},{"kind":"context-term","factIndex":0,"argumentPosition":0,"encodedComponent":"val"},{"kind":"context-term","factIndex":0,"argumentPosition":1,"encodedComponent":"typeCode"},{"kind":"context-term","factIndex":0,"argumentPosition":1,"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"}]
