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
          "r10"."t0_val" AS "t0_val",
          "r10"."t1_typeCode" AS "t1_typeCode",
          "r10"."t1_val" AS "t1_val",
          "r10"."t2_typeCode" AS "t2_typeCode",
          "r10"."t2_val" AS "t2_val"
        FROM
          (
            SELECT
              "r11"."t0_typeCode" AS "t0_typeCode",
              "r11"."t0_val" AS "t0_val",
              1 AS "t1_typeCode",
              'read' AS "t1_val",
              "r11"."t2_typeCode" AS "t2_typeCode",
              "r11"."t2_val" AS "t2_val"
            FROM
              (
                SELECT
                  "r12"."t1_type_code" AS "t0_typeCode",
                  "r12"."t1_val" AS "t0_val",
                  "r12"."t2_type_code" AS "t1_typeCode",
                  "r12"."t2_val" AS "t1_val",
                  "r12"."t3_type_code" AS "t2_typeCode",
                  "r12"."t3_val" AS "t2_val"
                FROM
                  "fact_has_role_3" AS "r12"
              ) AS "r11"
            WHERE
              "r11"."t0_typeCode" = 18
              AND "r11"."t1_typeCode" = 1
              AND "r11"."t2_typeCode" = 17
              AND "r11"."t1_val" IS 'member'
              AND "r11"."t0_val" IS ?1
              AND "r11"."t2_val" IS ?2
          ) AS "r10"
        WHERE
          "r10"."t1_val" IS ?3
      ) AS "r9"
  )
-- Parameters: ["u","o","read"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Organisation"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"}]
