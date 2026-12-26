SELECT
  "r5"."t1_typeCode" AS "t0_typeCode",
  CASE
    WHEN "r5"."t1_typeCode" = 3 THEN CAST(CAST("r5"."t1_val" AS INTEGER) AS TEXT)
    ELSE "r5"."t1_val"
  END AS "t0_val"
FROM
  (
    SELECT
      "r8"."t1_type_code" AS "t0_typeCode",
      "r8"."t1_val" AS "t0_val",
      "r8"."t3_type_code" AS "t1_typeCode",
      "r8"."t3_val" AS "t1_val"
    FROM
      (
        SELECT
          "r7"."column1" AS "t0_typeCode",
          "r7"."column2" AS "t0_val"
        FROM
          (
            VALUES
              (1, ?1),
              (3, CAST(?2 AS INTEGER))
          ) AS "r7"
      ) AS "r6",
      "fact_rank_3" AS "r8"
    WHERE
      "r8"."t1_type_code" IS 18
      AND "r8"."t1_val" IS ?3
      AND "r6"."t0_typeCode" IS "r8"."t2_type_code"
      AND "r6"."t0_val" IS "r8"."t2_val"
      AND 1
  ) AS "r5"
-- Parameters: ["1",1,"alice"]
-- Parameter origins: [{"kind":"policy-literal","policyLiteral":{"id":"literal:9","value":{"kind":"constant","value":"1"}},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:10","value":{"kind":"constant","value":1}},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"}]
