EXISTS (
  SELECT
    1
  FROM
    LATERAL (
      SELECT
        "d"."document_id" AS "value"
    ) AS "verdict_outer_column"
    CROSS JOIN LATERAL (
      SELECT
        p0.t0_tag AS t0_tag,
        p0.t0_value AS t0_value,
        p0.t1_tag AS t1_tag,
        p0.t1_value AS t1_value,
        p0.t2_tag AS t2_tag,
        p0.t2_value AS t2_value
      FROM
        (
          SELECT
            p1.t0_tag AS t0_tag,
            p1.t0_value AS t0_value,
            p1.t1_tag AS t1_tag,
            p1.t1_value AS t1_value,
            p1.t2_tag AS t2_tag,
            p1.t2_value AS t2_value
          FROM
            (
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
                                p6.t0_tag AS t0_tag,
                                p6.t0_value AS t0_value,
                                p6.t1_tag AS t1_tag,
                                p6.t1_value AS t1_value,
                                p6.t2_tag AS t2_tag,
                                p6.t2_value AS t2_value
                              FROM
                                (
                                  SELECT
                                    p7.t2_tag AS t0_tag,
                                    p7.t2_value AS t0_value,
                                    'string'::text AS t1_tag,
                                    'edit'::text COLLATE "C" AS t1_value,
                                    p7.t3_tag AS t2_tag,
                                    p7.t3_value AS t2_value
                                  FROM
                                    (
                                      SELECT
                                        p8.t0_tag AS t0_tag,
                                        p8.t0_value AS t0_value,
                                        p8.t1_tag AS t1_tag,
                                        p8.t1_value AS t1_value,
                                        p8.t2_tag AS t2_tag,
                                        p8.t2_value AS t2_value,
                                        p8.t1_tag AS t3_tag,
                                        p8.t1_value AS t3_value
                                      FROM
                                        (
                                          SELECT
                                            p9.t0_tag AS t0_tag,
                                            p9.t0_value AS t0_value,
                                            p9.t1_tag AS t1_tag,
                                            p9.t1_value AS t1_value,
                                            p9.t0_tag AS t2_tag,
                                            p9.t0_value AS t2_value
                                          FROM
                                            (
                                              SELECT
                                                p10.t0_tag AS t0_tag,
                                                p10.t0_value AS t0_value,
                                                p10.t1_tag AS t1_tag,
                                                p10.t1_value AS t1_value
                                              FROM
                                                (
                                                  SELECT
                                                    p11.t0_tag AS t0_tag,
                                                    p11.t0_value AS t0_value,
                                                    p11.t1_tag AS t1_tag,
                                                    p11.t1_value AS t1_value
                                                  FROM
                                                    (
                                                      SELECT
                                                        p12.t0_tag AS t0_tag,
                                                        p12.t0_value AS t0_value,
                                                        p12.t1_tag AS t1_tag,
                                                        p12.t1_value AS t1_value
                                                      FROM
                                                        (
                                                          SELECT
                                                            p13.t0_tag AS t0_tag,
                                                            p13.t0_value AS t0_value,
                                                            p13.t1_tag AS t1_tag,
                                                            p13.t1_value AS t1_value
                                                          FROM
                                                            (
                                                              SELECT
                                                                p14.t3_tag AS t0_tag,
                                                                p14.t3_value AS t0_value,
                                                                p14.t7_tag AS t1_tag,
                                                                p14.t7_value AS t1_value
                                                              FROM
                                                                (
                                                                  SELECT
                                                                    p15.t0_tag AS t0_tag,
                                                                    p15.t0_value AS t0_value,
                                                                    p15.t1_tag AS t1_tag,
                                                                    p15.t1_value AS t1_value,
                                                                    p15.t2_tag AS t2_tag,
                                                                    p15.t2_value AS t2_value,
                                                                    p15.t3_tag AS t3_tag,
                                                                    p15.t3_value AS t3_value,
                                                                    p15.t4_tag AS t4_tag,
                                                                    p15.t4_value AS t4_value,
                                                                    p15.t5_tag AS t5_tag,
                                                                    p15.t5_value AS t5_value,
                                                                    p15.t6_tag AS t6_tag,
                                                                    p15.t6_value AS t6_value,
                                                                    p15.t7_tag AS t7_tag,
                                                                    p15.t7_value AS t7_value
                                                                  FROM
                                                                    (
                                                                      SELECT
                                                                        p16.t0_tag AS t0_tag,
                                                                        p16.t0_value AS t0_value,
                                                                        p16.t1_tag AS t1_tag,
                                                                        p16.t1_value AS t1_value,
                                                                        p16.t2_tag AS t2_tag,
                                                                        p16.t2_value AS t2_value,
                                                                        p16.t3_tag AS t3_tag,
                                                                        p16.t3_value AS t3_value,
                                                                        p16.t4_tag AS t4_tag,
                                                                        p16.t4_value AS t4_value,
                                                                        p16.t5_tag AS t5_tag,
                                                                        p16.t5_value AS t5_value,
                                                                        p16.t6_tag AS t6_tag,
                                                                        p16.t6_value AS t6_value,
                                                                        p16.t7_tag AS t7_tag,
                                                                        p16.t7_value AS t7_value
                                                                      FROM
                                                                        (
                                                                          SELECT
                                                                            p17.t0_tag AS t0_tag,
                                                                            p17.t0_value AS t0_value,
                                                                            p17.t1_tag AS t1_tag,
                                                                            p17.t1_value AS t1_value,
                                                                            p17.t2_tag AS t2_tag,
                                                                            p17.t2_value AS t2_value,
                                                                            p17.t3_tag AS t3_tag,
                                                                            p17.t3_value AS t3_value,
                                                                            p17.t4_tag AS t4_tag,
                                                                            p17.t4_value AS t4_value,
                                                                            p17.t5_tag AS t5_tag,
                                                                            p17.t5_value AS t5_value,
                                                                            p17.t6_tag AS t6_tag,
                                                                            p17.t6_value AS t6_value,
                                                                            p17.t7_tag AS t7_tag,
                                                                            p17.t7_value AS t7_value
                                                                          FROM
                                                                            (
                                                                              SELECT
                                                                                p18.t0_tag AS t0_tag,
                                                                                p18.t0_value AS t0_value,
                                                                                p18.t1_tag AS t1_tag,
                                                                                p18.t1_value AS t1_value,
                                                                                p18.t2_tag AS t2_tag,
                                                                                p18.t2_value AS t2_value,
                                                                                p18.t3_tag AS t3_tag,
                                                                                p18.t3_value AS t3_value,
                                                                                p18.t4_tag AS t4_tag,
                                                                                p18.t4_value AS t4_value,
                                                                                p18.t5_tag AS t5_tag,
                                                                                p18.t5_value AS t5_value,
                                                                                p18.t6_tag AS t6_tag,
                                                                                p18.t6_value AS t6_value,
                                                                                p18.t5_tag AS t7_tag,
                                                                                p18.t5_value AS t7_value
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
                                                                                    p20.t0_tag AS t5_tag,
                                                                                    p20.t0_value AS t5_value,
                                                                                    p20.t1_tag AS t6_tag,
                                                                                    p20.t1_value AS t6_value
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
                                                                                        p21.t2_tag AS t4_tag,
                                                                                        p21.t2_value AS t4_value
                                                                                      FROM
                                                                                        (
                                                                                          SELECT
                                                                                            p22.t0_tag AS t0_tag,
                                                                                            p22.t0_value AS t0_value,
                                                                                            p22.t1_tag AS t1_tag,
                                                                                            p22.t1_value AS t1_value,
                                                                                            p22.t2_tag AS t2_tag,
                                                                                            p22.t2_value AS t2_value,
                                                                                            p22.t3_tag AS t3_tag,
                                                                                            p22.t3_value AS t3_value
                                                                                          FROM
                                                                                            (
                                                                                              SELECT
                                                                                                p23.t0_tag AS t0_tag,
                                                                                                p23.t0_value AS t0_value,
                                                                                                p23.t1_tag AS t1_tag,
                                                                                                p23.t1_value AS t1_value,
                                                                                                p23.t2_tag AS t2_tag,
                                                                                                p23.t2_value AS t2_value,
                                                                                                p23.t0_tag AS t3_tag,
                                                                                                p23.t0_value AS t3_value
                                                                                              FROM
                                                                                                (
                                                                                                  SELECT
                                                                                                    p24.t0_tag AS t0_tag,
                                                                                                    p24.t0_value AS t0_value,
                                                                                                    p24.t1_tag AS t1_tag,
                                                                                                    p24.t1_value AS t1_value,
                                                                                                    p24.t2_tag AS t2_tag,
                                                                                                    p24.t2_value AS t2_value
                                                                                                  FROM
                                                                                                    (
                                                                                                      SELECT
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
                                                                                                    ) AS p24
                                                                                                  WHERE
                                                                                                    p24.t0_tag = 'identity:User'::text
                                                                                                    AND p24.t0_value COLLATE "C" = $1::text
                                                                                                ) AS p23
                                                                                            ) AS p22
                                                                                          WHERE
                                                                                            p22.t1_tag = 'string'::text
                                                                                            AND p22.t1_value COLLATE "C" IN ('admin'::text, 'editor'::text)
                                                                                        ) AS p21
                                                                                    ) AS p19
                                                                                    CROSS JOIN LATERAL (
                                                                                      SELECT
                                                                                        'identity:Document'::text AS t0_tag,
                                                                                        s."document_id"::text COLLATE "C" AS t0_value,
                                                                                        'identity:Project'::text AS t1_tag,
                                                                                        s."project_id"::text COLLATE "C" AS t1_value
                                                                                      FROM
                                                                                        "public"."project_documents" AS s
                                                                                      WHERE
                                                                                        s."document_id" IS NOT NULL
                                                                                        AND s."project_id" IS NOT NULL
                                                                                        AND 'identity:Document'::text = 'identity:Document'
                                                                                        AND s."document_id"::text COLLATE "C" = "verdict_outer_column"."value"::text
                                                                                    ) AS p20
                                                                                ) AS p18
                                                                            ) AS p17
                                                                          WHERE
                                                                            p17.t4_tag = p17.t6_tag
                                                                            AND p17.t4_value = p17.t6_value
                                                                        ) AS p16
                                                                      WHERE
                                                                        p16.t3_tag = 'identity:User'
                                                                    ) AS p15
                                                                  WHERE
                                                                    p15.t7_tag = 'identity:Document'
                                                                ) AS p14
                                                            ) AS p13
                                                        ) AS p12
                                                      WHERE
                                                        p12.t0_tag = 'identity:User'::text
                                                        AND p12.t0_value COLLATE "C" = $1::text
                                                    ) AS p11
                                                  WHERE
                                                    p11.t1_tag = 'identity:Document'
                                                    AND p11.t1_value COLLATE "C" = "verdict_outer_column"."value"::text
                                                ) AS p10
                                            ) AS p9
                                        ) AS p8
                                    ) AS p7
                                ) AS p6
                            ) AS p5
                          WHERE
                            p5.t0_tag = 'identity:User'::text
                            AND p5.t0_value COLLATE "C" = $1::text
                        ) AS p4
                      WHERE
                        p4.t1_tag = 'string'::text
                        AND p4.t1_value COLLATE "C" = $2::text
                    ) AS p3
                  WHERE
                    p3.t2_tag = 'identity:Document'
                    AND p3.t2_value COLLATE "C" = "verdict_outer_column"."value"::text
                ) AS p2
            ) AS p1
          WHERE
            p1.t0_tag = 'identity:User'::text
            AND p1.t0_value COLLATE "C" = $1::text
        ) AS p0
      WHERE
        p0.t1_tag = 'string'::text
        AND p0.t1_value COLLATE "C" = $2::text
    ) AS verdict_probe
  WHERE
    "verdict_outer_column"."value" IS NOT NULL
)
-- Parameters: ["alice","edit"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"}]
