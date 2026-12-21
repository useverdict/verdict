EXISTS (
  WITH RECURSIVE
    "verdict_outer_column" AS (
      SELECT
        "d"."id" AS "value"
    ),
    "relation_0" AS (
      SELECT
        "r0"."t0_typeCode" AS "t0_typeCode",
        "r0"."t0_val" AS "t0_val",
        "r0"."t1_typeCode" AS "t1_typeCode",
        "r0"."t1_val" AS "t1_val",
        "r0"."t2_typeCode" AS "t2_typeCode",
        "r0"."t2_val" AS "t2_val"
      FROM
        (
          SELECT
            "r1"."t3_typeCode" AS "t0_typeCode",
            "r1"."t3_val" AS "t0_val",
            "r1"."t4_typeCode" AS "t1_typeCode",
            "r1"."t4_val" AS "t1_val",
            "r1"."t5_typeCode" AS "t2_typeCode",
            "r1"."t5_val" AS "t2_val"
          FROM
            (
              SELECT
                "r2"."t0_typeCode" AS "t0_typeCode",
                "r2"."t0_val" AS "t0_val",
                "r2"."t1_typeCode" AS "t1_typeCode",
                "r2"."t1_val" AS "t1_val",
                "r2"."t2_typeCode" AS "t2_typeCode",
                "r2"."t2_val" AS "t2_val",
                "r2"."t0_typeCode" AS "t3_typeCode",
                "r2"."t0_val" AS "t3_val",
                "r2"."t1_typeCode" AS "t4_typeCode",
                "r2"."t1_val" AS "t4_val",
                "r2"."t2_typeCode" AS "t5_typeCode",
                "r2"."t2_val" AS "t5_val"
              FROM
                "relation_1" AS "r2"
              WHERE
                NOT EXISTS (
                  SELECT
                    1 AS "unit"
                  WHERE
                    "r2"."t0_typeCode" IS 17
                    AND "r2"."t0_val" IS ?2
                    AND "r2"."t1_typeCode" IS 1
                    AND "r2"."t1_val" IS ?3
                    AND "r2"."t2_typeCode" IS 16
                    AND "r2"."t2_val" IS ?4
                )
            ) AS "r1"
        ) AS "r0"
      WHERE
        "r0"."t0_typeCode" IS 17
        AND "r0"."t0_val" IS ?5
        AND "r0"."t2_typeCode" IS 16
        AND "r0"."t2_val" IS (
          SELECT
            "value"
          FROM
            "verdict_outer_column"
        ) COLLATE BINARY
    ),
    "reachability_0_invocation" AS (
      SELECT
        17 AS "t0_typeCode",
        ?5 AS "t0_val",
        16 AS "t1_typeCode",
        (
          SELECT
            "value"
          FROM
            "verdict_outer_column"
        ) COLLATE BINARY AS "t1_val"
    ),
    "reachability_0_edge_0" AS (
      SELECT
        17 AS "t0_typeCode",
        ?5 AS "t0_val",
        16 AS "t1_typeCode",
        (
          SELECT
            "value"
          FROM
            "verdict_outer_column"
        ) COLLATE BINARY AS "t1_val",
        "r5"."t0_typeCode" AS "t2_typeCode",
        "r5"."t0_val" AS "t2_val",
        "r5"."t1_typeCode" AS "t3_typeCode",
        "r5"."t1_val" AS "t3_val"
      FROM
        "relation_2" AS "r5"
    ),
    "reachability_0_terminal_0" AS (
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
    "reachability_0_terminal_1" AS (
      SELECT
        17 AS "t0_typeCode",
        ?5 AS "t0_val",
        16 AS "t1_typeCode",
        (
          SELECT
            "value"
          FROM
            "verdict_outer_column"
        ) COLLATE BINARY AS "t1_val",
        "r6"."t1_typeCode" AS "t2_typeCode",
        "r6"."t1_val" AS "t2_val"
      FROM
        "relation_3" AS "r6"
      WHERE
        17 IS "r6"."t0_typeCode"
        AND ?5 IS "r6"."t0_val"
    ),
    "reachability_0_walk" AS (
      SELECT
        "invocation"."t1_typeCode" AS "t0_typeCode",
        "invocation"."t1_val" AS "t0_val"
      FROM
        "reachability_0_invocation" AS "invocation"
      UNION
      SELECT
        "edge"."t3_typeCode" AS "t0_typeCode",
        "edge"."t3_val" AS "t0_val"
      FROM
        "reachability_0_walk" AS "walk"
        CROSS JOIN "reachability_0_edge_0" AS "edge" ON (
          "walk"."t0_typeCode" IS "edge"."t2_typeCode"
          AND "walk"."t0_val" IS "edge"."t2_val"
        )
    ),
    "reachability_0" AS (
      SELECT
        "invocation"."t0_typeCode" AS "t0_typeCode",
        "invocation"."t0_val" AS "t0_val",
        "invocation"."t1_typeCode" AS "t1_typeCode",
        "invocation"."t1_val" AS "t1_val"
      FROM
        "reachability_0_invocation" AS "invocation"
      WHERE
        (
          EXISTS (
            SELECT
              1
            FROM
              "reachability_0_walk" AS "walk"
              JOIN "reachability_0_terminal_0" AS "terminal" ON (
                "walk"."t0_typeCode" IS "terminal"."t2_typeCode"
                AND "walk"."t0_val" IS "terminal"."t2_val"
              )
          )
        )
        OR (
          EXISTS (
            SELECT
              1
            FROM
              "reachability_0_walk" AS "walk"
              JOIN "reachability_0_terminal_1" AS "terminal" ON (
                "walk"."t0_typeCode" IS "terminal"."t2_typeCode"
                AND "walk"."t0_val" IS "terminal"."t2_val"
              )
          )
        )
    ),
    "relation_1" AS (
      SELECT
        "r3"."t0_typeCode" AS "t0_typeCode",
        "r3"."t0_val" AS "t0_val",
        "r3"."t1_typeCode" AS "t1_typeCode",
        "r3"."t1_val" AS "t1_val",
        "r3"."t2_typeCode" AS "t2_typeCode",
        "r3"."t2_val" AS "t2_val"
      FROM
        (
          SELECT
            "r4"."t0_typeCode" AS "t0_typeCode",
            "r4"."t0_val" AS "t0_val",
            1 AS "t1_typeCode",
            ?3 AS "t1_val",
            "r4"."t1_typeCode" AS "t2_typeCode",
            "r4"."t1_val" AS "t2_val"
          FROM
            (
              SELECT
                "r7"."t0_typeCode" AS "t0_typeCode",
                "r7"."t0_val" AS "t0_val",
                "r7"."t1_typeCode" AS "t1_typeCode",
                "r7"."t1_val" AS "t1_val"
              FROM
                "reachability_0" AS "r7"
            ) AS "r4"
        ) AS "r3"
      WHERE
        "r3"."t0_typeCode" IS 17
        AND "r3"."t0_val" IS ?5
        AND "r3"."t1_val" IS ?6
        AND "r3"."t2_typeCode" IS 16
        AND "r3"."t2_val" IS (
          SELECT
            "value"
          FROM
            "verdict_outer_column"
        ) COLLATE BINARY
    ),
    "relation_2" AS (
      SELECT
        "r8"."t0" AS "t0_typeCode",
        "r8"."v0" AS "t0_val",
        "r8"."t1" AS "t1_typeCode",
        "r8"."v1" AS "t1_val"
      FROM
        (
          SELECT
            16 AS "t0",
            "application_source"."child" COLLATE BINARY AS "v0",
            16 AS "t1",
            "application_source"."parent" COLLATE BINARY AS "v1"
          FROM
            "main"."parents" AS "application_source"
          WHERE
            "application_source"."child" IS NOT NULL
            AND "application_source"."parent" IS NOT NULL
            AND CASE
              WHEN NOT (
                "application_source"."child" IS NOT NULL
                AND "application_source"."parent" IS NOT NULL
              ) THEN 0
              WHEN typeof("application_source"."child") = 'text'
              AND typeof("application_source"."parent") = 'text' THEN 1
              ELSE json_extract('invalid SQLite source value', '$')
            END
        ) AS "r8"
    ),
    "relation_3" AS (
      SELECT
        "r9"."t0" AS "t0_typeCode",
        "r9"."v0" AS "t0_val",
        "r9"."t1" AS "t1_typeCode",
        "r9"."v1" AS "t1_val"
      FROM
        (
          SELECT
            17 AS "t0",
            "application_source"."actor" COLLATE BINARY AS "v0",
            16 AS "t1",
            "application_source"."resource" COLLATE BINARY AS "v1"
          FROM
            "main"."grants" AS "application_source"
          WHERE
            "application_source"."actor" IS NOT NULL
            AND "application_source"."resource" IS NOT NULL
            AND CASE
              WHEN NOT (
                "application_source"."actor" IS NOT NULL
                AND "application_source"."resource" IS NOT NULL
              ) THEN 0
              WHEN typeof("application_source"."actor") = 'text'
              AND typeof("application_source"."resource") = 'text' THEN 1
              ELSE json_extract('invalid SQLite source value', '$')
            END
        ) AS "r9"
    )
  SELECT
    1
  WHERE
    typeof(
      (
        SELECT
          "value"
        FROM
          "verdict_outer_column"
      )
    ) = 'text'
    AND EXISTS (
      SELECT
        1 AS "unit"
      WHERE
        EXISTS (
          SELECT
            1 AS "unit"
          FROM
            "relation_0" AS "r11"
          WHERE
            "r11"."t0_typeCode" IS 17
            AND "r11"."t0_val" IS ?5
            AND "r11"."t2_typeCode" IS 16
            AND "r11"."t2_val" IS (
              SELECT
                "value"
              FROM
                "verdict_outer_column"
            ) COLLATE BINARY
        )
    )
)
-- Parameters: ["alice","read","blocked","alice","read"]
-- Parameter origins: [{"kind":"policy-literal","policyLiteral":{"id":"literal:1","value":{"kind":"identity","type":"User","id":"alice"}},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:2","value":{"kind":"constant","value":"read"}},"encodedComponent":"val"},{"kind":"policy-literal","policyLiteral":{"id":"literal:3","value":{"kind":"identity","type":"Document","id":"blocked"}},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"val"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"val"}]
