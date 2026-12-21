SELECT
  1 AS "unit"
WHERE
  EXISTS (
    SELECT
      1
    FROM
      "fact_member_2" AS "fact_0",
      "fact_team_grant_0_2" AS "fact_1"
    WHERE
      ?1 IS ?2
      AND "fact_0"."t1_type_code" IS 18
      AND "fact_0"."t1_val" IS ?3
      AND "fact_1"."t1_type_code" IS "fact_0"."t2_type_code"
      AND "fact_1"."t1_val" IS "fact_0"."t2_val"
      AND "fact_1"."t2_type_code" IS 16
      AND "fact_1"."t2_val" IS ?4
      AND NOT EXISTS (
        SELECT
          1
        FROM
          "fact_excluded_2" AS "fact_2"
        WHERE
          "fact_2"."t1_type_code" IS "fact_0"."t2_type_code"
          AND "fact_2"."t1_val" IS "fact_0"."t2_val"
          AND "fact_2"."t2_type_code" IS 16
          AND "fact_2"."t2_val" IS ?4
      )
    UNION ALL
    SELECT
      1
    FROM
      "fact_member_2" AS "fact_0",
      "fact_team_grant_1_2" AS "fact_1"
    WHERE
      ?1 IS ?2
      AND "fact_0"."t1_type_code" IS 18
      AND "fact_0"."t1_val" IS ?3
      AND "fact_1"."t1_type_code" IS "fact_0"."t2_type_code"
      AND "fact_1"."t1_val" IS "fact_0"."t2_val"
      AND "fact_1"."t2_type_code" IS 16
      AND "fact_1"."t2_val" IS ?4
      AND NOT EXISTS (
        SELECT
          1
        FROM
          "fact_excluded_2" AS "fact_2"
        WHERE
          "fact_2"."t1_type_code" IS "fact_0"."t2_type_code"
          AND "fact_2"."t1_val" IS "fact_0"."t2_val"
          AND "fact_2"."t2_type_code" IS 16
          AND "fact_2"."t2_val" IS ?4
      )
    UNION ALL
    SELECT
      1
    FROM
      "fact_member_2" AS "fact_0",
      "fact_team_grant_2_2" AS "fact_1"
    WHERE
      ?1 IS ?2
      AND "fact_0"."t1_type_code" IS 18
      AND "fact_0"."t1_val" IS ?3
      AND "fact_1"."t1_type_code" IS "fact_0"."t2_type_code"
      AND "fact_1"."t1_val" IS "fact_0"."t2_val"
      AND "fact_1"."t2_type_code" IS 16
      AND "fact_1"."t2_val" IS ?4
      AND NOT EXISTS (
        SELECT
          1
        FROM
          "fact_excluded_2" AS "fact_2"
        WHERE
          "fact_2"."t1_type_code" IS "fact_0"."t2_type_code"
          AND "fact_2"."t1_val" IS "fact_0"."t2_val"
          AND "fact_2"."t2_type_code" IS 16
          AND "fact_2"."t2_val" IS ?4
      )
    UNION ALL
    SELECT
      1
    FROM
      "fact_member_2" AS "fact_0",
      "fact_team_grant_3_2" AS "fact_1"
    WHERE
      ?1 IS ?2
      AND "fact_0"."t1_type_code" IS 18
      AND "fact_0"."t1_val" IS ?3
      AND "fact_1"."t1_type_code" IS "fact_0"."t2_type_code"
      AND "fact_1"."t1_val" IS "fact_0"."t2_val"
      AND "fact_1"."t2_type_code" IS 16
      AND "fact_1"."t2_val" IS ?4
      AND NOT EXISTS (
        SELECT
          1
        FROM
          "fact_excluded_2" AS "fact_2"
        WHERE
          "fact_2"."t1_type_code" IS "fact_0"."t2_type_code"
          AND "fact_2"."t1_val" IS "fact_0"."t2_val"
          AND "fact_2"."t2_type_code" IS 16
          AND "fact_2"."t2_val" IS ?4
      )
    UNION ALL
    SELECT
      1
    FROM
      "fact_member_2" AS "fact_0",
      "fact_team_grant_4_2" AS "fact_1"
    WHERE
      ?1 IS ?2
      AND "fact_0"."t1_type_code" IS 18
      AND "fact_0"."t1_val" IS ?3
      AND "fact_1"."t1_type_code" IS "fact_0"."t2_type_code"
      AND "fact_1"."t1_val" IS "fact_0"."t2_val"
      AND "fact_1"."t2_type_code" IS 16
      AND "fact_1"."t2_val" IS ?4
      AND NOT EXISTS (
        SELECT
          1
        FROM
          "fact_excluded_2" AS "fact_2"
        WHERE
          "fact_2"."t1_type_code" IS "fact_0"."t2_type_code"
          AND "fact_2"."t1_val" IS "fact_0"."t2_val"
          AND "fact_2"."t2_type_code" IS 16
          AND "fact_2"."t2_val" IS ?4
      )
    UNION ALL
    SELECT
      1
    FROM
      "fact_member_2" AS "fact_0",
      "fact_team_grant_5_2" AS "fact_1"
    WHERE
      ?1 IS ?2
      AND "fact_0"."t1_type_code" IS 18
      AND "fact_0"."t1_val" IS ?3
      AND "fact_1"."t1_type_code" IS "fact_0"."t2_type_code"
      AND "fact_1"."t1_val" IS "fact_0"."t2_val"
      AND "fact_1"."t2_type_code" IS 16
      AND "fact_1"."t2_val" IS ?4
      AND NOT EXISTS (
        SELECT
          1
        FROM
          "fact_excluded_2" AS "fact_2"
        WHERE
          "fact_2"."t1_type_code" IS "fact_0"."t2_type_code"
          AND "fact_2"."t1_val" IS "fact_0"."t2_val"
          AND "fact_2"."t2_type_code" IS 16
          AND "fact_2"."t2_val" IS ?4
      )
    UNION ALL
    SELECT
      1
    FROM
      "fact_member_2" AS "fact_0",
      "fact_team_grant_6_2" AS "fact_1"
    WHERE
      ?1 IS ?2
      AND "fact_0"."t1_type_code" IS 18
      AND "fact_0"."t1_val" IS ?3
      AND "fact_1"."t1_type_code" IS "fact_0"."t2_type_code"
      AND "fact_1"."t1_val" IS "fact_0"."t2_val"
      AND "fact_1"."t2_type_code" IS 16
      AND "fact_1"."t2_val" IS ?4
      AND NOT EXISTS (
        SELECT
          1
        FROM
          "fact_excluded_2" AS "fact_2"
        WHERE
          "fact_2"."t1_type_code" IS "fact_0"."t2_type_code"
          AND "fact_2"."t1_val" IS "fact_0"."t2_val"
          AND "fact_2"."t2_type_code" IS 16
          AND "fact_2"."t2_val" IS ?4
      )
    UNION ALL
    SELECT
      1
    FROM
      "fact_member_2" AS "fact_0",
      "fact_team_grant_7_2" AS "fact_1"
    WHERE
      ?1 IS ?2
      AND "fact_0"."t1_type_code" IS 18
      AND "fact_0"."t1_val" IS ?3
      AND "fact_1"."t1_type_code" IS "fact_0"."t2_type_code"
      AND "fact_1"."t1_val" IS "fact_0"."t2_val"
      AND "fact_1"."t2_type_code" IS 16
      AND "fact_1"."t2_val" IS ?4
      AND NOT EXISTS (
        SELECT
          1
        FROM
          "fact_excluded_2" AS "fact_2"
        WHERE
          "fact_2"."t1_type_code" IS "fact_0"."t2_type_code"
          AND "fact_2"."t1_val" IS "fact_0"."t2_val"
          AND "fact_2"."t2_type_code" IS 16
          AND "fact_2"."t2_val" IS ?4
      )
  )
-- Parameters: ["read","read","alice","guide"]
-- Parameter origins: [{"kind":"policy-literal","policyLiteral":{"id":"literal:0","value":{"kind":"constant","value":"read"}},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Document"},"encodedComponent":"val"}]
