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
      'magic:["permission",3]:bbb' AS "member",
      17 AS "t0_typeCode",
      ?1 AS "t0_val",
      1 AS "t1_typeCode",
      ?2 AS "t1_val",
      16 AS "t2_typeCode",
      ?3 AS "t2_val"
    UNION
    SELECT
      'magic:["permission",3]:bbb' AS "member",
      17 AS "t0_typeCode",
      ?1 AS "t0_val",
      1 AS "t1_typeCode",
      ?4 AS "t1_val",
      "r1"."t1_typeCode" AS "t2_typeCode",
      "r1"."t1_val" AS "t2_val"
    FROM
      "fixedpoint_0" AS "r0",
      "relation_1" AS "r1"
    WHERE
      "r0"."member" = 'magic:["permission",3]:bbb'
      AND "r0"."t1_typeCode" IS 1
      AND "r0"."t1_val" IS ?5
      AND "r0"."t2_typeCode" IS "r1"."t0_typeCode"
      AND "r0"."t2_val" IS "r1"."t0_val"
    UNION
    SELECT
      'magic:["permission",3]:bbb' AS "member",
      17 AS "t0_typeCode",
      ?1 AS "t0_val",
      1 AS "t1_typeCode",
      ?5 AS "t1_val",
      "r3"."t1_typeCode" AS "t2_typeCode",
      "r3"."t1_val" AS "t2_val"
    FROM
      "fixedpoint_0" AS "r2",
      "relation_1" AS "r3"
    WHERE
      "r2"."member" = 'magic:["permission",3]:bbb'
      AND "r2"."t1_typeCode" IS 1
      AND "r2"."t1_val" IS ?4
      AND "r2"."t2_typeCode" IS "r3"."t0_typeCode"
      AND "r2"."t2_val" IS "r3"."t0_val"
    UNION
    SELECT
      'magic:["permission",3]:bbb' AS "member",
      17 AS "t0_typeCode",
      ?1 AS "t0_val",
      1 AS "t1_typeCode",
      ?4 AS "t1_val",
      "r5"."t1_typeCode" AS "t2_typeCode",
      "r5"."t1_val" AS "t2_val"
    FROM
      "fixedpoint_0" AS "r4",
      "relation_1" AS "r5"
    WHERE
      "r4"."member" = 'magic:["permission",3]:bbb'
      AND "r4"."t1_typeCode" IS 1
      AND "r4"."t1_val" IS ?5
      AND "r4"."t2_typeCode" IS "r5"."t0_typeCode"
      AND "r4"."t2_val" IS "r5"."t0_val"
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
      'adorned:["permission",3]:bbb' AS "member",
      "r6"."t0_typeCode" AS "t0_typeCode",
      "r6"."t0_val" AS "t0_val",
      "r6"."t1_typeCode" AS "t1_typeCode",
      "r6"."t1_val" AS "t1_val",
      "r6"."t2_typeCode" AS "t2_typeCode",
      "r6"."t2_val" AS "t2_val"
    FROM
      "relation_2" AS "r6",
      "relation_3" AS "r7"
    WHERE
      "r6"."t0_typeCode" IS "r7"."t0_typeCode"
      AND "r6"."t0_val" IS "r7"."t0_val"
      AND "r6"."t1_typeCode" IS "r7"."t1_typeCode"
      AND "r6"."t1_val" IS "r7"."t1_val"
      AND "r6"."t2_typeCode" IS "r7"."t2_typeCode"
      AND "r6"."t2_val" IS "r7"."t2_val"
    UNION
    SELECT
      'adorned:["permission",3]:bbb' AS "member",
      "r8"."t0_typeCode" AS "t0_typeCode",
      "r8"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      ?5 AS "t1_val",
      "r8"."t2_typeCode" AS "t2_typeCode",
      "r8"."t2_val" AS "t2_val"
    FROM
      "relation_2" AS "r8",
      "relation_0" AS "r9"
    WHERE
      "r8"."t1_typeCode" IS 1
      AND "r8"."t1_val" IS ?5
      AND "r8"."t0_typeCode" IS "r9"."t0_typeCode"
      AND "r8"."t0_val" IS "r9"."t0_val"
      AND "r9"."t1_typeCode" IS 1
      AND "r9"."t1_val" IS ?6
      AND "r8"."t2_typeCode" IS "r9"."t2_typeCode"
      AND "r8"."t2_val" IS "r9"."t2_val"
      AND "r8"."t0_typeCode" = 17
      AND "r8"."t2_typeCode" = 16
    UNION
    SELECT
      'adorned:["permission",3]:bbb' AS "member",
      "r10"."t0_typeCode" AS "t0_typeCode",
      "r10"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      ?4 AS "t1_val",
      "r10"."t2_typeCode" AS "t2_typeCode",
      "r10"."t2_val" AS "t2_val"
    FROM
      "relation_2" AS "r10",
      "relation_0" AS "r11"
    WHERE
      "r10"."t1_typeCode" IS 1
      AND "r10"."t1_val" IS ?4
      AND "r10"."t0_typeCode" IS "r11"."t0_typeCode"
      AND "r10"."t0_val" IS "r11"."t0_val"
      AND "r11"."t1_typeCode" IS 1
      AND "r11"."t1_val" IS ?6
      AND "r10"."t2_typeCode" IS "r11"."t2_typeCode"
      AND "r10"."t2_val" IS "r11"."t2_val"
      AND "r10"."t0_typeCode" = 17
      AND "r10"."t2_typeCode" = 16
    UNION
    SELECT
      'adorned:["permission",3]:bbb' AS "member",
      "r12"."t0_typeCode" AS "t0_typeCode",
      "r12"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      ?5 AS "t1_val",
      "r12"."t2_typeCode" AS "t2_typeCode",
      "r12"."t2_val" AS "t2_val"
    FROM
      "relation_2" AS "r12",
      "relation_1" AS "r13",
      "fixedpoint_1" AS "r14"
    WHERE
      "r12"."t1_typeCode" IS 1
      AND "r12"."t1_val" IS ?5
      AND "r12"."t2_typeCode" IS "r13"."t0_typeCode"
      AND "r12"."t2_val" IS "r13"."t0_val"
      AND "r14"."member" = 'adorned:["permission",3]:bbb'
      AND "r12"."t0_typeCode" IS "r14"."t0_typeCode"
      AND "r12"."t0_val" IS "r14"."t0_val"
      AND "r14"."t1_typeCode" IS 1
      AND "r14"."t1_val" IS ?4
      AND "r13"."t1_typeCode" IS "r14"."t2_typeCode"
      AND "r13"."t1_val" IS "r14"."t2_val"
      AND "r12"."t0_typeCode" = 17
      AND "r12"."t2_typeCode" = 16
      AND "r13"."t1_typeCode" = 16
    UNION
    SELECT
      'adorned:["permission",3]:bbb' AS "member",
      "r15"."t0_typeCode" AS "t0_typeCode",
      "r15"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      ?4 AS "t1_val",
      "r15"."t2_typeCode" AS "t2_typeCode",
      "r15"."t2_val" AS "t2_val"
    FROM
      "relation_2" AS "r15",
      "relation_1" AS "r16",
      "fixedpoint_1" AS "r17"
    WHERE
      "r15"."t1_typeCode" IS 1
      AND "r15"."t1_val" IS ?4
      AND "r15"."t2_typeCode" IS "r16"."t0_typeCode"
      AND "r15"."t2_val" IS "r16"."t0_val"
      AND "r17"."member" = 'adorned:["permission",3]:bbb'
      AND "r15"."t0_typeCode" IS "r17"."t0_typeCode"
      AND "r15"."t0_val" IS "r17"."t0_val"
      AND "r17"."t1_typeCode" IS 1
      AND "r17"."t1_val" IS ?5
      AND "r16"."t1_typeCode" IS "r17"."t2_typeCode"
      AND "r16"."t1_val" IS "r17"."t2_val"
      AND "r15"."t0_typeCode" = 17
      AND "r15"."t2_typeCode" = 16
      AND "r16"."t1_typeCode" = 16
    UNION
    SELECT
      'adorned:["permission",3]:bbb' AS "member",
      "r18"."t0_typeCode" AS "t0_typeCode",
      "r18"."t0_val" AS "t0_val",
      1 AS "t1_typeCode",
      ?5 AS "t1_val",
      "r18"."t2_typeCode" AS "t2_typeCode",
      "r18"."t2_val" AS "t2_val"
    FROM
      "relation_2" AS "r18",
      "relation_1" AS "r19",
      "fixedpoint_1" AS "r20"
    WHERE
      "r18"."t1_typeCode" IS 1
      AND "r18"."t1_val" IS ?5
      AND "r18"."t2_typeCode" IS "r19"."t0_typeCode"
      AND "r18"."t2_val" IS "r19"."t0_val"
      AND "r20"."member" = 'adorned:["permission",3]:bbb'
      AND "r18"."t0_typeCode" IS "r20"."t0_typeCode"
      AND "r18"."t0_val" IS "r20"."t0_val"
      AND "r20"."t1_typeCode" IS 1
      AND "r20"."t1_val" IS ?4
      AND "r19"."t1_typeCode" IS "r20"."t2_typeCode"
      AND "r19"."t1_val" IS "r20"."t2_val"
      AND "r18"."t0_typeCode" = 17
      AND "r18"."t2_typeCode" = 16
      AND "r19"."t1_typeCode" = 16
  ),
  "relation_0" AS (
    SELECT
      "r21"."t1_type_code" AS "t0_typeCode",
      "r21"."t1_val" AS "t0_val",
      "r21"."t2_type_code" AS "t1_typeCode",
      "r21"."t2_val" AS "t1_val",
      "r21"."t3_type_code" AS "t2_typeCode",
      "r21"."t3_val" AS "t2_val"
    FROM
      "fact_role_3" AS "r21"
  ),
  "relation_1" AS (
    SELECT
      "r22"."t1_type_code" AS "t0_typeCode",
      "r22"."t1_val" AS "t0_val",
      "r22"."t2_type_code" AS "t1_typeCode",
      "r22"."t2_val" AS "t1_val"
    FROM
      "fact_parent_2" AS "r22"
  ),
  "relation_2" AS (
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
      "member" = 'magic:["permission",3]:bbb'
  ),
  "relation_3" AS (
    SELECT
      "r23"."t1_type_code" AS "t0_typeCode",
      "r23"."t1_val" AS "t0_val",
      "r23"."t2_type_code" AS "t1_typeCode",
      "r23"."t2_val" AS "t1_val",
      "r23"."t3_type_code" AS "t2_typeCode",
      "r23"."t3_val" AS "t2_val"
    FROM
      "fact_permission_3" AS "r23"
  ),
  "relation_4" AS (
    SELECT
      "r24"."t0_typeCode" AS "t0_typeCode",
      "r24"."t0_val" AS "t0_val",
      "r24"."t1_typeCode" AS "t1_typeCode",
      "r24"."t1_val" AS "t1_val",
      "r24"."t2_typeCode" AS "t2_typeCode",
      "r24"."t2_val" AS "t2_val"
    FROM
      (
        SELECT
          "r25"."t0_typeCode" AS "t0_typeCode",
          "r25"."t0_val" AS "t0_val",
          "r25"."t1_typeCode" AS "t1_typeCode",
          "r25"."t1_val" AS "t1_val",
          "r25"."t2_typeCode" AS "t2_typeCode",
          "r25"."t2_val" AS "t2_val"
        FROM
          "relation_5" AS "r25"
        WHERE
          "r25"."t0_typeCode" = 17
          AND "r25"."t2_typeCode" = 16
      ) AS "r24"
    WHERE
      "r24"."t0_typeCode" IS 17
      AND "r24"."t0_val" IS ?1
      AND "r24"."t1_typeCode" IS 1
      AND "r24"."t1_val" IS ?2
      AND "r24"."t2_typeCode" IS 16
      AND "r24"."t2_val" IS ?3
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
      "fixedpoint_1"
    WHERE
      "member" = 'adorned:["permission",3]:bbb'
  )
SELECT
  1 AS "unit"
WHERE
  EXISTS (
    SELECT
      1 AS "unit"
    FROM
      "relation_4" AS "r26"
    WHERE
      "r26"."t0_typeCode" IS 17
      AND "r26"."t0_val" IS ?1
      AND "r26"."t1_typeCode" IS 1
      AND "r26"."t1_val" IS ?2
      AND "r26"."t2_typeCode" IS 16
      AND "r26"."t2_val" IS ?3
  )
-- Parameters: ["u","read","start","write","read","member"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Document"},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:13","value":{"kind":"constant","value":"write"}},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:12","value":{"kind":"constant","value":"read"}},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:1","value":{"kind":"constant","value":"member"}},"encodedComponent":"val"}]
