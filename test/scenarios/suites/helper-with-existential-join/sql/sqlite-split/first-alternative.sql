WITH
  "input2" ("k0", "v0") AS NOT MATERIALIZED (
    SELECT
      "s1"."t1_type_code" AS "k0",
      "s1"."t1_val" AS "v0"
    FROM
      "fact_blocked_1" AS "s1"
  )
SELECT
  1
FROM
  "fact_member_2" AS "s3"
  JOIN "fact_team_document_2" AS "s4" ON "s4"."t1_type_code" = "s3"."t2_type_code"
  AND "s4"."t1_val" = "s3"."t2_val"
WHERE
  "s3"."t1_type_code" = 18
  AND "s3"."t1_val" = ?1
  AND "s4"."t2_type_code" = 16
  AND "s4"."t2_val" = ?2
  AND (
    NOT (
      EXISTS (
        SELECT
          1
        FROM
          "input2" AS "r6"
        WHERE
          "r6"."k0" = 18
          AND "r6"."v0" = ?1
      )
    )
    AND (
      EXISTS (
        SELECT
          1
        FROM
          "fact_grant_0_2" AS "s5"
        WHERE
          "s5"."t1_type_code" = 18
          AND "s5"."t1_val" = ?1
          AND "s5"."t2_type_code" = 16
          AND "s5"."t2_val" = ?2
      )
      OR EXISTS (
        SELECT
          1
        FROM
          "fact_grant_1_2" AS "s7"
        WHERE
          "s7"."t1_type_code" = 18
          AND "s7"."t1_val" = ?1
          AND "s7"."t2_type_code" = 16
          AND "s7"."t2_val" = ?2
      )
      OR EXISTS (
        SELECT
          1
        FROM
          "fact_grant_2_2" AS "s8"
        WHERE
          "s8"."t1_type_code" = 18
          AND "s8"."t1_val" = ?1
          AND "s8"."t2_type_code" = 16
          AND "s8"."t2_val" = ?2
      )
      OR EXISTS (
        SELECT
          1
        FROM
          "fact_grant_3_2" AS "s9"
        WHERE
          "s9"."t1_type_code" = 18
          AND "s9"."t1_val" = ?1
          AND "s9"."t2_type_code" = 16
          AND "s9"."t2_val" = ?2
      )
      OR EXISTS (
        SELECT
          1
        FROM
          "fact_grant_4_2" AS "s10"
        WHERE
          "s10"."t1_type_code" = 18
          AND "s10"."t1_val" = ?1
          AND "s10"."t2_type_code" = 16
          AND "s10"."t2_val" = ?2
      )
      OR EXISTS (
        SELECT
          1
        FROM
          "fact_grant_5_2" AS "s11"
        WHERE
          "s11"."t1_type_code" = 18
          AND "s11"."t1_val" = ?1
          AND "s11"."t2_type_code" = 16
          AND "s11"."t2_val" = ?2
      )
      OR EXISTS (
        SELECT
          1
        FROM
          "fact_grant_6_2" AS "s12"
        WHERE
          "s12"."t1_type_code" = 18
          AND "s12"."t1_val" = ?1
          AND "s12"."t2_type_code" = 16
          AND "s12"."t2_val" = ?2
      )
      OR EXISTS (
        SELECT
          1
        FROM
          "fact_grant_7_2" AS "s13"
        WHERE
          "s13"."t1_type_code" = 18
          AND "s13"."t1_val" = ?1
          AND "s13"."t2_type_code" = 16
          AND "s13"."t2_val" = ?2
      )
    )
  )
-- Parameters: ["user-0","guide"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Document"},"encodedComponent":"val"}]
