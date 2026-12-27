WITH RECURSIVE
  "relation_0" AS (
    SELECT
      "r0"."t1_type_code" AS "t0_typeCode",
      "r0"."t1_val" AS "t0_val",
      "r0"."t2_type_code" AS "t1_typeCode",
      "r0"."t2_val" AS "t1_val",
      "r0"."t3_type_code" AS "t2_typeCode",
      "r0"."t3_val" AS "t2_val"
    FROM
      "fact_role_3" AS "r0"
    WHERE
      "r0"."t1_type_code" IS 18
      AND "r0"."t1_val" IS ?1
  ),
  "relation_1" AS (
    SELECT
      "r1"."t1_type_code" AS "t0_typeCode",
      "r1"."t1_val" AS "t0_val",
      "r1"."t2_type_code" AS "t1_typeCode",
      "r1"."t2_val" AS "t1_val"
    FROM
      "fact_belongs_to_2" AS "r1"
  ),
  "relation_2" AS (
    SELECT
      "r2"."t0_typeCode" AS "t0_typeCode",
      "r2"."t0_val" AS "t0_val",
      "r2"."t1_typeCode" AS "t1_typeCode",
      "r2"."t1_val" AS "t1_val"
    FROM
      (
        SELECT
          "r3"."t4_typeCode" AS "t0_typeCode",
          "r3"."t4_val" AS "t0_val",
          "r3"."t2_typeCode" AS "t1_typeCode",
          "r3"."t2_val" AS "t1_val"
        FROM
          (
            SELECT
              "r4"."t0_typeCode" AS "t0_typeCode",
              "r4"."t0_val" AS "t0_val",
              "r4"."t1_typeCode" AS "t1_typeCode",
              "r4"."t1_val" AS "t1_val",
              "r4"."t0_typeCode" AS "t2_typeCode",
              "r4"."t0_val" AS "t2_val",
              "r4"."t1_typeCode" AS "t3_typeCode",
              "r4"."t1_val" AS "t3_val",
              "r5"."t0_typeCode" AS "t4_typeCode",
              "r5"."t0_val" AS "t4_val"
            FROM
              "relation_1" AS "r4",
              "relation_0" AS "r5"
            WHERE
              "r5"."t1_typeCode" IS 1
              AND "r5"."t1_val" IS ?2
              AND "r4"."t1_typeCode" IS "r5"."t2_typeCode"
              AND "r4"."t1_val" IS "r5"."t2_val"
              AND 1
            UNION ALL
            SELECT
              "r6"."t0_typeCode" AS "t0_typeCode",
              "r6"."t0_val" AS "t0_val",
              "r6"."t1_typeCode" AS "t1_typeCode",
              "r6"."t1_val" AS "t1_val",
              "r6"."t2_typeCode" AS "t2_typeCode",
              "r6"."t2_val" AS "t2_val",
              "r6"."t3_typeCode" AS "t3_typeCode",
              "r6"."t3_val" AS "t3_val",
              "r6"."t7_typeCode" AS "t4_typeCode",
              "r6"."t7_val" AS "t4_val"
            FROM
              (
                SELECT
                  "r7"."t0_typeCode" AS "t0_typeCode",
                  "r7"."t0_val" AS "t0_val",
                  "r7"."t1_typeCode" AS "t1_typeCode",
                  "r7"."t1_val" AS "t1_val",
                  "r7"."t0_typeCode" AS "t2_typeCode",
                  "r7"."t0_val" AS "t2_val",
                  "r7"."t1_typeCode" AS "t3_typeCode",
                  "r7"."t1_val" AS "t3_val",
                  "r8"."t0_typeCode" AS "t4_typeCode",
                  "r8"."t0_val" AS "t4_val",
                  "r8"."t1_typeCode" AS "t5_typeCode",
                  "r8"."t1_val" AS "t5_val",
                  "r8"."t2_typeCode" AS "t6_typeCode",
                  "r8"."t2_val" AS "t6_val",
                  "r8"."t0_typeCode" AS "t7_typeCode",
                  "r8"."t0_val" AS "t7_val"
                FROM
                  "relation_1" AS "r7",
                  "relation_0" AS "r8"
                WHERE
                  "r8"."t1_typeCode" IS 1
                  AND "r8"."t1_val" IS ?3
                  AND "r7"."t1_typeCode" IS "r8"."t2_typeCode"
                  AND "r7"."t1_val" IS "r8"."t2_val"
                  AND NOT EXISTS (
                    SELECT
                      1 AS "unit"
                    FROM
                      "relation_3" AS "r9"
                    WHERE
                      "r7"."t0_typeCode" IS "r9"."t0_typeCode"
                      AND "r7"."t0_val" IS "r9"."t0_val"
                  )
              ) AS "r6"
            WHERE
              1
          ) AS "r3"
      ) AS "r2"
  ),
  "relation_3" AS (
    SELECT
      "r10"."t1_type_code" AS "t0_typeCode",
      "r10"."t1_val" AS "t0_val"
    FROM
      "fact_blocked_1" AS "r10"
  )
SELECT
  "r13"."t1_typeCode" AS "t0_typeCode",
  CASE
    WHEN "r13"."t1_typeCode" = 3 THEN CAST(CAST("r13"."t1_val" AS INTEGER) AS TEXT)
    ELSE "r13"."t1_val"
  END AS "t0_val"
FROM
  "relation_2" AS "r13"
-- Parameters: ["alice","admin","editor"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:3","value":{"kind":"constant","value":"admin"}},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:4","value":{"kind":"constant","value":"editor"}},"encodedComponent":"val"}]
