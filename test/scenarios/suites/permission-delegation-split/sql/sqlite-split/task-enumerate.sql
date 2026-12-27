SELECT
  "r22"."t2_typeCode" AS "t0_typeCode",
  CASE
    WHEN "r22"."t2_typeCode" = 3 THEN CAST(CAST("r22"."t2_val" AS INTEGER) AS TEXT)
    ELSE "r22"."t2_val"
  END AS "t0_val"
FROM
  (
    SELECT
      "r23"."t0_typeCode" AS "t0_typeCode",
      "r23"."t0_val" AS "t0_val",
      "r23"."t1_typeCode" AS "t1_typeCode",
      "r23"."t1_val" AS "t1_val",
      "r23"."t2_typeCode" AS "t2_typeCode",
      "r23"."t2_val" AS "t2_val"
    FROM
      (
        SELECT
          "r25"."t0_typeCode" AS "t0_typeCode",
          "r25"."t0_val" AS "t0_val",
          1 AS "t1_typeCode",
          'read' AS "t1_val",
          "r24"."t1_type_code" AS "t2_typeCode",
          "r24"."t1_val" AS "t2_val"
        FROM
          "fact_task_2" AS "r24",
          (
            SELECT
              "r27"."t0_typeCode" AS "t0_typeCode",
              "r27"."t0_val" AS "t0_val",
              1 AS "t1_typeCode",
              'read' AS "t1_val",
              "r26"."t1_type_code" AS "t2_typeCode",
              "r26"."t1_val" AS "t2_val"
            FROM
              "fact_meeting_2" AS "r26",
              (
                SELECT
                  "r28"."t2_type_code" AS "t0_typeCode",
                  "r28"."t2_val" AS "t0_val",
                  1 AS "t1_typeCode",
                  'read' AS "t1_val",
                  "r28"."t1_type_code" AS "t2_typeCode",
                  "r28"."t1_val" AS "t2_val"
                FROM
                  "fact_household_member_2" AS "r28"
                WHERE
                  "r28"."t1_type_code" = 17
                  AND "r28"."t2_type_code" = 20
                  AND "r28"."t2_val" IS ?1
              ) AS "r27"
            WHERE
              "r26"."t1_type_code" = 18
              AND "r26"."t2_type_code" = 17
              AND "r26"."t2_type_code" IS "r27"."t2_typeCode"
              AND "r26"."t2_val" IS "r27"."t2_val"
          ) AS "r25"
        WHERE
          "r24"."t1_type_code" = 19
          AND "r24"."t2_type_code" = 18
          AND "r24"."t2_type_code" IS "r25"."t2_typeCode"
          AND "r24"."t2_val" IS "r25"."t2_val"
      ) AS "r23"
    WHERE
      "r23"."t1_val" IS ?2
  ) AS "r22"
-- Parameters: ["alice","read"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"}]
