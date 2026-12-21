SELECT
  "value" AS "document_id"
FROM
  (
    SELECT DISTINCT
      CAST("t0_val" AS TEXT) AS "value"
    FROM
      (
        WITH RECURSIVE
          "fixedpoint_0" (
            "member",
            "t0_typeCode",
            "t0_val",
            "t1_typeCode",
            "t1_val"
          ) AS (
            SELECT
              '["readable",2]' AS "member",
              NULL AS "t0_typeCode",
              NULL AS "t0_val",
              NULL AS "t1_typeCode",
              NULL AS "t1_val"
            WHERE
              0
            UNION
            SELECT
              '["readable",2]' AS "member",
              "r1"."t0_typeCode" AS "t0_typeCode",
              "r1"."t0_val" AS "t0_val",
              "r1"."t1_typeCode" AS "t1_typeCode",
              "r1"."t1_val" AS "t1_val"
            FROM
              "relation_1" AS "r1"
            UNION
            SELECT
              '["readable",2]' AS "member",
              "r3"."t0_typeCode" AS "t0_typeCode",
              "r3"."t0_val" AS "t0_val",
              "r2"."t0_typeCode" AS "t1_typeCode",
              "r2"."t0_val" AS "t1_val"
            FROM
              "relation_2" AS "r2",
              "fixedpoint_0" AS "r3"
            WHERE
              "r3"."member" = '["readable",2]'
              AND "r2"."t1_typeCode" IS "r3"."t1_typeCode"
              AND "r2"."t1_val" IS "r3"."t1_val"
          ),
          "relation_0" AS (
            SELECT
              "t0_typeCode",
              "t0_val",
              "t1_typeCode",
              "t1_val"
            FROM
              "fixedpoint_0"
            WHERE
              "member" = '["readable",2]'
          ),
          "relation_1" AS (
            SELECT
              "r4"."t0" AS "t0_typeCode",
              "r4"."v0" AS "t0_val",
              "r4"."t1" AS "t1_typeCode",
              "r4"."v1" AS "t1_val"
            FROM
              (
                SELECT DISTINCT
                  *
                FROM
                  (
                    SELECT
                      17 AS "t0",
                      "application_source"."actor" COLLATE BINARY AS "v0",
                      16 AS "t1",
                      "application_source"."resource" COLLATE BINARY AS "v1"
                    FROM
                      "main"."grants" AS "application_source"
                    WHERE
                      "application_source"."actor" IS NOT NULL
                      AND "application_source"."resource" IS NOT NULL
                      AND CASE
                        WHEN NOT (
                          "application_source"."actor" IS NOT NULL
                          AND "application_source"."resource" IS NOT NULL
                        ) THEN 0
                        WHEN typeof("application_source"."actor") = 'text'
                        AND typeof("application_source"."resource") = 'text' THEN 1
                        ELSE json_extract('invalid SQLite source value', '$')
                      END
                  )
              ) AS "r4"
          ),
          "relation_2" AS (
            SELECT
              "r5"."t0" AS "t0_typeCode",
              "r5"."v0" AS "t0_val",
              "r5"."t1" AS "t1_typeCode",
              "r5"."v1" AS "t1_val"
            FROM
              (
                SELECT DISTINCT
                  *
                FROM
                  (
                    SELECT
                      16 AS "t0",
                      "application_source"."child" COLLATE BINARY AS "v0",
                      16 AS "t1",
                      "application_source"."parent" COLLATE BINARY AS "v1"
                    FROM
                      "main"."parents" AS "application_source"
                    WHERE
                      "application_source"."child" IS NOT NULL
                      AND "application_source"."parent" IS NOT NULL
                      AND CASE
                        WHEN NOT (
                          "application_source"."child" IS NOT NULL
                          AND "application_source"."parent" IS NOT NULL
                        ) THEN 0
                        WHEN typeof("application_source"."child") = 'text'
                        AND typeof("application_source"."parent") = 'text' THEN 1
                        ELSE json_extract('invalid SQLite source value', '$')
                      END
                  )
              ) AS "r5"
          ),
          "relation_3" AS (
            SELECT
              "r6"."t0_typeCode" AS "t0_typeCode",
              "r6"."t0_val" AS "t0_val",
              "r6"."t1_typeCode" AS "t1_typeCode",
              "r6"."t1_val" AS "t1_val",
              "r6"."t2_typeCode" AS "t2_typeCode",
              "r6"."t2_val" AS "t2_val"
            FROM
              (
                SELECT
                  "r7"."t0_typeCode" AS "t0_typeCode",
                  "r7"."t0_val" AS "t0_val",
                  1 AS "t1_typeCode",
                  ?2 AS "t1_val",
                  "r7"."t1_typeCode" AS "t2_typeCode",
                  "r7"."t1_val" AS "t2_val"
                FROM
                  "relation_0" AS "r7"
              ) AS "r6"
            WHERE
              "r6"."t0_typeCode" IS 17
              AND "r6"."t0_val" IS ?3
              AND "r6"."t1_val" IS ?4
          ),
          "relation_5" AS (
            SELECT
              "r9"."t0_typeCode" AS "t0_typeCode",
              "r9"."t0_val" AS "t0_val",
              "r9"."t1_typeCode" AS "t1_typeCode",
              "r9"."t1_val" AS "t1_val",
              "r9"."t2_typeCode" AS "t2_typeCode",
              "r9"."t2_val" AS "t2_val"
            FROM
              (
                SELECT
                  "r10"."t3_typeCode" AS "t0_typeCode",
                  "r10"."t3_val" AS "t0_val",
                  "r10"."t4_typeCode" AS "t1_typeCode",
                  "r10"."t4_val" AS "t1_val",
                  "r10"."t5_typeCode" AS "t2_typeCode",
                  "r10"."t5_val" AS "t2_val"
                FROM
                  (
                    SELECT
                      "r11"."t0_typeCode" AS "t0_typeCode",
                      "r11"."t0_val" AS "t0_val",
                      "r11"."t1_typeCode" AS "t1_typeCode",
                      "r11"."t1_val" AS "t1_val",
                      "r11"."t2_typeCode" AS "t2_typeCode",
                      "r11"."t2_val" AS "t2_val",
                      "r11"."t0_typeCode" AS "t3_typeCode",
                      "r11"."t0_val" AS "t3_val",
                      "r11"."t1_typeCode" AS "t4_typeCode",
                      "r11"."t1_val" AS "t4_val",
                      "r11"."t2_typeCode" AS "t5_typeCode",
                      "r11"."t2_val" AS "t5_val"
                    FROM
                      "relation_3" AS "r11"
                    WHERE
                      NOT EXISTS (
                        SELECT
                          1 AS "unit"
                        WHERE
                          "r11"."t0_typeCode" IS 17
                          AND "r11"."t0_val" IS ?5
                          AND "r11"."t1_typeCode" IS 1
                          AND "r11"."t1_val" IS ?2
                          AND "r11"."t2_typeCode" IS 16
                          AND "r11"."t2_val" IS ?6
                      )
                  ) AS "r10"
              ) AS "r9"
            WHERE
              "r9"."t0_typeCode" IS 17
              AND "r9"."t0_val" IS ?3
          )
        SELECT
          "t0_typeCode",
          CASE
            WHEN "t0_typeCode" = 3 THEN CAST(CAST("t0_val" AS INTEGER) AS TEXT)
            ELSE "t0_val"
          END AS "t0_val"
        FROM
          (
            SELECT
              "r13"."t2_typeCode" AS "t0_typeCode",
              "r13"."t2_val" AS "t0_val"
            FROM
              "relation_5" AS "r13"
            WHERE
              "r13"."t0_typeCode" IS 17
              AND "r13"."t0_val" IS ?3
              AND "r13"."t2_typeCode" = 16
          ) AS "integer_boundary"
      ) AS verdict_values
  ) AS verdict_values
-- Parameters: ["read","alice","read","alice","blocked"]
-- Parameter origins: [{"kind":"policy-literal","policyLiteral":{"id":"literal:0","value":{"kind":"constant","value":"read"}},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:1","value":{"kind":"identity","type":"User","id":"alice"}},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:3","value":{"kind":"identity","type":"Document","id":"blocked"}},"encodedComponent":"val"}]
