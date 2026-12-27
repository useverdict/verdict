SELECT
  "r12"."t1_typeCode" AS "t0_typeCode",
  CASE
    WHEN "r12"."t1_typeCode" = 3 THEN CAST(CAST("r12"."t1_val" AS INTEGER) AS TEXT)
    ELSE "r12"."t1_val"
  END AS "t0_val"
FROM
  (
    SELECT
      "r14"."t0_typeCode" AS "t0_typeCode",
      "r14"."t0_val" AS "t0_val",
      "r13"."t1_type_code" AS "t1_typeCode",
      "r13"."t1_val" AS "t1_val"
    FROM
      "fact_belongs_to_2" AS "r13",
      (
        SELECT
          "r17"."t1_type_code" AS "t0_typeCode",
          "r17"."t1_val" AS "t0_val",
          "r17"."t3_type_code" AS "t1_typeCode",
          "r17"."t3_val" AS "t1_val"
        FROM
          (
            SELECT
              "r16"."column1" AS "t0_typeCode",
              "r16"."column2" AS "t0_val"
            FROM
              (
                VALUES
                  (1, ?1),
                  (1, ?1),
                  (1, ?2)
              ) AS "r16"
          ) AS "r15",
          "fact_role_3" AS "r17"
        WHERE
          "r17"."t1_type_code" IS 18
          AND "r17"."t1_val" IS ?3
          AND "r15"."t0_typeCode" IS "r17"."t2_type_code"
          AND "r15"."t0_val" IS "r17"."t2_val"
          AND 1
      ) AS "r14"
    WHERE
      "r13"."t2_type_code" IS "r14"."t1_typeCode"
      AND "r13"."t2_val" IS "r14"."t1_val"
  ) AS "r12"
-- Parameters: ["admin","editor","alice"]
-- Parameter origins: [{"kind":"policy-literal","policyLiteral":{"id":"literal:11","value":{"kind":"constant","value":"admin"}},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:13","value":{"kind":"constant","value":"editor"}},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"}]
