SELECT
  1 AS "unit"
WHERE
  EXISTS (
    SELECT
      1 AS "unit"
    FROM
      (
        SELECT
          "r35"."t0_typeCode" AS "t0_typeCode",
          "r35"."t0_val" AS "t0_val",
          "r35"."t1_typeCode" AS "t1_typeCode",
          "r35"."t1_val" AS "t1_val",
          "r35"."t2_typeCode" AS "t2_typeCode",
          "r35"."t2_val" AS "t2_val"
        FROM
          (
            SELECT
              "r38"."t0_typeCode" AS "t0_typeCode",
              "r38"."t0_val" AS "t0_val",
              1 AS "t1_typeCode",
              'read' AS "t1_val",
              "r36"."t0_typeCode" AS "t2_typeCode",
              "r36"."t0_val" AS "t2_val"
            FROM
              (
                SELECT
                  "r37"."t1_type_code" AS "t0_typeCode",
                  "r37"."t1_val" AS "t0_val",
                  "r37"."t2_type_code" AS "t1_typeCode",
                  "r37"."t2_val" AS "t1_val"
                FROM
                  "fact_task_2" AS "r37"
              ) AS "r36",
              (
                SELECT
                  "r41"."t0_typeCode" AS "t0_typeCode",
                  "r41"."t0_val" AS "t0_val",
                  1 AS "t1_typeCode",
                  'read' AS "t1_val",
                  "r39"."t0_typeCode" AS "t2_typeCode",
                  "r39"."t0_val" AS "t2_val"
                FROM
                  (
                    SELECT
                      "r40"."t1_type_code" AS "t0_typeCode",
                      "r40"."t1_val" AS "t0_val",
                      "r40"."t2_type_code" AS "t1_typeCode",
                      "r40"."t2_val" AS "t1_val"
                    FROM
                      "fact_meeting_2" AS "r40"
                  ) AS "r39",
                  (
                    SELECT
                      "r42"."t1_typeCode" AS "t0_typeCode",
                      "r42"."t1_val" AS "t0_val",
                      1 AS "t1_typeCode",
                      'read' AS "t1_val",
                      "r42"."t0_typeCode" AS "t2_typeCode",
                      "r42"."t0_val" AS "t2_val"
                    FROM
                      (
                        SELECT
                          "r43"."t1_type_code" AS "t0_typeCode",
                          "r43"."t1_val" AS "t0_val",
                          "r43"."t2_type_code" AS "t1_typeCode",
                          "r43"."t2_val" AS "t1_val"
                        FROM
                          "fact_household_member_2" AS "r43"
                      ) AS "r42"
                    WHERE
                      "r42"."t0_typeCode" = 17
                      AND "r42"."t1_typeCode" = 20
                      AND "r42"."t1_val" IS ?1
                  ) AS "r41"
                WHERE
                  "r39"."t0_typeCode" = 18
                  AND "r39"."t1_typeCode" = 17
                  AND "r39"."t1_typeCode" IS "r41"."t2_typeCode"
                  AND "r39"."t1_val" IS "r41"."t2_val"
              ) AS "r38"
            WHERE
              "r36"."t0_typeCode" = 19
              AND "r36"."t1_typeCode" = 18
              AND "r36"."t0_val" IS ?2
              AND "r36"."t1_typeCode" IS "r38"."t2_typeCode"
              AND "r36"."t1_val" IS "r38"."t2_val"
          ) AS "r35"
        WHERE
          "r35"."t1_val" IS ?3
      ) AS "r34"
  )
-- Parameters: ["carol","agenda","read"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Task"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"}]
