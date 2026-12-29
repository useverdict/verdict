WITH RECURSIVE -- Recursive predicate: permission/3
  "verdict_walk_0" (
    "member",
    "t0_typeCode",
    "t0_value",
    "t1_typeCode",
    "t1_value",
    "t2_typeCode",
    "t2_value"
  ) AS (
    SELECT
      'permission/3#2' AS "member",
      "s1"."t1_type_code" AS "t0_typeCode",
      "s1"."t1_val" AS "t0_value",
      "s1"."t2_type_code" AS "t1_typeCode",
      "s1"."t2_val" AS "t1_value",
      "s1"."t3_type_code" AS "t2_typeCode",
      "s1"."t3_val" AS "t2_value"
    FROM
      "fact_permission_3" AS "s1"
    UNION
    SELECT
      'permission/3#2' AS "member",
      "s2"."t1_type_code" AS "t0_typeCode",
      "s2"."t1_val" AS "t0_value",
      1 AS "t1_typeCode",
      'read' AS "t1_value",
      "s2"."t3_type_code" AS "t2_typeCode",
      "s2"."t3_val" AS "t2_value"
    FROM
      "fact_role_3" AS "s2"
    WHERE
      "s2"."t2_type_code" = 1
      AND "s2"."t2_val" = 'member'
      AND "s2"."t1_type_code" = 17
      AND "s2"."t3_type_code" = 16
    UNION
    SELECT
      'permission/3#1' AS "member",
      "s7"."t1_type_code" AS "t0_typeCode",
      "s7"."t1_val" AS "t0_value",
      "s7"."t2_type_code" AS "t1_typeCode",
      "s7"."t2_val" AS "t1_value",
      "s7"."t3_type_code" AS "t2_typeCode",
      "s7"."t3_val" AS "t2_value"
    FROM
      "fact_permission_3" AS "s7"
    UNION
    SELECT
      'permission/3#1' AS "member",
      "s8"."t1_type_code" AS "t0_typeCode",
      "s8"."t1_val" AS "t0_value",
      1 AS "t1_typeCode",
      'write' AS "t1_value",
      "s8"."t3_type_code" AS "t2_typeCode",
      "s8"."t3_val" AS "t2_value"
    FROM
      "fact_role_3" AS "s8"
    WHERE
      "s8"."t2_type_code" = 1
      AND "s8"."t2_val" = 'member'
      AND "s8"."t1_type_code" = 17
      AND "s8"."t3_type_code" = 16
    UNION
    SELECT
      'permission/3#2' AS "member",
      "r4"."t0_typeCode" AS "t0_typeCode",
      "r4"."t0_value" AS "t0_value",
      1 AS "t1_typeCode",
      'read' AS "t1_value",
      "s3"."t1_type_code" AS "t2_typeCode",
      "s3"."t1_val" AS "t2_value"
    FROM
      "fact_parent_2" AS "s3"
      CROSS JOIN "verdict_walk_0" AS "r4"
    WHERE
      "s3"."t2_type_code" = 16
      AND "r4"."member" = 'permission/3#1'
      AND "r4"."t1_typeCode" = 1
      AND "r4"."t1_value" = 'write'
      AND "r4"."t2_typeCode" = "s3"."t2_type_code"
      AND "r4"."t2_value" = "s3"."t2_val"
      AND "r4"."t0_typeCode" = 17
      AND "s3"."t1_type_code" = 16
    UNION
    SELECT
      'permission/3#2' AS "member",
      "r6"."t0_typeCode" AS "t0_typeCode",
      "r6"."t0_value" AS "t0_value",
      1 AS "t1_typeCode",
      'read' AS "t1_value",
      "s5"."t1_type_code" AS "t2_typeCode",
      "s5"."t1_val" AS "t2_value"
    FROM
      "fact_parent_2" AS "s5"
      CROSS JOIN "verdict_walk_0" AS "r6"
    WHERE
      "s5"."t2_type_code" = 16
      AND "r6"."member" = 'permission/3#1'
      AND "r6"."t1_typeCode" = 1
      AND "r6"."t1_value" = 'write'
      AND "r6"."t2_typeCode" = "s5"."t2_type_code"
      AND "r6"."t2_value" = "s5"."t2_val"
      AND "r6"."t0_typeCode" = 17
      AND "s5"."t1_type_code" = 16
    UNION
    SELECT
      'permission/3#1' AS "member",
      "r10"."t0_typeCode" AS "t0_typeCode",
      "r10"."t0_value" AS "t0_value",
      1 AS "t1_typeCode",
      'write' AS "t1_value",
      "s9"."t1_type_code" AS "t2_typeCode",
      "s9"."t1_val" AS "t2_value"
    FROM
      "fact_parent_2" AS "s9"
      CROSS JOIN "verdict_walk_0" AS "r10"
    WHERE
      "s9"."t2_type_code" = 16
      AND "r10"."member" = 'permission/3#2'
      AND "r10"."t1_typeCode" = 1
      AND "r10"."t1_value" = 'read'
      AND "r10"."t2_typeCode" = "s9"."t2_type_code"
      AND "r10"."t2_value" = "s9"."t2_val"
      AND "r10"."t0_typeCode" = 17
      AND "s9"."t1_type_code" = 16
  )
