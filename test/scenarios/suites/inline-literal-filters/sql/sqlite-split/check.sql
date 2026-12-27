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
          "r12"."t0_typeCode" AS "t1_typeCode",
          "r12"."t0_val" AS "t1_val"
        FROM
          (
            SELECT
              "r11"."t1_type_code" AS "t0_typeCode",
              "r11"."t1_val" AS "t0_val",
              "r11"."t2_type_code" AS "t1_typeCode",
              "r11"."t2_val" AS "t1_val",
              "r11"."t3_type_code" AS "t2_typeCode",
              "r11"."t3_val" AS "t2_val"
            FROM
              "fact_role_3" AS "r11"
          ) AS "r10",
          (
            SELECT
              "r13"."t1_type_code" AS "t0_typeCode",
              "r13"."t1_val" AS "t0_val",
              "r13"."t2_type_code" AS "t1_typeCode",
              "r13"."t2_val" AS "t1_val"
            FROM
              "fact_belongs_to_2" AS "r13"
          ) AS "r12"
        WHERE
          "r10"."t0_typeCode" IS 18
          AND "r10"."t0_val" IS ?1
          AND "r10"."t1_typeCode" = 1
          AND "r10"."t1_val" IN (?2, ?3)
          AND "r12"."t0_typeCode" IS 16
          AND "r12"."t0_val" IS ?4
          AND "r10"."t2_typeCode" IS "r12"."t1_typeCode"
          AND "r10"."t2_val" IS "r12"."t1_val"
      ) AS "r9"
  )
-- Parameters: ["alice","admin","editor","first"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:0","value":{"kind":"constant","value":"admin"}},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:1","value":{"kind":"constant","value":"editor"}},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"val"}]
