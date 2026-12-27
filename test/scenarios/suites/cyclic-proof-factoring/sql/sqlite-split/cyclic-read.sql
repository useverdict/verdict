WITH RECURSIVE
  "fixedpoint_0" (
    "member",
    "t0_typeCode",
    "t0_val",
    "t1_typeCode",
    "t1_val",
    "t2_typeCode",
    "t2_val"
  ) AS (
    SELECT
      'typed:5:["permission",3]' AS "member",
      "r0"."t1_type_code" AS "t0_typeCode",
      "r0"."t1_val" AS "t0_val",
      "r0"."t2_type_code" AS "t1_typeCode",
      "r0"."t2_val" AS "t1_val",
      "r0"."t3_type_code" AS "t2_typeCode",
      "r0"."t3_val" AS "t2_val"
    FROM
      "fact_permission_3" AS "r0"
    WHERE
      "r0"."t1_type_code" = 17
      AND "r0"."t2_type_code" = 1
      AND "r0"."t3_type_code" = 16
      AND "r0"."t2_type_code" IS 1
      AND "r0"."t2_val" IS 'read'
    UNION
    SELECT
      'typed:5:["permission",3]' AS "member",
      "r1"."t0_typeCode" AS "t0_typeCode",
      "r1"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      'read' AS "t1_val",
      "r1"."t2_typeCode" AS "t2_typeCode",
      "r1"."t2_val" AS "t2_val"
    FROM
      "relation_2" AS "r1"
    WHERE
      "r1"."t1_typeCode" IS 1
      AND "r1"."t1_val" IS 'member'
      AND "r1"."t0_typeCode" = 17
      AND "r1"."t2_typeCode" = 16
      AND 1 = 1
      AND 1
    UNION
    SELECT
      'typed:4:["permission",3]' AS "member",
      "r6"."t1_type_code" AS "t0_typeCode",
      "r6"."t1_val" AS "t0_val",
      "r6"."t2_type_code" AS "t1_typeCode",
      "r6"."t2_val" AS "t1_val",
      "r6"."t3_type_code" AS "t2_typeCode",
      "r6"."t3_val" AS "t2_val"
    FROM
      "fact_permission_3" AS "r6"
    WHERE
      "r6"."t1_type_code" = 17
      AND "r6"."t2_type_code" = 1
      AND "r6"."t3_type_code" = 16
      AND "r6"."t2_type_code" IS 1
      AND "r6"."t2_val" IS 'write'
    UNION
    SELECT
      'typed:4:["permission",3]' AS "member",
      "r7"."t0_typeCode" AS "t0_typeCode",
      "r7"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      'write' AS "t1_val",
      "r7"."t2_typeCode" AS "t2_typeCode",
      "r7"."t2_val" AS "t2_val"
    FROM
      "relation_2" AS "r7"
    WHERE
      "r7"."t1_typeCode" IS 1
      AND "r7"."t1_val" IS 'member'
      AND "r7"."t0_typeCode" = 17
      AND "r7"."t2_typeCode" = 16
      AND 1 = 1
      AND 1
    UNION
    SELECT
      'typed:5:["permission",3]' AS "member",
      "r3"."t0_typeCode" AS "t0_typeCode",
      "r3"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      'read' AS "t1_val",
      "r2"."t0_typeCode" AS "t2_typeCode",
      "r2"."t0_val" AS "t2_val"
    FROM
      "relation_3" AS "r2",
      "fixedpoint_0" AS "r3"
    WHERE
      "r3"."member" = 'typed:4:["permission",3]'
      AND "r3"."t1_typeCode" IS 1
      AND "r3"."t1_val" IS 'write'
      AND "r2"."t1_typeCode" IS "r3"."t2_typeCode"
      AND "r2"."t1_val" IS "r3"."t2_val"
      AND "r3"."t0_typeCode" = 17
      AND "r2"."t0_typeCode" = 16
      AND "r2"."t1_typeCode" = 16
      AND 1 = 1
      AND 1
    UNION
    SELECT
      'typed:5:["permission",3]' AS "member",
      "r5"."t0_typeCode" AS "t0_typeCode",
      "r5"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      'read' AS "t1_val",
      "r4"."t0_typeCode" AS "t2_typeCode",
      "r4"."t0_val" AS "t2_val"
    FROM
      "relation_3" AS "r4",
      "fixedpoint_0" AS "r5"
    WHERE
      "r5"."member" = 'typed:4:["permission",3]'
      AND "r5"."t1_typeCode" IS 1
      AND "r5"."t1_val" IS 'write'
      AND "r4"."t1_typeCode" IS "r5"."t2_typeCode"
      AND "r4"."t1_val" IS "r5"."t2_val"
      AND "r5"."t0_typeCode" = 17
      AND "r4"."t0_typeCode" = 16
      AND "r4"."t1_typeCode" = 16
      AND 1 = 1
      AND 1
    UNION
    SELECT
      'typed:4:["permission",3]' AS "member",
      "r9"."t0_typeCode" AS "t0_typeCode",
      "r9"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      'write' AS "t1_val",
      "r8"."t0_typeCode" AS "t2_typeCode",
      "r8"."t0_val" AS "t2_val"
    FROM
      "relation_3" AS "r8",
      "fixedpoint_0" AS "r9"
    WHERE
      "r9"."member" = 'typed:5:["permission",3]'
      AND "r9"."t1_typeCode" IS 1
      AND "r9"."t1_val" IS 'read'
      AND "r8"."t1_typeCode" IS "r9"."t2_typeCode"
      AND "r8"."t1_val" IS "r9"."t2_val"
      AND "r9"."t0_typeCode" = 17
      AND "r8"."t0_typeCode" = 16
      AND "r8"."t1_typeCode" = 16
      AND 1 = 1
      AND 1
  ),
  "relation_0" AS (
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
          "r11"."t1_typeCode" AS "t1_typeCode",
          "r11"."t1_val" AS "t1_val",
          "r11"."t2_typeCode" AS "t2_typeCode",
          "r11"."t2_val" AS "t2_val"
        FROM
          "relation_1" AS "r11"
        WHERE
          "r11"."t0_typeCode" = 17
      ) AS "r10"
    WHERE
      "r10"."t0_typeCode" = 17
      AND "r10"."t0_typeCode" IS 17
      AND "r10"."t0_val" IS ?1
  ),
  "relation_1" AS (
    SELECT
      "r12"."t0_typeCode" AS "t0_typeCode",
      "r12"."t0_val" AS "t0_val",
      "r12"."t1_typeCode" AS "t1_typeCode",
      "r12"."t1_val" AS "t1_val",
      "r12"."t2_typeCode" AS "t2_typeCode",
      "r12"."t2_val" AS "t2_val"
    FROM
      (
        SELECT
          "r13"."t1_type_code" AS "t0_typeCode",
          "r13"."t1_val" AS "t0_val",
          "r13"."t2_type_code" AS "t1_typeCode",
          "r13"."t2_val" AS "t1_val",
          "r13"."t3_type_code" AS "t2_typeCode",
          "r13"."t3_val" AS "t2_val"
        FROM
          "fact_permission_3" AS "r13"
        UNION
        SELECT
          "r15"."t0_typeCode" AS "t0_typeCode",
          "r15"."t0_val" AS "t0_val",
          1 AS "t1_typeCode",
          'read' AS "t1_val",
          "r14"."t0_typeCode" AS "t2_typeCode",
          "r14"."t0_val" AS "t2_val"
        FROM
          "relation_3" AS "r14",
          "relation_4" AS "r15"
        WHERE
          "r15"."t1_typeCode" IS 1
          AND "r15"."t1_val" IS 'write'
          AND "r14"."t1_typeCode" IS "r15"."t2_typeCode"
          AND "r14"."t1_val" IS "r15"."t2_val"
          AND "r15"."t0_typeCode" = 17
        UNION
        SELECT
          "r17"."t0_typeCode" AS "t0_typeCode",
          "r17"."t0_val" AS "t0_val",
          1 AS "t1_typeCode",
          'write' AS "t1_val",
          "r16"."t0_typeCode" AS "t2_typeCode",
          "r16"."t0_val" AS "t2_val"
        FROM
          "relation_3" AS "r16",
          "relation_5" AS "r17"
        WHERE
          "r17"."t1_typeCode" IS 1
          AND "r17"."t1_val" IS 'read'
          AND "r16"."t1_typeCode" IS "r17"."t2_typeCode"
          AND "r16"."t1_val" IS "r17"."t2_val"
          AND "r17"."t0_typeCode" = 17
        UNION
        SELECT
          "r19"."t0_typeCode" AS "t0_typeCode",
          "r19"."t0_val" AS "t0_val",
          1 AS "t1_typeCode",
          'read' AS "t1_val",
          "r18"."t0_typeCode" AS "t2_typeCode",
          "r18"."t0_val" AS "t2_val"
        FROM
          "relation_3" AS "r18",
          "relation_4" AS "r19"
        WHERE
          "r19"."t1_typeCode" IS 1
          AND "r19"."t1_val" IS 'write'
          AND "r18"."t1_typeCode" IS "r19"."t2_typeCode"
          AND "r18"."t1_val" IS "r19"."t2_val"
          AND "r19"."t0_typeCode" = 17
        UNION
        SELECT
          "r22"."t0_typeCode" AS "t0_typeCode",
          "r22"."t0_val" AS "t0_val",
          "r20"."t0_typeCode" AS "t1_typeCode",
          "r20"."t0_val" AS "t1_val",
          "r22"."t2_typeCode" AS "t2_typeCode",
          "r22"."t2_val" AS "t2_val"
        FROM
          (
            SELECT
              "r21"."column1" AS "t0_typeCode",
              "r21"."column2" AS "t0_val",
              "r21"."column3" AS "t1_typeCode",
              "r21"."column4" AS "t1_val"
            FROM
              (
                VALUES
                  (1, 'read', 1, 'member'),
                  (1, 'write', 1, 'member')
              ) AS "r21"
          ) AS "r20",
          "relation_2" AS "r22"
        WHERE
          "r20"."t1_typeCode" IS "r22"."t1_typeCode"
          AND "r20"."t1_val" IS "r22"."t1_val"
      ) AS "r12"
    WHERE
      "r12"."t0_typeCode" = 17
      AND "r12"."t1_typeCode" = 1
      AND "r12"."t2_typeCode" = 16
      AND "r12"."t0_typeCode" IS 17
      AND "r12"."t0_val" IS ?1
      AND "r12"."t1_val" IS ?2
      AND "r12"."t2_val" IS ?3
  ),
  "relation_2" AS (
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
          "r24"."t1_type_code" AS "t0_typeCode",
          "r24"."t1_val" AS "t0_val",
          "r24"."t2_type_code" AS "t1_typeCode",
          "r24"."t2_val" AS "t1_val",
          "r24"."t3_type_code" AS "t2_typeCode",
          "r24"."t3_val" AS "t2_val"
        FROM
          "fact_role_3" AS "r24"
      ) AS "r23"
    WHERE
      "r23"."t0_typeCode" = 17
      AND "r23"."t1_typeCode" = 1
      AND "r23"."t2_typeCode" = 16
      AND "r23"."t1_val" IS 'member'
  ),
  "relation_3" AS (
    SELECT
      "r25"."t0_typeCode" AS "t0_typeCode",
      "r25"."t0_val" AS "t0_val",
      "r25"."t1_typeCode" AS "t1_typeCode",
      "r25"."t1_val" AS "t1_val"
    FROM
      (
        SELECT
          "r26"."t1_type_code" AS "t0_typeCode",
          "r26"."t1_val" AS "t0_val",
          "r26"."t2_type_code" AS "t1_typeCode",
          "r26"."t2_val" AS "t1_val"
        FROM
          "fact_parent_2" AS "r26"
      ) AS "r25"
    WHERE
      "r25"."t0_typeCode" = 16
      AND "r25"."t1_typeCode" = 16
  ),
  "relation_4" AS (
    SELECT
      "t0_typeCode",
      "t0_val",
      "t1_typeCode",
      "t1_val",
      "t2_typeCode",
      "t2_val"
    FROM
      "fixedpoint_0"
    WHERE
      "member" = 'typed:4:["permission",3]'
  ),
  "relation_5" AS (
    SELECT
      "t0_typeCode",
      "t0_val",
      "t1_typeCode",
      "t1_val",
      "t2_typeCode",
      "t2_val"
    FROM
      "fixedpoint_0"
    WHERE
      "member" = 'typed:5:["permission",3]'
  )
SELECT
  1 AS "unit"
WHERE
  EXISTS (
    SELECT
      1 AS "unit"
    FROM
      "relation_0" AS "r27"
    WHERE
      "r27"."t0_typeCode" IS 17
      AND "r27"."t0_val" IS ?1
  )
-- Parameters: ["u","read","start"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Document"},"encodedComponent":"val"}]
