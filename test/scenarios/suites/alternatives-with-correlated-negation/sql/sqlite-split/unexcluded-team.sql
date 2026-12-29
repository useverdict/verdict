SELECT
  1
FROM
  "fact_member_2" AS "s1"
  CROSS JOIN "fact_team_grant_0_2" AS "s2"
WHERE
  "s2"."t1_type_code" = "s1"."t2_type_code"
  AND "s2"."t1_val" = "s1"."t2_val"
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        "fact_excluded_2" AS "s3"
      WHERE
        "s3"."t1_type_code" = "s1"."t2_type_code"
        AND "s3"."t1_val" = "s1"."t2_val"
        AND "s3"."t2_type_code" = "s2"."t2_type_code"
        AND "s3"."t2_val" = "s2"."t2_val"
    )
  )
  AND "s1"."t1_type_code" = 18
  AND "s1"."t1_val" = ?1
  AND 'read' = 'read'
  AND "s2"."t2_type_code" = 16
  AND "s2"."t2_val" = ?2
UNION ALL
SELECT
  1
FROM
  "fact_member_2" AS "s4"
  CROSS JOIN "fact_team_grant_1_2" AS "s5"
WHERE
  "s5"."t1_type_code" = "s4"."t2_type_code"
  AND "s5"."t1_val" = "s4"."t2_val"
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        "fact_excluded_2" AS "s6"
      WHERE
        "s6"."t1_type_code" = "s4"."t2_type_code"
        AND "s6"."t1_val" = "s4"."t2_val"
        AND "s6"."t2_type_code" = "s5"."t2_type_code"
        AND "s6"."t2_val" = "s5"."t2_val"
    )
  )
  AND "s4"."t1_type_code" = 18
  AND "s4"."t1_val" = ?1
  AND 'read' = 'read'
  AND "s5"."t2_type_code" = 16
  AND "s5"."t2_val" = ?2
UNION ALL
SELECT
  1
FROM
  "fact_member_2" AS "s7"
  CROSS JOIN "fact_team_grant_2_2" AS "s8"
WHERE
  "s8"."t1_type_code" = "s7"."t2_type_code"
  AND "s8"."t1_val" = "s7"."t2_val"
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        "fact_excluded_2" AS "s9"
      WHERE
        "s9"."t1_type_code" = "s7"."t2_type_code"
        AND "s9"."t1_val" = "s7"."t2_val"
        AND "s9"."t2_type_code" = "s8"."t2_type_code"
        AND "s9"."t2_val" = "s8"."t2_val"
    )
  )
  AND "s7"."t1_type_code" = 18
  AND "s7"."t1_val" = ?1
  AND 'read' = 'read'
  AND "s8"."t2_type_code" = 16
  AND "s8"."t2_val" = ?2
UNION ALL
SELECT
  1
FROM
  "fact_member_2" AS "s10"
  CROSS JOIN "fact_team_grant_3_2" AS "s11"
WHERE
  "s11"."t1_type_code" = "s10"."t2_type_code"
  AND "s11"."t1_val" = "s10"."t2_val"
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        "fact_excluded_2" AS "s12"
      WHERE
        "s12"."t1_type_code" = "s10"."t2_type_code"
        AND "s12"."t1_val" = "s10"."t2_val"
        AND "s12"."t2_type_code" = "s11"."t2_type_code"
        AND "s12"."t2_val" = "s11"."t2_val"
    )
  )
  AND "s10"."t1_type_code" = 18
  AND "s10"."t1_val" = ?1
  AND 'read' = 'read'
  AND "s11"."t2_type_code" = 16
  AND "s11"."t2_val" = ?2
UNION ALL
SELECT
  1
FROM
  "fact_member_2" AS "s13"
  CROSS JOIN "fact_team_grant_4_2" AS "s14"
WHERE
  "s14"."t1_type_code" = "s13"."t2_type_code"
  AND "s14"."t1_val" = "s13"."t2_val"
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        "fact_excluded_2" AS "s15"
      WHERE
        "s15"."t1_type_code" = "s13"."t2_type_code"
        AND "s15"."t1_val" = "s13"."t2_val"
        AND "s15"."t2_type_code" = "s14"."t2_type_code"
        AND "s15"."t2_val" = "s14"."t2_val"
    )
  )
  AND "s13"."t1_type_code" = 18
  AND "s13"."t1_val" = ?1
  AND 'read' = 'read'
  AND "s14"."t2_type_code" = 16
  AND "s14"."t2_val" = ?2
UNION ALL
SELECT
  1
FROM
  "fact_member_2" AS "s16"
  CROSS JOIN "fact_team_grant_5_2" AS "s17"
WHERE
  "s17"."t1_type_code" = "s16"."t2_type_code"
  AND "s17"."t1_val" = "s16"."t2_val"
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        "fact_excluded_2" AS "s18"
      WHERE
        "s18"."t1_type_code" = "s16"."t2_type_code"
        AND "s18"."t1_val" = "s16"."t2_val"
        AND "s18"."t2_type_code" = "s17"."t2_type_code"
        AND "s18"."t2_val" = "s17"."t2_val"
    )
  )
  AND "s16"."t1_type_code" = 18
  AND "s16"."t1_val" = ?1
  AND 'read' = 'read'
  AND "s17"."t2_type_code" = 16
  AND "s17"."t2_val" = ?2
UNION ALL
SELECT
  1
FROM
  "fact_member_2" AS "s19"
  CROSS JOIN "fact_team_grant_6_2" AS "s20"
WHERE
  "s20"."t1_type_code" = "s19"."t2_type_code"
  AND "s20"."t1_val" = "s19"."t2_val"
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        "fact_excluded_2" AS "s21"
      WHERE
        "s21"."t1_type_code" = "s19"."t2_type_code"
        AND "s21"."t1_val" = "s19"."t2_val"
        AND "s21"."t2_type_code" = "s20"."t2_type_code"
        AND "s21"."t2_val" = "s20"."t2_val"
    )
  )
  AND "s19"."t1_type_code" = 18
  AND "s19"."t1_val" = ?1
  AND 'read' = 'read'
  AND "s20"."t2_type_code" = 16
  AND "s20"."t2_val" = ?2
UNION ALL
SELECT
  1
FROM
  "fact_member_2" AS "s22"
  CROSS JOIN "fact_team_grant_7_2" AS "s23"
WHERE
  "s23"."t1_type_code" = "s22"."t2_type_code"
  AND "s23"."t1_val" = "s22"."t2_val"
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        "fact_excluded_2" AS "s24"
      WHERE
        "s24"."t1_type_code" = "s22"."t2_type_code"
        AND "s24"."t1_val" = "s22"."t2_val"
        AND "s24"."t2_type_code" = "s23"."t2_type_code"
        AND "s24"."t2_val" = "s23"."t2_val"
    )
  )
  AND "s22"."t1_type_code" = 18
  AND "s22"."t1_val" = ?1
  AND 'read' = 'read'
  AND "s23"."t2_type_code" = 16
  AND "s23"."t2_val" = ?2
-- Parameters: ["alice","guide"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Document"},"encodedComponent":"val"}]
