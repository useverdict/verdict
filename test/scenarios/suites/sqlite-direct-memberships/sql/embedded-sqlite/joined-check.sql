SELECT
  1 AS "unit"
WHERE
  EXISTS (
    SELECT
      1 AS "unit"
    FROM
      (
        SELECT
          "r10"."t0_typeCode" AS "t0_typeCode",
          "r10"."t0_val" AS "t0_val"
        FROM
          (
            SELECT
              "r11"."t0" AS "t0_typeCode",
              "r11"."v0" AS "t0_val",
              "r11"."t1" AS "t1_typeCode",
              "r11"."v1" AS "t1_val"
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
              ) AS "r11"
          ) AS "r10",
          (
            SELECT
              "r13"."t0_typeCode" AS "t0_typeCode",
              "r13"."t0_val" AS "t0_val",
              "r13"."t1_typeCode" AS "t1_typeCode",
              "r13"."t1_val" AS "t1_val"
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
                      16 AS "t0",
                      "application_source"."team_id" COLLATE BINARY AS "v0",
                      1 AS "t1",
                      "application_source"."action" COLLATE BINARY AS "v1"
                    FROM
                      "main"."grants" AS "application_source"
                    WHERE
                      "application_source"."team_id" IS NOT NULL
                      AND "application_source"."action" IS NOT NULL
                      AND CASE
                        WHEN NOT (
                          "application_source"."team_id" IS NOT NULL
                          AND "application_source"."action" IS NOT NULL
                        ) THEN 0
                        WHEN typeof("application_source"."team_id") = 'text'
                        AND typeof("application_source"."action") = 'text' THEN 1
                        ELSE json_extract('invalid SQLite source value', '$')
                      END
                  )
                UNION ALL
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
              ) AS "r13"
          ) AS "r12"
        WHERE
          "r10"."t0_typeCode" IS 17
          AND "r10"."t0_val" IS ?5
          AND "r12"."t1_typeCode" IS 1
          AND "r12"."t1_val" IS ?6
          AND "r10"."t1_typeCode" IS "r12"."t0_typeCode"
          AND "r10"."t1_val" IS "r12"."t0_val"
      ) AS "r9"
  )
-- Parameters: [16,"ops",1,"read","alice","read"]
-- Parameter origins: [{"kind":"context-term","factIndex":0,"argumentPosition":0,"encodedComponent":"typeCode"},{"kind":"context-term","factIndex":0,"argumentPosition":0,"encodedComponent":"val"},{"kind":"context-term","factIndex":0,"argumentPosition":1,"encodedComponent":"typeCode"},{"kind":"context-term","factIndex":0,"argumentPosition":1,"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:0","value":{"kind":"constant","value":"read"}},"encodedComponent":"val"}]