SELECT
  1
FROM
  (
    SELECT
      "s11"."t1_type_code" AS "t0_typeCode",
      "s11"."t1_val" AS "t0_value",
      "s11"."t2_type_code" AS "t1_typeCode",
      "s11"."t2_val" AS "t1_value",
      "s11"."t3_type_code" AS "t2_typeCode",
      "s11"."t3_val" AS "t2_value"
    FROM
      "fact_permission_3" AS "s11"
    UNION ALL
    SELECT
      "s12"."t1_type_code" AS "t0_typeCode",
      "s12"."t1_val" AS "t0_value",
      1 AS "t1_typeCode",
      'read' AS "t1_value",
      "s12"."t3_type_code" AS "t2_typeCode",
      "s12"."t3_val" AS "t2_value"
    FROM
      "fact_role_3" AS "s12"
    WHERE
      "s12"."t2_type_code" = 1
      AND "s12"."t2_val" = 'member'
      AND "s12"."t1_type_code" = 17
      AND "s12"."t3_type_code" = 16
    UNION ALL
    SELECT
      "r14"."t0_typeCode" AS "t0_typeCode",
      "r14"."t0_value" AS "t0_value",
      1 AS "t1_typeCode",
      'read' AS "t1_value",
      "s13"."t1_type_code" AS "t2_typeCode",
      "s13"."t1_val" AS "t2_value"
    FROM
      "fact_parent_2" AS "s13"
      CROSS JOIN "verdict_walk_0" AS "r14"
    WHERE
      "s13"."t2_type_code" = 16
      AND "r14"."member" = 'permission/3#1'
      AND "r14"."t1_typeCode" = 1
      AND "r14"."t1_value" = 'write'
      AND "r14"."t2_typeCode" = "s13"."t2_type_code"
      AND "r14"."t2_value" = "s13"."t2_val"
      AND "r14"."t0_typeCode" = 17
      AND "s13"."t1_type_code" = 16
    UNION ALL
    SELECT
      "r16"."t0_typeCode" AS "t0_typeCode",
      "r16"."t0_value" AS "t0_value",
      1 AS "t1_typeCode",
      'read' AS "t1_value",
      "s15"."t1_type_code" AS "t2_typeCode",
      "s15"."t1_val" AS "t2_value"
    FROM
      "fact_parent_2" AS "s15"
      CROSS JOIN "verdict_walk_0" AS "r16"
    WHERE
      "s15"."t2_type_code" = 16
      AND "r16"."member" = 'permission/3#1'
      AND "r16"."t1_typeCode" = 1
      AND "r16"."t1_value" = 'write'
      AND "r16"."t2_typeCode" = "s15"."t2_type_code"
      AND "r16"."t2_value" = "s15"."t2_val"
      AND "r16"."t0_typeCode" = 17
      AND "s15"."t1_type_code" = 16
  ) AS "r17"
WHERE
  "r17"."t0_typeCode" = 17
  AND "r17"."t2_typeCode" = 16
  AND "r17"."t0_typeCode" = 17
  AND "r17"."t0_value" = ?1
  AND "r17"."t1_typeCode" = 1
  AND "r17"."t1_value" = 'read'
  AND "r17"."t2_typeCode" = 16
  AND "r17"."t2_value" = ?2
-- Parameters: ["u","start"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Document"},"encodedComponent":"val"}]
