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
      'magic:typed:4:["has_permission",3]:bbb' AS "member",
      20 AS "t0_typeCode",
      ?1 AS "t0_val",
      1 AS "t1_typeCode",
      'read' AS "t1_val",
      "r0"."t1_typeCode" AS "t2_typeCode",
      "r0"."t1_val" AS "t2_val"
    FROM
      "relation_1" AS "r0"
    UNION
    SELECT
      'magic:typed:4:["has_permission",3]:bbb' AS "member",
      20 AS "t0_typeCode",
      ?1 AS "t0_val",
      1 AS "t1_typeCode",
      'read' AS "t1_val",
      "r2"."t1_typeCode" AS "t2_typeCode",
      "r2"."t1_val" AS "t2_val"
    FROM
      "fixedpoint_0" AS "r1",
      "relation_1" AS "r2"
    WHERE
      "r1"."member" = 'magic:typed:4:["has_permission",3]:bbb'
      AND "r1"."t1_typeCode" IS 1
      AND "r1"."t1_val" IS 'read'
      AND "r1"."t2_typeCode" IS "r2"."t0_typeCode"
      AND "r1"."t2_val" IS "r2"."t0_val"
  ),
  "fixedpoint_1" (
    "member",
    "t0_typeCode",
    "t0_val",
    "t1_typeCode",
    "t1_val",
    "t2_typeCode",
    "t2_val"
  ) AS (
    SELECT
      'adorned:typed:4:["has_permission",3]:bbb' AS "member",
      "r3"."t0_typeCode" AS "t0_typeCode",
      "r3"."t0_val" AS "t0_val",
      "r3"."t1_typeCode" AS "t1_typeCode",
      "r3"."t1_val" AS "t1_val",
      "r3"."t2_typeCode" AS "t2_typeCode",
      "r3"."t2_val" AS "t2_val"
    FROM
      "relation_5" AS "r3",
      "relation_6" AS "r4"
    WHERE
      "r3"."t0_typeCode" IS "r4"."t0_typeCode"
      AND "r3"."t0_val" IS "r4"."t0_val"
      AND "r3"."t1_typeCode" IS "r4"."t1_typeCode"
      AND "r3"."t1_val" IS "r4"."t1_val"
      AND "r3"."t2_typeCode" IS "r4"."t2_typeCode"
      AND "r3"."t2_val" IS "r4"."t2_val"
      AND "r3"."t0_typeCode" = 20
      AND "r3"."t1_typeCode" = 1
      AND "r3"."t1_typeCode" IS 1
      AND "r3"."t1_val" IS 'read'
    UNION
    SELECT
      'adorned:typed:4:["has_permission",3]:bbb' AS "member",
      "r5"."t0_typeCode" AS "t0_typeCode",
      "r5"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      'read' AS "t1_val",
      "r5"."t2_typeCode" AS "t2_typeCode",
      "r5"."t2_val" AS "t2_val"
    FROM
      "relation_5" AS "r5",
      "relation_2" AS "r6"
    WHERE
      "r5"."t1_typeCode" IS 1
      AND "r5"."t1_val" IS 'read'
      AND "r5"."t2_typeCode" IS "r6"."t0_typeCode"
      AND "r5"."t2_val" IS "r6"."t0_val"
      AND "r5"."t0_typeCode" IS "r6"."t1_typeCode"
      AND "r5"."t0_val" IS "r6"."t1_val"
      AND "r5"."t0_typeCode" = 20
      AND "r5"."t2_typeCode" = 17
      AND 1 = 1
      AND 1
    UNION
    SELECT
      'adorned:typed:4:["has_permission",3]:bbb' AS "member",
      "r7"."t0_typeCode" AS "t0_typeCode",
      "r7"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      'read' AS "t1_val",
      "r7"."t2_typeCode" AS "t2_typeCode",
      "r7"."t2_val" AS "t2_val"
    FROM
      "relation_5" AS "r7",
      "relation_3" AS "r8",
      "relation_10" AS "r9"
    WHERE
      "r7"."t1_typeCode" IS 1
      AND "r7"."t1_val" IS 'read'
      AND "r7"."t2_typeCode" IS "r8"."t0_typeCode"
      AND "r7"."t2_val" IS "r8"."t0_val"
      AND "r7"."t0_typeCode" IS "r9"."t0_typeCode"
      AND "r7"."t0_val" IS "r9"."t0_val"
      AND "r9"."t1_typeCode" IS 1
      AND "r9"."t1_val" IS 'read'
      AND "r8"."t1_typeCode" IS "r9"."t2_typeCode"
      AND "r8"."t1_val" IS "r9"."t2_val"
      AND "r7"."t0_typeCode" = 20
      AND "r7"."t2_typeCode" = 18
      AND "r8"."t1_typeCode" = 17
      AND 1 = 1
      AND 1
    UNION
    SELECT
      'adorned:typed:4:["has_permission",3]:bbb' AS "member",
      "r10"."t0_typeCode" AS "t0_typeCode",
      "r10"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      'read' AS "t1_val",
      "r10"."t2_typeCode" AS "t2_typeCode",
      "r10"."t2_val" AS "t2_val"
    FROM
      "relation_5" AS "r10",
      "relation_4" AS "r11",
      "relation_11" AS "r12"
    WHERE
      "r10"."t1_typeCode" IS 1
      AND "r10"."t1_val" IS 'read'
      AND "r10"."t2_typeCode" IS "r11"."t0_typeCode"
      AND "r10"."t2_val" IS "r11"."t0_val"
      AND "r10"."t0_typeCode" IS "r12"."t0_typeCode"
      AND "r10"."t0_val" IS "r12"."t0_val"
      AND "r12"."t1_typeCode" IS 1
      AND "r12"."t1_val" IS 'read'
      AND "r11"."t1_typeCode" IS "r12"."t2_typeCode"
      AND "r11"."t1_val" IS "r12"."t2_val"
      AND "r10"."t0_typeCode" = 20
      AND "r10"."t2_typeCode" = 19
      AND "r11"."t1_typeCode" = 18
      AND 1 = 1
      AND 1
    UNION
    SELECT
      'adorned:typed:4:["has_permission",3]:bbb' AS "member",
      "r13"."t0_typeCode" AS "t0_typeCode",
      "r13"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      'read' AS "t1_val",
      "r13"."t2_typeCode" AS "t2_typeCode",
      "r13"."t2_val" AS "t2_val"
    FROM
      "relation_5" AS "r13",
      "relation_0" AS "r14"
    WHERE
      "r13"."t1_typeCode" IS 1
      AND "r13"."t1_val" IS 'read'
      AND "r13"."t0_typeCode" IS "r14"."t0_typeCode"
      AND "r13"."t0_val" IS "r14"."t0_val"
      AND "r13"."t2_typeCode" IS "r14"."t1_typeCode"
      AND "r13"."t2_val" IS "r14"."t1_val"
      AND "r13"."t0_typeCode" = 20
      AND "r13"."t2_typeCode" = 16
      AND 1 = 1
      AND 1
    UNION
    SELECT
      'adorned:typed:4:["has_permission",3]:bbb' AS "member",
      "r15"."t0_typeCode" AS "t0_typeCode",
      "r15"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      'read' AS "t1_val",
      "r15"."t2_typeCode" AS "t2_typeCode",
      "r15"."t2_val" AS "t2_val"
    FROM
      "relation_5" AS "r15",
      "relation_1" AS "r16",
      "fixedpoint_1" AS "r17"
    WHERE
      "r15"."t1_typeCode" IS 1
      AND "r15"."t1_val" IS 'read'
      AND "r15"."t2_typeCode" IS "r16"."t0_typeCode"
      AND "r15"."t2_val" IS "r16"."t0_val"
      AND "r17"."member" = 'adorned:typed:4:["has_permission",3]:bbb'
      AND "r15"."t0_typeCode" IS "r17"."t0_typeCode"
      AND "r15"."t0_val" IS "r17"."t0_val"
      AND "r17"."t1_typeCode" IS 1
      AND "r17"."t1_val" IS 'read'
      AND "r16"."t1_typeCode" IS "r17"."t2_typeCode"
      AND "r16"."t1_val" IS "r17"."t2_val"
      AND "r15"."t0_typeCode" = 20
      AND "r15"."t2_typeCode" = 16
      AND 1 = 1
      AND 1
  ),
  "relation_0" AS (
    SELECT
      "r18"."t0_typeCode" AS "t0_typeCode",
      "r18"."t0_val" AS "t0_val",
      "r18"."t1_typeCode" AS "t1_typeCode",
      "r18"."t1_val" AS "t1_val"
    FROM
      (
        SELECT
          "r19"."t1_type_code" AS "t0_typeCode",
          "r19"."t1_val" AS "t0_val",
          "r19"."t2_type_code" AS "t1_typeCode",
          "r19"."t2_val" AS "t1_val"
        FROM
          "fact_folder_grant_2" AS "r19"
      ) AS "r18"
    WHERE
      "r18"."t0_typeCode" = 20
      AND "r18"."t1_typeCode" = 16
  ),
  "relation_1" AS (
    SELECT
      "r20"."t0_typeCode" AS "t0_typeCode",
      "r20"."t0_val" AS "t0_val",
      "r20"."t1_typeCode" AS "t1_typeCode",
      "r20"."t1_val" AS "t1_val"
    FROM
      (
        SELECT
          "r21"."t1_type_code" AS "t0_typeCode",
          "r21"."t1_val" AS "t0_val",
          "r21"."t2_type_code" AS "t1_typeCode",
          "r21"."t2_val" AS "t1_val"
        FROM
          "fact_parent_2" AS "r21"
      ) AS "r20"
    WHERE
      "r20"."t0_typeCode" = 16
  ),
  "relation_2" AS (
    SELECT
      "r22"."t0_typeCode" AS "t0_typeCode",
      "r22"."t0_val" AS "t0_val",
      "r22"."t1_typeCode" AS "t1_typeCode",
      "r22"."t1_val" AS "t1_val"
    FROM
      (
        SELECT
          "r23"."t1_type_code" AS "t0_typeCode",
          "r23"."t1_val" AS "t0_val",
          "r23"."t2_type_code" AS "t1_typeCode",
          "r23"."t2_val" AS "t1_val"
        FROM
          "fact_household_member_2" AS "r23"
      ) AS "r22"
    WHERE
      "r22"."t0_typeCode" = 17
      AND "r22"."t1_typeCode" = 20
  ),
  "relation_3" AS (
    SELECT
      "r24"."t0_typeCode" AS "t0_typeCode",
      "r24"."t0_val" AS "t0_val",
      "r24"."t1_typeCode" AS "t1_typeCode",
      "r24"."t1_val" AS "t1_val"
    FROM
      (
        SELECT
          "r25"."t1_type_code" AS "t0_typeCode",
          "r25"."t1_val" AS "t0_val",
          "r25"."t2_type_code" AS "t1_typeCode",
          "r25"."t2_val" AS "t1_val"
        FROM
          "fact_meeting_2" AS "r25"
      ) AS "r24"
    WHERE
      "r24"."t0_typeCode" = 18
      AND "r24"."t1_typeCode" = 17
  ),
  "relation_4" AS (
    SELECT
      "r26"."t0_typeCode" AS "t0_typeCode",
      "r26"."t0_val" AS "t0_val",
      "r26"."t1_typeCode" AS "t1_typeCode",
      "r26"."t1_val" AS "t1_val"
    FROM
      (
        SELECT
          "r27"."t1_type_code" AS "t0_typeCode",
          "r27"."t1_val" AS "t0_val",
          "r27"."t2_type_code" AS "t1_typeCode",
          "r27"."t2_val" AS "t1_val"
        FROM
          "fact_task_2" AS "r27"
      ) AS "r26"
    WHERE
      "r26"."t0_typeCode" = 19
      AND "r26"."t1_typeCode" = 18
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
      "member" = 'magic:typed:4:["has_permission",3]:bbb'
  ),
  "relation_6" AS (
    SELECT
      NULL AS "t0_typeCode",
      NULL AS "t0_val",
      NULL AS "t1_typeCode",
      NULL AS "t1_val",
      NULL AS "t2_typeCode",
      NULL AS "t2_val"
    WHERE
      0
  ),
  "relation_7" AS (
    SELECT
      "r28"."t0_typeCode" AS "t0_typeCode",
      "r28"."t0_val" AS "t0_val",
      "r28"."t1_typeCode" AS "t1_typeCode",
      "r28"."t1_val" AS "t1_val",
      "r28"."t2_typeCode" AS "t2_typeCode",
      "r28"."t2_val" AS "t2_val"
    FROM
      (
        SELECT
          "r29"."t0_typeCode" AS "t0_typeCode",
          "r29"."t0_val" AS "t0_val",
          "r29"."t1_typeCode" AS "t1_typeCode",
          "r29"."t1_val" AS "t1_val",
          "r29"."t2_typeCode" AS "t2_typeCode",
          "r29"."t2_val" AS "t2_val"
        FROM
          "relation_8" AS "r29"
        WHERE
          "r29"."t0_typeCode" = 20
      ) AS "r28"
    WHERE
      "r28"."t0_typeCode" = 20
      AND "r28"."t0_typeCode" IS 20
      AND "r28"."t0_val" IS ?1
  ),
  "relation_8" AS (
    SELECT
      "r30"."t0_typeCode" AS "t0_typeCode",
      "r30"."t0_val" AS "t0_val",
      "r30"."t1_typeCode" AS "t1_typeCode",
      "r30"."t1_val" AS "t1_val",
      "r30"."t2_typeCode" AS "t2_typeCode",
      "r30"."t2_val" AS "t2_val"
    FROM
      (
        SELECT
          "r31"."t0_typeCode" AS "t0_typeCode",
          "r31"."t0_val" AS "t0_val",
          1 AS "t1_typeCode",
          'read' AS "t1_val",
          "r31"."t1_typeCode" AS "t2_typeCode",
          "r31"."t1_val" AS "t2_val"
        FROM
          "relation_0" AS "r31"
        UNION
        SELECT
          "r33"."t0_typeCode" AS "t0_typeCode",
          "r33"."t0_val" AS "t0_val",
          1 AS "t1_typeCode",
          'read' AS "t1_val",
          "r32"."t0_typeCode" AS "t2_typeCode",
          "r32"."t0_val" AS "t2_val"
        FROM
          "relation_1" AS "r32",
          "relation_9" AS "r33"
        WHERE
          "r33"."t1_typeCode" IS 1
          AND "r33"."t1_val" IS 'read'
          AND "r32"."t1_typeCode" IS "r33"."t2_typeCode"
          AND "r32"."t1_val" IS "r33"."t2_val"
          AND "r33"."t0_typeCode" = 20
      ) AS "r30"
    WHERE
      "r30"."t0_typeCode" = 20
      AND "r30"."t0_typeCode" IS 20
      AND "r30"."t0_val" IS ?1
      AND "r30"."t1_val" IS ?2
      AND "r30"."t2_val" IS ?3
  ),
  "relation_9" AS (
    SELECT
      "t0_typeCode",
      "t0_val",
      "t1_typeCode",
      "t1_val",
      "t2_typeCode",
      "t2_val"
    FROM
      "fixedpoint_1"
    WHERE
      "member" = 'adorned:typed:4:["has_permission",3]:bbb'
  ),
  "relation_10" AS MATERIALIZED (
    SELECT
      "r34"."t0_typeCode" AS "t0_typeCode",
      "r34"."t0_val" AS "t0_val",
      "r34"."t1_typeCode" AS "t1_typeCode",
      "r34"."t1_val" AS "t1_val",
      "r34"."t2_typeCode" AS "t2_typeCode",
      "r34"."t2_val" AS "t2_val"
    FROM
      (
        SELECT
          "r35"."t1_typeCode" AS "t0_typeCode",
          "r35"."t1_val" AS "t0_val",
          1 AS "t1_typeCode",
          'read' AS "t1_val",
          "r35"."t0_typeCode" AS "t2_typeCode",
          "r35"."t0_val" AS "t2_val"
        FROM
          "relation_2" AS "r35"
      ) AS "r34"
  ),
  "relation_11" AS (
    SELECT
      "r36"."t0_typeCode" AS "t0_typeCode",
      "r36"."t0_val" AS "t0_val",
      "r36"."t1_typeCode" AS "t1_typeCode",
      "r36"."t1_val" AS "t1_val",
      "r36"."t2_typeCode" AS "t2_typeCode",
      "r36"."t2_val" AS "t2_val"
    FROM
      (
        SELECT
          "r38"."t0_typeCode" AS "t0_typeCode",
          "r38"."t0_val" AS "t0_val",
          1 AS "t1_typeCode",
          'read' AS "t1_val",
          "r37"."t0_typeCode" AS "t2_typeCode",
          "r37"."t0_val" AS "t2_val"
        FROM
          "relation_3" AS "r37",
          "relation_10" AS "r38"
        WHERE
          "r37"."t1_typeCode" IS "r38"."t2_typeCode"
          AND "r37"."t1_val" IS "r38"."t2_val"
      ) AS "r36"
  )
SELECT
  1 AS "unit"
WHERE
  EXISTS (
    SELECT
      1 AS "unit"
    FROM
      "relation_7" AS "r39"
    WHERE
      "r39"."t0_typeCode" IS 20
      AND "r39"."t0_val" IS ?1
  )
-- Parameters: ["bob","read","grandchild"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Folder"},"encodedComponent":"val"}]
