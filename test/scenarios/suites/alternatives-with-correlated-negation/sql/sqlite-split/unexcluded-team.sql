WITH
  "input2" ("k0", "v0", "k1", "v1") AS NOT MATERIALIZED (
    SELECT
      "s1"."t1_type_code" AS "k0",
      "s1"."t1_val" AS "v0",
      "s1"."t2_type_code" AS "k1",
      "s1"."t2_val" AS "v1"
    FROM
      "fact_excluded_2" AS "s1"
  ),
  "input4" ("k0", "v0", "k1", "v1") AS NOT MATERIALIZED (
    SELECT
      "s3"."t1_type_code" AS "k0",
      "s3"."t1_val" AS "v0",
      "s3"."t2_type_code" AS "k1",
      "s3"."t2_val" AS "v1"
    FROM
      "fact_member_2" AS "s3"
  )
SELECT
  1
FROM
  "input4" AS "r5"
WHERE
  "r5"."k0" = 18
  AND "r5"."v0" = ?1
  AND (
    EXISTS (
      SELECT
        1
      FROM
        "fact_team_grant_0_2" AS "s6"
      WHERE
        "s6"."t1_type_code" = "r5"."k1"
        AND "s6"."t1_val" = "r5"."v1"
        AND "s6"."t2_type_code" = 16
        AND "s6"."t2_val" = ?2
        AND NOT (
          EXISTS (
            SELECT
              1
            FROM
              "input2" AS "r7"
            WHERE
              "r7"."k0" = "r5"."k1"
              AND "r7"."v0" = "r5"."v1"
              AND "r7"."k1" = 16
              AND "r7"."v1" = ?2
          )
        )
    )
    OR EXISTS (
      SELECT
        1
      FROM
        "fact_team_grant_1_2" AS "s9"
      WHERE
        "s9"."t1_type_code" = "r5"."k1"
        AND "s9"."t1_val" = "r5"."v1"
        AND "s9"."t2_type_code" = 16
        AND "s9"."t2_val" = ?2
        AND NOT (
          EXISTS (
            SELECT
              1
            FROM
              "input2" AS "r10"
            WHERE
              "r10"."k0" = "r5"."k1"
              AND "r10"."v0" = "r5"."v1"
              AND "r10"."k1" = 16
              AND "r10"."v1" = ?2
          )
        )
    )
    OR EXISTS (
      SELECT
        1
      FROM
        "fact_team_grant_2_2" AS "s12"
      WHERE
        "s12"."t1_type_code" = "r5"."k1"
        AND "s12"."t1_val" = "r5"."v1"
        AND "s12"."t2_type_code" = 16
        AND "s12"."t2_val" = ?2
        AND NOT (
          EXISTS (
            SELECT
              1
            FROM
              "input2" AS "r13"
            WHERE
              "r13"."k0" = "r5"."k1"
              AND "r13"."v0" = "r5"."v1"
              AND "r13"."k1" = 16
              AND "r13"."v1" = ?2
          )
        )
    )
    OR EXISTS (
      SELECT
        1
      FROM
        "fact_team_grant_3_2" AS "s15"
      WHERE
        "s15"."t1_type_code" = "r5"."k1"
        AND "s15"."t1_val" = "r5"."v1"
        AND "s15"."t2_type_code" = 16
        AND "s15"."t2_val" = ?2
        AND NOT (
          EXISTS (
            SELECT
              1
            FROM
              "input2" AS "r16"
            WHERE
              "r16"."k0" = "r5"."k1"
              AND "r16"."v0" = "r5"."v1"
              AND "r16"."k1" = 16
              AND "r16"."v1" = ?2
          )
        )
    )
    OR EXISTS (
      SELECT
        1
      FROM
        "fact_team_grant_4_2" AS "s18"
      WHERE
        "s18"."t1_type_code" = "r5"."k1"
        AND "s18"."t1_val" = "r5"."v1"
        AND "s18"."t2_type_code" = 16
        AND "s18"."t2_val" = ?2
        AND NOT (
          EXISTS (
            SELECT
              1
            FROM
              "input2" AS "r19"
            WHERE
              "r19"."k0" = "r5"."k1"
              AND "r19"."v0" = "r5"."v1"
              AND "r19"."k1" = 16
              AND "r19"."v1" = ?2
          )
        )
    )
    OR EXISTS (
      SELECT
        1
      FROM
        "fact_team_grant_5_2" AS "s21"
      WHERE
        "s21"."t1_type_code" = "r5"."k1"
        AND "s21"."t1_val" = "r5"."v1"
        AND "s21"."t2_type_code" = 16
        AND "s21"."t2_val" = ?2
        AND NOT (
          EXISTS (
            SELECT
              1
            FROM
              "input2" AS "r22"
            WHERE
              "r22"."k0" = "r5"."k1"
              AND "r22"."v0" = "r5"."v1"
              AND "r22"."k1" = 16
              AND "r22"."v1" = ?2
          )
        )
    )
    OR EXISTS (
      SELECT
        1
      FROM
        "fact_team_grant_6_2" AS "s24"
      WHERE
        "s24"."t1_type_code" = "r5"."k1"
        AND "s24"."t1_val" = "r5"."v1"
        AND "s24"."t2_type_code" = 16
        AND "s24"."t2_val" = ?2
        AND NOT (
          EXISTS (
            SELECT
              1
            FROM
              "input2" AS "r25"
            WHERE
              "r25"."k0" = "r5"."k1"
              AND "r25"."v0" = "r5"."v1"
              AND "r25"."k1" = 16
              AND "r25"."v1" = ?2
          )
        )
    )
    OR EXISTS (
      SELECT
        1
      FROM
        "fact_team_grant_7_2" AS "s27"
      WHERE
        "s27"."t1_type_code" = "r5"."k1"
        AND "s27"."t1_val" = "r5"."v1"
        AND "s27"."t2_type_code" = 16
        AND "s27"."t2_val" = ?2
        AND NOT (
          EXISTS (
            SELECT
              1
            FROM
              "input2" AS "r28"
            WHERE
              "r28"."k0" = "r5"."k1"
              AND "r28"."v0" = "r5"."v1"
              AND "r28"."k1" = 16
              AND "r28"."v1" = ?2
          )
        )
    )
  )
  AND ?2 IS NOT NULL
-- Parameters: ["alice","guide"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Document"},"encodedComponent":"val"}]
