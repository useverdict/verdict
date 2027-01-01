WITH RECURSIVE
  "input2" ("k0", "v0", "k1", "v1") AS NOT MATERIALIZED (
    SELECT
      "s1"."t1_type_code" AS "k0",
      "s1"."t1_val" AS "v0",
      "s1"."t2_type_code" AS "k1",
      "s1"."t2_val" AS "v1"
    FROM
      "fact_parent_2" AS "s1"
  ),
  -- Recursive predicate: permission/3
  "verdict_walk_1" ("branch", "k0", "v0", "k1", "v1", "k2", "v2") AS (
    SELECT
      0 AS "branch",
      "s3"."t1_type_code" AS "k0",
      "s3"."t1_val" AS "v0",
      "s3"."t2_type_code" AS "k1",
      "s3"."t2_val" AS "v1",
      "s3"."t3_type_code" AS "k2",
      "s3"."t3_val" AS "v2"
    FROM
      "fact_permission_3" AS "s3"
    UNION
    SELECT
      0 AS "branch",
      "s4"."t1_type_code" AS "k0",
      "s4"."t1_val" AS "v0",
      1 AS "k1",
      'read' AS "v1",
      "s4"."t3_type_code" AS "k2",
      "s4"."t3_val" AS "v2"
    FROM
      "fact_role_3" AS "s4"
    WHERE
      "s4"."t2_type_code" = 1
      AND "s4"."t2_val" = 'member'
      AND "s4"."t1_type_code" = 17
      AND "s4"."t3_type_code" = 16
    UNION
    SELECT
      1 AS "branch",
      "s9"."t1_type_code" AS "k0",
      "s9"."t1_val" AS "v0",
      "s9"."t2_type_code" AS "k1",
      "s9"."t2_val" AS "v1",
      "s9"."t3_type_code" AS "k2",
      "s9"."t3_val" AS "v2"
    FROM
      "fact_permission_3" AS "s9"
    UNION
    SELECT
      1 AS "branch",
      "s10"."t1_type_code" AS "k0",
      "s10"."t1_val" AS "v0",
      1 AS "k1",
      'write' AS "v1",
      "s10"."t3_type_code" AS "k2",
      "s10"."t3_val" AS "v2"
    FROM
      "fact_role_3" AS "s10"
    WHERE
      "s10"."t2_type_code" = 1
      AND "s10"."t2_val" = 'member'
      AND "s10"."t1_type_code" = 17
      AND "s10"."t3_type_code" = 16
    UNION
    SELECT
      0 AS "branch",
      "r5"."k0" AS "k0",
      "r5"."v0" AS "v0",
      1 AS "k1",
      'read' AS "v1",
      "r6"."k0" AS "k2",
      "r6"."v0" AS "v2"
    FROM
      "verdict_walk_1" AS "r5"
      JOIN "input2" AS "r6" ON "r6"."k1" = "r5"."k2"
      AND "r6"."v1" = "r5"."v2"
    WHERE
      "r5"."branch" = 1
      AND "r5"."k1" = 1
      AND "r5"."v1" = 'write'
      AND "r6"."k1" = 16
      AND "r5"."k0" = 17
      AND "r6"."k0" = 16
    UNION
    SELECT
      0 AS "branch",
      "r7"."k0" AS "k0",
      "r7"."v0" AS "v0",
      1 AS "k1",
      'read' AS "v1",
      "r8"."k0" AS "k2",
      "r8"."v0" AS "v2"
    FROM
      "verdict_walk_1" AS "r7"
      JOIN "input2" AS "r8" ON "r8"."k1" = "r7"."k2"
      AND "r8"."v1" = "r7"."v2"
    WHERE
      "r7"."branch" = 1
      AND "r7"."k1" = 1
      AND "r7"."v1" = 'write'
      AND "r8"."k1" = 16
      AND "r7"."k0" = 17
      AND "r8"."k0" = 16
    UNION
    SELECT
      1 AS "branch",
      "r11"."k0" AS "k0",
      "r11"."v0" AS "v0",
      1 AS "k1",
      'write' AS "v1",
      "r12"."k0" AS "k2",
      "r12"."v0" AS "v2"
    FROM
      "verdict_walk_1" AS "r11"
      JOIN "input2" AS "r12" ON "r12"."k1" = "r11"."k2"
      AND "r12"."v1" = "r11"."v2"
    WHERE
      "r11"."branch" = 0
      AND "r11"."k1" = 1
      AND "r11"."v1" = 'read'
      AND "r12"."k1" = 16
      AND "r11"."k0" = 17
      AND "r12"."k0" = 16
  )
SELECT
  1
WHERE
  (
    EXISTS (
      SELECT
        1
      FROM
        "fact_permission_3" AS "s13"
      WHERE
        "s13"."t1_type_code" = 17
        AND "s13"."t1_val" = ?1
        AND "s13"."t2_type_code" = 1
        AND "s13"."t2_val" = 'read'
        AND "s13"."t3_type_code" = 16
        AND "s13"."t3_val" = ?2
    )
    OR EXISTS (
      SELECT
        1
      FROM
        "fact_role_3" AS "s14"
      WHERE
        "s14"."t1_type_code" = 17
        AND "s14"."t1_val" = ?1
        AND "s14"."t2_type_code" = 1
        AND "s14"."t2_val" = 'member'
        AND "s14"."t3_type_code" = 16
        AND "s14"."t3_val" = ?2
    )
    OR EXISTS (
      SELECT
        1
      FROM
        "verdict_walk_1" AS "r15"
        CROSS JOIN "input2" AS "r16"
      WHERE
        "r15"."branch" = 1
        AND "r15"."k0" = 17
        AND "r15"."v0" = ?1
        AND "r15"."k1" = 1
        AND "r15"."v1" = 'write'
        AND "r16"."k0" = 16
        AND "r16"."v0" = ?2
        AND "r16"."k1" = "r15"."k2"
        AND "r16"."v1" = "r15"."v2"
        AND "r16"."k1" = 16
    )
  )
  AND ?1 IS NOT NULL
  AND ?2 IS NOT NULL
-- Parameters: ["u","start"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Document"},"encodedComponent":"val"}]
