WITH RECURSIVE
  pg_def_7 AS (
    SELECT DISTINCT
      'identity:Document'::text AS t0_tag,
      s."document_id"::text COLLATE "C" AS t0_value,
      'identity:Project'::text AS t1_tag,
      s."project_id"::text COLLATE "C" AS t1_value
    FROM
      "public"."project_documents" AS s
    WHERE
      s."document_id" IS NOT NULL
      AND s."project_id" IS NOT NULL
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
        SELECT DISTINCT
          'identity:User'::text AS t0_tag,
          s."actor_id"::text COLLATE "C" AS t0_value,
          'string'::text AS t1_tag,
          s."role"::text COLLATE "C" AS t1_value,
          'identity:Project'::text AS t2_tag,
          s."project_id"::text COLLATE "C" AS t2_value
        FROM
          "public"."project_roles" AS s
        WHERE
          s."actor_id" IS NOT NULL
          AND s."role" IS NOT NULL
          AND s."project_id" IS NOT NULL
      ) AS p9
    WHERE
      p9.t0_tag = 'identity:User'::text
      AND p9.t0_value = $1::text
  ),
  pg_def_20 AS (
    SELECT
      'identity:Document'::text AS t0_tag,
      s."document_id"::text COLLATE "C" AS t0_value
    FROM
      "public"."document_blocks" AS s
    WHERE
      s."document_id" IS NOT NULL
  ),
  pg_def_1 AS (
    SELECT
      fused_2.t4_tag AS t0_tag,
      fused_2.t4_value AS t0_value,
      fused_2.t2_tag AS t1_tag,
      fused_2.t2_value AS t1_value
    FROM
      (
        (
          SELECT
            fused_3.t0_tag AS t0_tag,
            fused_3.t0_value AS t0_value,
            fused_3.t1_tag AS t1_tag,
            fused_3.t1_value AS t1_value,
            fused_3.t2_tag AS t2_tag,
            fused_3.t2_value AS t2_value,
            fused_3.t3_tag AS t3_tag,
            fused_3.t3_value AS t3_value,
            fused_3.t4_tag AS t4_tag,
            fused_3.t4_value AS t4_value
          FROM
            (
              SELECT
                p4.t0_tag AS t0_tag,
                p4.t0_value AS t0_value,
                p4.t1_tag AS t1_tag,
                p4.t1_value AS t1_value,
                p4.t2_tag AS t2_tag,
                p4.t2_value AS t2_value,
                p4.t3_tag AS t3_tag,
                p4.t3_value AS t3_value,
                p5.t0_tag AS t4_tag,
                p5.t0_value AS t4_value,
                p5.t1_tag AS t5_tag,
                p5.t1_value AS t5_value,
                p5.t2_tag AS t6_tag,
                p5.t2_value AS t6_value
              FROM
                (
                  SELECT
                    fused_6.t0_tag AS t0_tag,
                    fused_6.t0_value AS t0_value,
                    fused_6.t1_tag AS t1_tag,
                    fused_6.t1_value AS t1_value,
                    fused_6.t0_tag AS t2_tag,
                    fused_6.t0_value AS t2_value,
                    fused_6.t1_tag AS t3_tag,
                    fused_6.t1_value AS t3_value
                  FROM
                    (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_7 AS d
                    ) AS fused_6
                ) AS p4
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value,
                    d.t2_tag AS t2_tag,
                    d.t2_value AS t2_value
                  FROM
                    pg_def_8 AS d
                ) AS p5
            ) AS fused_3
          WHERE
            fused_3.t5_tag = 'string'::text
            AND fused_3.t5_value = 'admin'::text
            AND fused_3.t3_tag = fused_3.t6_tag
            AND fused_3.t3_value = fused_3.t6_value
            AND fused_3.t4_tag = fused_3.t4_tag
            AND fused_3.t4_value = fused_3.t4_value
            AND fused_3.t3_tag = fused_3.t3_tag
            AND fused_3.t3_value = fused_3.t3_value
        )
        UNION ALL
        (
          SELECT
            fused_10.t0_tag AS t0_tag,
            fused_10.t0_value AS t0_value,
            fused_10.t1_tag AS t1_tag,
            fused_10.t1_value AS t1_value,
            fused_10.t2_tag AS t2_tag,
            fused_10.t2_value AS t2_value,
            fused_10.t3_tag AS t3_tag,
            fused_10.t3_value AS t3_value,
            fused_10.t7_tag AS t4_tag,
            fused_10.t7_value AS t4_value
          FROM
            (
              SELECT
                p11.t0_tag AS t0_tag,
                p11.t0_value AS t0_value,
                p11.t1_tag AS t1_tag,
                p11.t1_value AS t1_value,
                p11.t2_tag AS t2_tag,
                p11.t2_value AS t2_value,
                p11.t3_tag AS t3_tag,
                p11.t3_value AS t3_value,
                p11.t4_tag AS t4_tag,
                p11.t4_value AS t4_value,
                p11.t5_tag AS t5_tag,
                p11.t5_value AS t5_value,
                p11.t6_tag AS t6_tag,
                p11.t6_value AS t6_value,
                p11.t7_tag AS t7_tag,
                p11.t7_value AS t7_value
              FROM
                (
                  SELECT
                    fused_12.t0_tag AS t0_tag,
                    fused_12.t0_value AS t0_value,
                    fused_12.t1_tag AS t1_tag,
                    fused_12.t1_value AS t1_value,
                    fused_12.t2_tag AS t2_tag,
                    fused_12.t2_value AS t2_value,
                    fused_12.t3_tag AS t3_tag,
                    fused_12.t3_value AS t3_value,
                    fused_12.t4_tag AS t4_tag,
                    fused_12.t4_value AS t4_value,
                    fused_12.t5_tag AS t5_tag,
                    fused_12.t5_value AS t5_value,
                    fused_12.t6_tag AS t6_tag,
                    fused_12.t6_value AS t6_value,
                    fused_12.t4_tag AS t7_tag,
                    fused_12.t4_value AS t7_value
                  FROM
                    (
                      SELECT
                        p13.t0_tag AS t0_tag,
                        p13.t0_value AS t0_value,
                        p13.t1_tag AS t1_tag,
                        p13.t1_value AS t1_value,
                        p13.t2_tag AS t2_tag,
                        p13.t2_value AS t2_value,
                        p13.t3_tag AS t3_tag,
                        p13.t3_value AS t3_value,
                        p14.t0_tag AS t4_tag,
                        p14.t0_value AS t4_value,
                        p14.t1_tag AS t5_tag,
                        p14.t1_value AS t5_value,
                        p14.t2_tag AS t6_tag,
                        p14.t2_value AS t6_value
                      FROM
                        (
                          SELECT
                            fused_15.t0_tag AS t0_tag,
                            fused_15.t0_value AS t0_value,
                            fused_15.t1_tag AS t1_tag,
                            fused_15.t1_value AS t1_value,
                            fused_15.t0_tag AS t2_tag,
                            fused_15.t0_value AS t2_value,
                            fused_15.t1_tag AS t3_tag,
                            fused_15.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_7 AS d
                            ) AS fused_15
                        ) AS p13
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_8 AS d
                        ) AS p14
                    ) AS fused_12
                  WHERE
                    fused_12.t5_tag = 'string'::text
                    AND fused_12.t5_value = 'editor'::text
                    AND fused_12.t3_tag = fused_12.t6_tag
                    AND fused_12.t3_value = fused_12.t6_value
                ) AS p11
              WHERE
                NOT EXISTS (
                  SELECT
                    p16.t0_tag AS t0_tag,
                    p16.t0_value AS t0_value,
                    p16.t1_tag AS t1_tag,
                    p16.t1_value AS t1_value
                  FROM
                    (
                      SELECT
                        p17.t0_tag AS t0_tag,
                        p17.t0_value AS t0_value,
                        p18.t0_tag AS t1_tag,
                        p18.t0_value AS t1_value
                      FROM
                        (
                          SELECT
                            p11.t2_tag AS t0_tag,
                            p11.t2_value AS t0_value
                          FROM
                            (
                              SELECT
                                1 AS unit
                            ) AS p19
                        ) AS p17
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value
                          FROM
                            pg_def_20 AS d
                        ) AS p18
                    ) AS p16
                  WHERE
                    p16.t0_tag = p16.t1_tag
                    AND p16.t0_value = p16.t1_value
                )
            ) AS fused_10
          WHERE
            fused_10.t7_tag = fused_10.t7_tag
            AND fused_10.t7_value = fused_10.t7_value
            AND fused_10.t3_tag = fused_10.t3_tag
            AND fused_10.t3_value = fused_10.t3_value
        )
      ) AS fused_2
    WHERE
      fused_2.t4_tag = 'identity:User'::text
      AND fused_2.t4_value = $1::text
  )
SELECT
  result.t0_tag AS t0_tag,
  result.t0_value AS t0_value
FROM
  (
    SELECT
      fused_0.t1_tag AS t0_tag,
      fused_0.t1_value AS t0_value
    FROM
      (
        SELECT
          d.t0_tag AS t0_tag,
          d.t0_value AS t0_value,
          d.t1_tag AS t1_tag,
          d.t1_value AS t1_value
        FROM
          pg_def_1 AS d
      ) AS fused_0
    WHERE
      fused_0.t0_tag = 'identity:User'::text
      AND fused_0.t0_value = $1::text
  ) AS result
-- Parameters: ["alice"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"}]
