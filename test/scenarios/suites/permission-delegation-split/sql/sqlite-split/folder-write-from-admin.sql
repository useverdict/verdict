SELECT
  1 AS "unit"
WHERE
  EXISTS (
    SELECT
      1 AS "unit"
    FROM
      (
        SELECT
          "r15"."t0_typeCode" AS "t0_typeCode",
          "r15"."t0_val" AS "t0_val",
          "r15"."t1_typeCode" AS "t1_typeCode",
          "r15"."t1_val" AS "t1_val",
          "r15"."t2_typeCode" AS "t2_typeCode",
          "r15"."t2_val" AS "t2_val"
        FROM
          (
            SELECT
              "r16"."t0_typeCode" AS "t0_typeCode",
              "r16"."t0_val" AS "t0_val",
              1 AS "t1_typeCode",
              'write' AS "t1_val",
              "r16"."t2_typeCode" AS "t2_typeCode",
              "r16"."t2_val" AS "t2_val"
            FROM
              (
                SELECT
                  "r17"."t0_typeCode" AS "t0_typeCode",
                  "r17"."t0_val" AS "t0_val",
                  1 AS "t1_typeCode",
                  'admin' AS "t1_val",
                  "r17"."t1_typeCode" AS "t2_typeCode",
                  "r17"."t1_val" AS "t2_val"
                FROM
                  (
                    SELECT
                      "r18"."t1_type_code" AS "t0_typeCode",
                      "r18"."t1_val" AS "t0_val",
                      "r18"."t2_type_code" AS "t1_typeCode",
                      "r18"."t2_val" AS "t1_val"
                    FROM
                      "fact_folder_admin_2" AS "r18"
                  ) AS "r17"
                WHERE
                  "r17"."t0_typeCode" = 20
                  AND "r17"."t1_typeCode" = 16
                  AND "r17"."t0_val" IS ?1
                  AND "r17"."t1_val" IS ?2
              ) AS "r16"
          ) AS "r15"
        WHERE
          "r15"."t1_val" IS ?3
      ) AS "r14"
  )
-- Parameters: ["alice","team","write"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Folder"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"}]
