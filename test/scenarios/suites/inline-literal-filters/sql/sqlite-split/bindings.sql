SELECT
  "r5"."t1_typeCode" AS "t0_typeCode",
  CASE
    WHEN "r5"."t1_typeCode" = 3 THEN CAST(CAST("r5"."t1_val" AS INTEGER) AS TEXT)
    ELSE "r5"."t1_val"
  END AS "t0_val"
FROM
  (
    SELECT
      "r6"."t1_type_code" AS "t0_typeCode",
      "r6"."t1_val" AS "t0_val",
      "r7"."t1_type_code" AS "t1_typeCode",
      "r7"."t1_val" AS "t1_val"
    FROM
      "fact_role_3" AS "r6",
      "fact_belongs_to_2" AS "r7"
    WHERE
      "r6"."t1_type_code" IS 18
      AND "r6"."t1_val" IS ?1
      AND "r6"."t2_type_code" = 1
      AND "r6"."t2_val" IN (?2, ?3)
      AND "r6"."t3_type_code" IS "r7"."t2_type_code"
      AND "r6"."t3_val" IS "r7"."t2_val"
      AND "r7"."t1_type_code" = 16
  ) AS "r5"
-- Parameters: ["alice","admin","editor"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:0","value":{"kind":"constant","value":"admin"}},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:1","value":{"kind":"constant","value":"editor"}},"encodedComponent":"val"}]
