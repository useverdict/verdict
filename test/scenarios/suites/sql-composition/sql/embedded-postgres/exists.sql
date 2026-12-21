EXISTS (
  SELECT
    1
  WHERE
    EXISTS (
      SELECT
        1
      FROM
        LATERAL (
          SELECT
            "d"."id" AS "value"
        ) AS "verdict_outer_column"
      WHERE
        EXISTS (
          WITH RECURSIVE
            pg_reach_7_invocation AS (
              SELECT DISTINCT
                'identity:User'::text AS t0_tag,
                $2::text COLLATE "C" AS t0_value,
                'identity:Document' AS t1_tag,
                "verdict_outer_column"."value"::text COLLATE "C" AS t1_value
              FROM
                (
                  SELECT
                    1 AS unit
                ) AS p8
            ),
            pg_reach_7_walk AS (
              (
                SELECT
                  invocation.t1_tag AS t0_tag,
                  invocation.t1_value AS t0_value
                FROM
                  pg_reach_7_invocation AS invocation
              )
              UNION
              SELECT
                next.*
              FROM
                pg_reach_7_walk AS walk
                CROSS JOIN LATERAL (
                  (
                    SELECT
                      edge.t3_tag AS t0_tag,
                      edge.t3_value AS t0_value
                    FROM
                      LATERAL (
                        SELECT
                          p19.t0_tag AS t0_tag,
                          p19.t0_value AS t0_value,
                          p19.t1_tag AS t1_tag,
                          p19.t1_value AS t1_value,
                          p19.t5_tag AS t2_tag,
                          p19.t5_value AS t2_value,
                          p19.t6_tag AS t3_tag,
                          p19.t6_value AS t3_value
                        FROM
                          (
                            SELECT
                              p20.t0_tag AS t0_tag,
                              p20.t0_value AS t0_value,
                              p20.t1_tag AS t1_tag,
                              p20.t1_value AS t1_value,
                              p20.t2_tag AS t2_tag,
                              p20.t2_value AS t2_value,
                              p20.t3_tag AS t3_tag,
                              p20.t3_value AS t3_value,
                              p20.t4_tag AS t4_tag,
                              p20.t4_value AS t4_value,
                              p20.t5_tag AS t5_tag,
                              p20.t5_value AS t5_value,
                              p20.t4_tag AS t6_tag,
                              p20.t4_value AS t6_value
                            FROM
                              (
                                SELECT
                                  p21.t0_tag AS t0_tag,
                                  p21.t0_value AS t0_value,
                                  p21.t1_tag AS t1_tag,
                                  p21.t1_value AS t1_value,
                                  p21.t2_tag AS t2_tag,
                                  p21.t2_value AS t2_value,
                                  p21.t3_tag AS t3_tag,
                                  p21.t3_value AS t3_value,
                                  p21.t4_tag AS t4_tag,
                                  p21.t4_value AS t4_value,
                                  p21.t3_tag AS t5_tag,
                                  p21.t3_value AS t5_value
                                FROM
                                  (
                                    SELECT
                                      p22.t0_tag AS t0_tag,
                                      p22.t0_value AS t0_value,
                                      p22.t1_tag AS t1_tag,
                                      p22.t1_value AS t1_value,
                                      p22.t2_tag AS t2_tag,
                                      p22.t2_value AS t2_value,
                                      p23.t0_tag AS t3_tag,
                                      p23.t0_value AS t3_value,
                                      p23.t1_tag AS t4_tag,
                                      p23.t1_value AS t4_value
                                    FROM
                                      (
                                        SELECT
                                          p24.t0_tag AS t0_tag,
                                          p24.t0_value AS t0_value,
                                          p24.t1_tag AS t1_tag,
                                          p24.t1_value AS t1_value,
                                          p24.t0_tag AS t2_tag,
                                          p24.t0_value AS t2_value
                                        FROM
                                          (
                                            SELECT
                                              'identity:User'::text AS t0_tag,
                                              $2::text COLLATE "C" AS t0_value,
                                              'identity:Document' AS t1_tag,
                                              "verdict_outer_column"."value"::text COLLATE "C" AS t1_value
                                            FROM
                                              (
                                                SELECT
                                                  1 AS unit
                                              ) AS p25
                                          ) AS p24
                                      ) AS p22
                                      CROSS JOIN LATERAL (
                                        SELECT
                                          'identity:Document'::text AS t0_tag,
                                          s."child"::text COLLATE "C" AS t0_value,
                                          'identity:Document'::text AS t1_tag,
                                          s."parent"::text COLLATE "C" AS t1_value
                                        FROM
                                          "public"."parents" AS s
                                        WHERE
                                          s."child" IS NOT NULL
                                          AND s."parent" IS NOT NULL
                                          AND 'identity:Document'::text = walk.t0_tag
                                          AND s."child"::text = walk.t0_value
                                      ) AS p23
                                  ) AS p21
                              ) AS p20
                          ) AS p19
                      ) AS edge
                    WHERE
                      walk.t0_tag = edge.t2_tag
                      AND walk.t0_value = edge.t2_value
                  )
                ) AS next
            ),
            pg_reach_7 AS (
              SELECT
                invocation.t0_tag AS t0_tag,
                invocation.t0_value AS t0_value,
                invocation.t1_tag AS t1_tag,
                invocation.t1_value AS t1_value
              FROM
                pg_reach_7_invocation AS invocation
              WHERE
                EXISTS (
                  SELECT
                    1
                  FROM
                    pg_reach_7_walk AS walk
                    JOIN LATERAL (
                      SELECT
                        p26.t0_tag AS t0_tag,
                        p26.t0_value AS t0_value,
                        p26.t1_tag AS t1_tag,
                        p26.t1_value AS t1_value,
                        p26.t5_tag AS t2_tag,
                        p26.t5_value AS t2_value
                      FROM
                        (
                          SELECT
                            p27.t0_tag AS t0_tag,
                            p27.t0_value AS t0_value,
                            p27.t1_tag AS t1_tag,
                            p27.t1_value AS t1_value,
                            p27.t2_tag AS t2_tag,
                            p27.t2_value AS t2_value,
                            p27.t3_tag AS t3_tag,
                            p27.t3_value AS t3_value,
                            p27.t4_tag AS t4_tag,
                            p27.t4_value AS t4_value,
                            p27.t4_tag AS t5_tag,
                            p27.t4_value AS t5_value
                          FROM
                            (
                              SELECT
                                p28.t0_tag AS t0_tag,
                                p28.t0_value AS t0_value,
                                p28.t1_tag AS t1_tag,
                                p28.t1_value AS t1_value,
                                p28.t2_tag AS t2_tag,
                                p28.t2_value AS t2_value,
                                p28.t3_tag AS t3_tag,
                                p28.t3_value AS t3_value,
                                p28.t4_tag AS t4_tag,
                                p28.t4_value AS t4_value
                              FROM
                                (
                                  SELECT
                                    p29.t0_tag AS t0_tag,
                                    p29.t0_value AS t0_value,
                                    p29.t1_tag AS t1_tag,
                                    p29.t1_value AS t1_value,
                                    p29.t2_tag AS t2_tag,
                                    p29.t2_value AS t2_value,
                                    p30.t0_tag AS t3_tag,
                                    p30.t0_value AS t3_value,
                                    p30.t1_tag AS t4_tag,
                                    p30.t1_value AS t4_value
                                  FROM
                                    (
                                      SELECT
                                        p31.t0_tag AS t0_tag,
                                        p31.t0_value AS t0_value,
                                        p31.t1_tag AS t1_tag,
                                        p31.t1_value AS t1_value,
                                        p31.t0_tag AS t2_tag,
                                        p31.t0_value AS t2_value
                                      FROM
                                        (
                                          SELECT
                                            'identity:User'::text AS t0_tag,
                                            $2::text COLLATE "C" AS t0_value,
                                            'identity:Document' AS t1_tag,
                                            "verdict_outer_column"."value"::text COLLATE "C" AS t1_value
                                          FROM
                                            (
                                              SELECT
                                                1 AS unit
                                            ) AS p32
                                        ) AS p31
                                    ) AS p29
                                    CROSS JOIN LATERAL (
                                      SELECT
                                        'identity:User'::text AS t0_tag,
                                        s."actor"::text COLLATE "C" AS t0_value,
                                        'identity:Document'::text AS t1_tag,
                                        s."resource"::text COLLATE "C" AS t1_value
                                      FROM
                                        "public"."grants" AS s
                                      WHERE
                                        s."actor" IS NOT NULL
                                        AND s."resource" IS NOT NULL
                                        AND 'identity:Document'::text = walk.t0_tag
                                        AND s."resource"::text = walk.t0_value
                                    ) AS p30
                                ) AS p28
                              WHERE
                                p28.t2_tag = p28.t3_tag
                                AND p28.t2_value = p28.t3_value
                            ) AS p27
                        ) AS p26
                    ) AS terminal ON walk.t0_tag = terminal.t2_tag
                    AND walk.t0_value = terminal.t2_value
                )
            ),
            pg_def_1 AS (
              SELECT
                p2.t0_tag AS t0_tag,
                p2.t0_value AS t0_value,
                p2.t1_tag AS t1_tag,
                p2.t1_value AS t1_value,
                p2.t2_tag AS t2_tag,
                p2.t2_value AS t2_value
              FROM
                (
                  SELECT
                    p3.t0_tag AS t0_tag,
                    p3.t0_value AS t0_value,
                    p3.t1_tag AS t1_tag,
                    p3.t1_value AS t1_value,
                    p3.t2_tag AS t2_tag,
                    p3.t2_value AS t2_value
                  FROM
                    (
                      SELECT
                        p4.t0_tag AS t0_tag,
                        p4.t0_value AS t0_value,
                        p4.t1_tag AS t1_tag,
                        p4.t1_value AS t1_value,
                        p4.t2_tag AS t2_tag,
                        p4.t2_value AS t2_value
                      FROM
                        (
                          SELECT
                            p5.t0_tag AS t0_tag,
                            p5.t0_value AS t0_value,
                            p5.t1_tag AS t1_tag,
                            p5.t1_value AS t1_value,
                            p5.t2_tag AS t2_tag,
                            p5.t2_value AS t2_value
                          FROM
                            (
                              SELECT
                                fused_6.t0_tag AS t0_tag,
                                fused_6.t0_value AS t0_value,
                                'string'::text AS t1_tag,
                                'read'::text COLLATE "C" AS t1_value,
                                fused_6.t1_tag AS t2_tag,
                                fused_6.t1_value AS t2_value
                              FROM
                                (
                                  SELECT
                                    *
                                  FROM
                                    pg_reach_7
                                ) AS fused_6
                            ) AS p5
                        ) AS p4
                      WHERE
                        p4.t0_tag = 'identity:User'::text
                        AND p4.t0_value = $2::text
                    ) AS p3
                  WHERE
                    p3.t1_tag = 'string'::text
                    AND p3.t1_value = $3::text
                ) AS p2
              WHERE
                p2.t2_tag = 'identity:Document'
                AND p2.t2_value = "verdict_outer_column"."value"::text
            )
          SELECT
            1
          WHERE
            "verdict_outer_column"."value" IS NOT NULL
            AND EXISTS (
              SELECT
                fused_0.t0_tag AS t0_tag,
                fused_0.t0_value AS t0_value,
                fused_0.t1_tag AS t1_tag,
                fused_0.t1_value AS t1_value,
                fused_0.t2_tag AS t2_tag,
                fused_0.t2_value AS t2_value
              FROM
                (
                  SELECT
                    verdict_d.t0_tag AS t0_tag,
                    verdict_d.t0_value AS t0_value,
                    verdict_d.t1_tag AS t1_tag,
                    verdict_d.t1_value AS t1_value,
                    verdict_d.t2_tag AS t2_tag,
                    verdict_d.t2_value AS t2_value
                  FROM
                    pg_def_1 AS verdict_d
                ) AS fused_0
              WHERE
                fused_0.t0_tag = 'identity:User'::text
                AND fused_0.t0_value = $2::text
                AND fused_0.t1_tag = 'string'::text
                AND fused_0.t1_value = $3::text
                AND fused_0.t2_tag = 'identity:Document'
                AND fused_0.t2_value = "verdict_outer_column"."value"::text
            )
        )
    )
    AND NOT EXISTS (
      SELECT
        1
      FROM
        LATERAL (
          SELECT
            "d"."id" AS "value"
        ) AS "verdict_outer_column"
      WHERE
        EXISTS (
          WITH RECURSIVE
            pg_def_1 AS (
              SELECT
                p2.t0_tag AS t0_tag,
                p2.t0_value AS t0_value,
                p2.t1_tag AS t1_tag,
                p2.t1_value AS t1_value,
                p2.t2_tag AS t2_tag,
                p2.t2_value AS t2_value
              FROM
                (
                  SELECT
                    p3.t0_tag AS t0_tag,
                    p3.t0_value AS t0_value,
                    p3.t1_tag AS t1_tag,
                    p3.t1_value AS t1_value,
                    p3.t2_tag AS t2_tag,
                    p3.t2_value AS t2_value
                  FROM
                    (
                      SELECT
                        p4.t0_tag AS t0_tag,
                        p4.t0_value AS t0_value,
                        p4.t1_tag AS t1_tag,
                        p4.t1_value AS t1_value,
                        p4.t2_tag AS t2_tag,
                        p4.t2_value AS t2_value
                      FROM
                        (
                          SELECT
                            p5.t0_tag AS t0_tag,
                            p5.t0_value AS t0_value,
                            p5.t1_tag AS t1_tag,
                            p5.t1_value AS t1_value,
                            p5.t2_tag AS t2_tag,
                            p5.t2_value AS t2_value
                          FROM
                            (
                              SELECT
                                'identity:User'::text AS t0_tag,
                                'alice'::text COLLATE "C" AS t0_value,
                                'string'::text AS t1_tag,
                                'read'::text COLLATE "C" AS t1_value,
                                'identity:Document'::text AS t2_tag,
                                'blocked'::text COLLATE "C" AS t2_value
                              FROM
                                (
                                  SELECT
                                    1 AS unit
                                ) AS p6
                            ) AS p5
                        ) AS p4
                      WHERE
                        p4.t0_tag = 'identity:User'::text
                        AND p4.t0_value = $4::text
                    ) AS p3
                  WHERE
                    p3.t1_tag = 'string'::text
                    AND p3.t1_value = $5::text
                ) AS p2
              WHERE
                p2.t2_tag = 'identity:Document'
                AND p2.t2_value = "verdict_outer_column"."value"::text
            )
          SELECT
            1
          WHERE
            "verdict_outer_column"."value" IS NOT NULL
            AND EXISTS (
              SELECT
                fused_0.t0_tag AS t0_tag,
                fused_0.t0_value AS t0_value,
                fused_0.t1_tag AS t1_tag,
                fused_0.t1_value AS t1_value,
                fused_0.t2_tag AS t2_tag,
                fused_0.t2_value AS t2_value
              FROM
                (
                  SELECT
                    verdict_d.t0_tag AS t0_tag,
                    verdict_d.t0_value AS t0_value,
                    verdict_d.t1_tag AS t1_tag,
                    verdict_d.t1_value AS t1_value,
                    verdict_d.t2_tag AS t2_tag,
                    verdict_d.t2_value AS t2_value
                  FROM
                    pg_def_1 AS verdict_d
                ) AS fused_0
              WHERE
                fused_0.t0_tag = 'identity:User'::text
                AND fused_0.t0_value = $4::text
                AND fused_0.t1_tag = 'string'::text
                AND fused_0.t1_value = $5::text
                AND fused_0.t2_tag = 'identity:Document'
                AND fused_0.t2_value = "verdict_outer_column"."value"::text
            )
        )
    )
)
-- Parameters: ["alice","read","alice","read"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"}]
