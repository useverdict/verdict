SELECT
  1
FROM
  "fact_member_2" AS "s1"
  CROSS JOIN "fact_team_document_2" AS "s2"
  CROSS JOIN (
    SELECT
      "s3"."t1_type_code" AS "t0_typeCode",
      "s3"."t1_val" AS "t0_value",
      "s3"."t2_type_code" AS "t1_typeCode",
      "s3"."t2_val" AS "t1_value"
    FROM
      "fact_grant_0_2" AS "s3"
    WHERE
      NOT (
        EXISTS (
          SELECT
            1
          FROM
            "fact_blocked_1" AS "s4"
          WHERE
            "s4"."t1_type_code" = "s3"."t1_type_code"
            AND "s4"."t1_val" = "s3"."t1_val"
        )
      )
    UNION ALL
    SELECT
      "s5"."t1_type_code" AS "t0_typeCode",
      "s5"."t1_val" AS "t0_value",
      "s5"."t2_type_code" AS "t1_typeCode",
      "s5"."t2_val" AS "t1_value"
    FROM
      "fact_grant_1_2" AS "s5"
    WHERE
      NOT (
        EXISTS (
          SELECT
            1
          FROM
            "fact_blocked_1" AS "s6"
          WHERE
            "s6"."t1_type_code" = "s5"."t1_type_code"
            AND "s6"."t1_val" = "s5"."t1_val"
        )
      )
    UNION ALL
    SELECT
      "s7"."t1_type_code" AS "t0_typeCode",
      "s7"."t1_val" AS "t0_value",
      "s7"."t2_type_code" AS "t1_typeCode",
      "s7"."t2_val" AS "t1_value"
    FROM
      "fact_grant_2_2" AS "s7"
    WHERE
      NOT (
        EXISTS (
          SELECT
            1
          FROM
            "fact_blocked_1" AS "s8"
          WHERE
            "s8"."t1_type_code" = "s7"."t1_type_code"
            AND "s8"."t1_val" = "s7"."t1_val"
        )
      )
    UNION ALL
    SELECT
      "s9"."t1_type_code" AS "t0_typeCode",
      "s9"."t1_val" AS "t0_value",
      "s9"."t2_type_code" AS "t1_typeCode",
      "s9"."t2_val" AS "t1_value"
    FROM
      "fact_grant_3_2" AS "s9"
    WHERE
      NOT (
        EXISTS (
          SELECT
            1
          FROM
            "fact_blocked_1" AS "s10"
          WHERE
            "s10"."t1_type_code" = "s9"."t1_type_code"
            AND "s10"."t1_val" = "s9"."t1_val"
        )
      )
    UNION ALL
    SELECT
      "s11"."t1_type_code" AS "t0_typeCode",
      "s11"."t1_val" AS "t0_value",
      "s11"."t2_type_code" AS "t1_typeCode",
      "s11"."t2_val" AS "t1_value"
    FROM
      "fact_grant_4_2" AS "s11"
    WHERE
      NOT (
        EXISTS (
          SELECT
            1
          FROM
            "fact_blocked_1" AS "s12"
          WHERE
            "s12"."t1_type_code" = "s11"."t1_type_code"
            AND "s12"."t1_val" = "s11"."t1_val"
        )
      )
    UNION ALL
    SELECT
      "s13"."t1_type_code" AS "t0_typeCode",
      "s13"."t1_val" AS "t0_value",
      "s13"."t2_type_code" AS "t1_typeCode",
      "s13"."t2_val" AS "t1_value"
    FROM
      "fact_grant_5_2" AS "s13"
    WHERE
      NOT (
        EXISTS (
          SELECT
            1
          FROM
            "fact_blocked_1" AS "s14"
          WHERE
            "s14"."t1_type_code" = "s13"."t1_type_code"
            AND "s14"."t1_val" = "s13"."t1_val"
        )
      )
    UNION ALL
    SELECT
      "s15"."t1_type_code" AS "t0_typeCode",
      "s15"."t1_val" AS "t0_value",
      "s15"."t2_type_code" AS "t1_typeCode",
      "s15"."t2_val" AS "t1_value"
    FROM
      "fact_grant_6_2" AS "s15"
    WHERE
      NOT (
        EXISTS (
          SELECT
            1
          FROM
            "fact_blocked_1" AS "s16"
          WHERE
            "s16"."t1_type_code" = "s15"."t1_type_code"
            AND "s16"."t1_val" = "s15"."t1_val"
        )
      )
    UNION ALL
    SELECT
      "s17"."t1_type_code" AS "t0_typeCode",
      "s17"."t1_val" AS "t0_value",
      "s17"."t2_type_code" AS "t1_typeCode",
      "s17"."t2_val" AS "t1_value"
    FROM
      "fact_grant_7_2" AS "s17"
    WHERE
      NOT (
        EXISTS (
          SELECT
            1
          FROM
            "fact_blocked_1" AS "s18"
          WHERE
            "s18"."t1_type_code" = "s17"."t1_type_code"
            AND "s18"."t1_val" = "s17"."t1_val"
        )
      )
  ) AS "r19"
WHERE
  "s2"."t1_type_code" = "s1"."t2_type_code"
  AND "s2"."t1_val" = "s1"."t2_val"
  AND "r19"."t0_typeCode" = "s1"."t1_type_code"
  AND "r19"."t0_value" = "s1"."t1_val"
  AND "r19"."t1_typeCode" = "s2"."t2_type_code"
  AND "r19"."t1_value" = "s2"."t2_val"
  AND "s1"."t1_type_code" = 18
  AND "s1"."t1_val" = ?1
  AND 'read' = 'read'
  AND "s2"."t2_type_code" = 16
  AND "s2"."t2_val" = ?2
-- Parameters: ["user-0","guide"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Document"},"encodedComponent":"val"}]
