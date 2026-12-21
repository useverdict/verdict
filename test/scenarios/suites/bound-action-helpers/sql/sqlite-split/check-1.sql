WITH RECURSIVE
  "relation_2" AS MATERIALIZED (
    SELECT
      "r2"."t0_typeCode" AS "t0_typeCode",
      "r2"."t0_val" AS "t0_val",
      "r2"."t1_typeCode" AS "t1_typeCode",
      "r2"."t1_val" AS "t1_val",
      "r2"."t2_typeCode" AS "t2_typeCode",
      "r2"."t2_val" AS "t2_val"
    FROM
      (
        SELECT
          "r5"."t0_typeCode" AS "t0_typeCode",
          "r5"."t0_val" AS "t0_val",
          "r3"."t0_typeCode" AS "t1_typeCode",
          "r3"."t0_val" AS "t1_val",
          "r5"."t1_typeCode" AS "t2_typeCode",
          "r5"."t1_val" AS "t2_val"
        FROM
          (
            SELECT
              "r4"."column1" AS "t0_typeCode",
              "r4"."column2" AS "t0_val"
            FROM
              (
                VALUES
                  (3, CAST(?1 AS INTEGER)),
                  (3, CAST(?1 AS INTEGER))
              ) AS "r4"
          ) AS "r3",
          (
            SELECT
              "r6"."t1_type_code" AS "t0_typeCode",
              "r6"."t1_val" AS "t0_val",
              "r6"."t2_type_code" AS "t1_typeCode",
              "r6"."t2_val" AS "t1_val"
            FROM
              "fact_member_2" AS "r6"
          ) AS "r5"
        WHERE
          "r5"."t0_typeCode" IS 3
          AND "r5"."t0_val" IS CAST(?2 AS INTEGER)
          AND "r5"."t1_typeCode" IS 3
          AND "r5"."t1_val" IS CAST(?3 AS INTEGER)
      ) AS "r2"
    WHERE
      "r2"."t1_val" IS CAST(?4 AS INTEGER)
  )
SELECT
  1 AS "unit"
WHERE
  EXISTS (
    SELECT
      1 AS "unit"
    FROM
      "relation_2" AS "r9"
    WHERE
      "r9"."t1_val" IS CAST(?4 AS INTEGER)
  )
-- Parameters: [1,7,8,1]
-- Parameter origins: [{"kind":"policy-literal","policyLiteral":{"id":"literal:0","value":{"kind":"constant","value":1}},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"constant","valueType":"number"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"constant","valueType":"number"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"number"},"encodedComponent":"val"}]
