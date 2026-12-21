SELECT
  "value" AS "document_id"
FROM
  (
    WITH RECURSIVE
      pg_def_15 AS (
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
      ),
      pg_def_16 AS (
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
      ),
      pg_fix_13 AS (
        (
          (
            SELECT
              '["readable",2]'::text AS member,
              r.t0_tag AS t0_tag,
              NULL::text COLLATE "C" AS t0_value,
              r.t1_tag AS t1_tag,
              NULL::text COLLATE "C" AS t1_value
            FROM
              (
                SELECT
                  NULL::text AS t0_tag,
                  NULL::jsonb AS t0_value,
                  NULL::text AS t1_tag,
                  NULL::jsonb AS t1_value
                WHERE
                  FALSE
              ) AS r
          )
          UNION
          (
            SELECT
              '["readable",2]'::text AS member,
              r.t0_tag AS t0_tag,
              r.t0_value AS t0_value,
              r.t1_tag AS t1_tag,
              r.t1_value AS t1_value
            FROM
              (
                SELECT
                  fused_17.t0_tag AS t0_tag,
                  fused_17.t0_value AS t0_value,
                  fused_17.t1_tag AS t1_tag,
                  fused_17.t1_value AS t1_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_15 AS d
                  ) AS fused_17
              ) AS r
          )
        )
        UNION
        SELECT
          next.*
        FROM
          pg_fix_13 AS w
          CROSS JOIN LATERAL (
            (
              SELECT
                '["readable",2]'::text AS member,
                r.t0_tag AS t0_tag,
                r.t0_value AS t0_value,
                r.t1_tag AS t1_tag,
                r.t1_value AS t1_value
              FROM
                (
                  SELECT
                    p18.t6_tag AS t0_tag,
                    p18.t6_value AS t0_value,
                    p18.t2_tag AS t1_tag,
                    p18.t2_value AS t1_value
                  FROM
                    (
                      SELECT
                        p19.t0_tag AS t0_tag,
                        p19.t0_value AS t0_value,
                        p19.t1_tag AS t1_tag,
                        p19.t1_value AS t1_value,
                        p19.t2_tag AS t2_tag,
                        p19.t2_value AS t2_value,
                        p19.t3_tag AS t3_tag,
                        p19.t3_value AS t3_value,
                        p19.t4_tag AS t4_tag,
                        p19.t4_value AS t4_value,
                        p19.t5_tag AS t5_tag,
                        p19.t5_value AS t5_value,
                        p19.t6_tag AS t6_tag,
                        p19.t6_value AS t6_value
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
                                p22.t0_tag AS t4_tag,
                                p22.t0_value AS t4_value,
                                p22.t1_tag AS t5_tag,
                                p22.t1_value AS t5_value
                              FROM
                                (
                                  SELECT
                                    p23.t0_tag AS t0_tag,
                                    p23.t0_value AS t0_value,
                                    p23.t1_tag AS t1_tag,
                                    p23.t1_value AS t1_value,
                                    p23.t2_tag AS t2_tag,
                                    p23.t2_value AS t2_value,
                                    p23.t1_tag AS t3_tag,
                                    p23.t1_value AS t3_value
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
                                            d.t0_tag AS t0_tag,
                                            d.t0_value AS t0_value,
                                            d.t1_tag AS t1_tag,
                                            d.t1_value AS t1_value
                                          FROM
                                            pg_def_16 AS d
                                        ) AS p24
                                    ) AS p23
                                ) AS p21
                                CROSS JOIN LATERAL (
                                  SELECT
                                    w.t0_tag AS t0_tag,
                                    w.t0_value AS t0_value,
                                    w.t1_tag AS t1_tag,
                                    w.t1_value AS t1_value
                                  WHERE
                                    w.member = '["readable",2]'
                                ) AS p22
                            ) AS p20
                        ) AS p19
                      WHERE
                        p19.t3_tag = p19.t5_tag
                        AND p19.t3_value = p19.t5_value
                    ) AS p18
                ) AS r
            )
          ) AS next
      ),
      pg_member_14 AS (
        SELECT
          f.t0_tag AS t0_tag,
          f.t0_value AS t0_value,
          f.t1_tag AS t1_tag,
          f.t1_value AS t1_value
        FROM
          pg_fix_13 AS f
        WHERE
          f.member = '["readable",2]'
      ),
      pg_def_8 AS (
        SELECT
          p9.t0_tag AS t0_tag,
          p9.t0_value AS t0_value,
          p9.t1_tag AS t1_tag,
          p9.t1_value AS t1_value,
          p9.t2_tag AS t2_tag,
          p9.t2_value AS t2_value
        FROM
          (
            SELECT
              p10.t0_tag AS t0_tag,
              p10.t0_value AS t0_value,
              p10.t1_tag AS t1_tag,
              p10.t1_value AS t1_value,
              p10.t2_tag AS t2_tag,
              p10.t2_value AS t2_value
            FROM
              (
                SELECT
                  p11.t0_tag AS t0_tag,
                  p11.t0_value AS t0_value,
                  p11.t1_tag AS t1_tag,
                  p11.t1_value AS t1_value,
                  p11.t2_tag AS t2_tag,
                  p11.t2_value AS t2_value
                FROM
                  (
                    SELECT
                      fused_12.t0_tag AS t0_tag,
                      fused_12.t0_value AS t0_value,
                      'string'::text AS t1_tag,
                      'read'::text COLLATE "C" AS t1_value,
                      fused_12.t1_tag AS t2_tag,
                      fused_12.t1_value AS t2_value
                    FROM
                      (
                        SELECT
                          d.t0_tag AS t0_tag,
                          d.t0_value AS t0_value,
                          d.t1_tag AS t1_tag,
                          d.t1_value AS t1_value
                        FROM
                          pg_member_14 AS d
                      ) AS fused_12
                  ) AS p11
              ) AS p10
            WHERE
              p10.t0_tag = 'identity:User'::text
              AND p10.t0_value = $2::text
          ) AS p9
        WHERE
          p9.t1_tag = 'string'::text
          AND p9.t1_value = $3::text
      ),
      pg_def_31 AS (
        SELECT
          p32.t0_tag AS t0_tag,
          p32.t0_value AS t0_value,
          p32.t1_tag AS t1_tag,
          p32.t1_value AS t1_value,
          p32.t2_tag AS t2_tag,
          p32.t2_value AS t2_value
        FROM
          (
            SELECT
              p33.t0_tag AS t0_tag,
              p33.t0_value AS t0_value,
              p33.t1_tag AS t1_tag,
              p33.t1_value AS t1_value,
              p33.t2_tag AS t2_tag,
              p33.t2_value AS t2_value
            FROM
              (
                SELECT
                  p34.t0_tag AS t0_tag,
                  p34.t0_value AS t0_value,
                  p34.t1_tag AS t1_tag,
                  p34.t1_value AS t1_value,
                  p34.t2_tag AS t2_tag,
                  p34.t2_value AS t2_value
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
                      ) AS p35
                  ) AS p34
              ) AS p33
            WHERE
              p33.t0_tag = 'identity:User'::text
              AND p33.t0_value = $2::text
          ) AS p32
        WHERE
          p32.t1_tag = 'string'::text
          AND p32.t1_value = $3::text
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
                      p5.t3_tag AS t0_tag,
                      p5.t3_value AS t0_value,
                      p5.t4_tag AS t1_tag,
                      p5.t4_value AS t1_value,
                      p5.t5_tag AS t2_tag,
                      p5.t5_value AS t2_value
                    FROM
                      (
                        SELECT
                          p6.t0_tag AS t0_tag,
                          p6.t0_value AS t0_value,
                          p6.t1_tag AS t1_tag,
                          p6.t1_value AS t1_value,
                          p6.t2_tag AS t2_tag,
                          p6.t2_value AS t2_value,
                          p6.t3_tag AS t3_tag,
                          p6.t3_value AS t3_value,
                          p6.t4_tag AS t4_tag,
                          p6.t4_value AS t4_value,
                          p6.t5_tag AS t5_tag,
                          p6.t5_value AS t5_value
                        FROM
                          (
                            SELECT
                              fused_7.t0_tag AS t0_tag,
                              fused_7.t0_value AS t0_value,
                              fused_7.t1_tag AS t1_tag,
                              fused_7.t1_value AS t1_value,
                              fused_7.t2_tag AS t2_tag,
                              fused_7.t2_value AS t2_value,
                              fused_7.t0_tag AS t3_tag,
                              fused_7.t0_value AS t3_value,
                              fused_7.t1_tag AS t4_tag,
                              fused_7.t1_value AS t4_value,
                              fused_7.t2_tag AS t5_tag,
                              fused_7.t2_value AS t5_value
                            FROM
                              (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value,
                                  d.t1_tag AS t1_tag,
                                  d.t1_value AS t1_value,
                                  d.t2_tag AS t2_tag,
                                  d.t2_value AS t2_value
                                FROM
                                  pg_def_8 AS d
                              ) AS fused_7
                          ) AS p6
                        WHERE
                          NOT EXISTS (
                            SELECT
                              p25.t0_tag AS t0_tag,
                              p25.t0_value AS t0_value,
                              p25.t1_tag AS t1_tag,
                              p25.t1_value AS t1_value,
                              p25.t2_tag AS t2_tag,
                              p25.t2_value AS t2_value,
                              p25.t3_tag AS t3_tag,
                              p25.t3_value AS t3_value,
                              p25.t4_tag AS t4_tag,
                              p25.t4_value AS t4_value,
                              p25.t5_tag AS t5_tag,
                              p25.t5_value AS t5_value
                            FROM
                              (
                                SELECT
                                  p26.t0_tag AS t0_tag,
                                  p26.t0_value AS t0_value,
                                  p26.t1_tag AS t1_tag,
                                  p26.t1_value AS t1_value,
                                  p26.t2_tag AS t2_tag,
                                  p26.t2_value AS t2_value,
                                  p26.t3_tag AS t3_tag,
                                  p26.t3_value AS t3_value,
                                  p26.t4_tag AS t4_tag,
                                  p26.t4_value AS t4_value,
                                  p26.t5_tag AS t5_tag,
                                  p26.t5_value AS t5_value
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
                                      p27.t5_tag AS t5_tag,
                                      p27.t5_value AS t5_value
                                    FROM
                                      (
                                        SELECT
                                          p28.t0_tag AS t0_tag,
                                          p28.t0_value AS t0_value,
                                          p28.t1_tag AS t1_tag,
                                          p28.t1_value AS t1_value,
                                          p28.t2_tag AS t2_tag,
                                          p28.t2_value AS t2_value,
                                          p29.t0_tag AS t3_tag,
                                          p29.t0_value AS t3_value,
                                          p29.t1_tag AS t4_tag,
                                          p29.t1_value AS t4_value,
                                          p29.t2_tag AS t5_tag,
                                          p29.t2_value AS t5_value
                                        FROM
                                          (
                                            SELECT
                                              p6.t3_tag AS t0_tag,
                                              p6.t3_value AS t0_value,
                                              p6.t4_tag AS t1_tag,
                                              p6.t4_value AS t1_value,
                                              p6.t5_tag AS t2_tag,
                                              p6.t5_value AS t2_value
                                            FROM
                                              (
                                                SELECT
                                                  1 AS unit
                                              ) AS p30
                                          ) AS p28
                                          CROSS JOIN LATERAL (
                                            SELECT
                                              d.t0_tag AS t0_tag,
                                              d.t0_value AS t0_value,
                                              d.t1_tag AS t1_tag,
                                              d.t1_value AS t1_value,
                                              d.t2_tag AS t2_tag,
                                              d.t2_value AS t2_value
                                            FROM
                                              pg_def_31 AS d
                                          ) AS p29
                                      ) AS p27
                                    WHERE
                                      p27.t0_tag = p27.t3_tag
                                      AND p27.t0_value = p27.t3_value
                                  ) AS p26
                                WHERE
                                  p26.t1_tag = p26.t4_tag
                                  AND p26.t1_value = p26.t4_value
                              ) AS p25
                            WHERE
                              p25.t2_tag = p25.t5_tag
                              AND p25.t2_value = p25.t5_value
                          )
                      ) AS p5
                  ) AS p4
              ) AS p3
            WHERE
              p3.t0_tag = 'identity:User'::text
              AND p3.t0_value = $2::text
          ) AS p2
        WHERE
          p2.t1_tag = 'string'::text
          AND p2.t1_value = $3::text
      )
    SELECT DISTINCT
      result.t0_value AS "value"
    FROM
      (
        SELECT
          fused_0.t2_tag AS t0_tag,
          fused_0.t2_value AS t0_value
        FROM
          (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value,
              d.t1_tag AS t1_tag,
              d.t1_value AS t1_value,
              d.t2_tag AS t2_tag,
              d.t2_value AS t2_value
            FROM
              pg_def_1 AS d
          ) AS fused_0
        WHERE
          fused_0.t0_tag = 'identity:User'::text
          AND fused_0.t0_value = $2::text
          AND fused_0.t1_tag = 'string'::text
          AND fused_0.t1_value = $3::text
          AND fused_0.t2_tag = 'identity:Document'
      ) AS result
  ) AS verdict_values
-- Parameters: ["alice","read"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"}]
