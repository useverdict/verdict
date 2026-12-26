SELECT
  EXISTS (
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
                          fused_5.t0_tag AS t0_tag,
                          fused_5.t0_value AS t0_value,
                          fused_5.t1_tag AS t1_tag,
                          fused_5.t1_value AS t1_value,
                          fused_5.t2_tag AS t2_tag,
                          fused_5.t2_value AS t2_value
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
                                  p7.t0_tag AS t0_tag,
                                  p7.t0_value AS t0_value,
                                  p7.t1_tag AS t1_tag,
                                  p7.t1_value AS t1_value,
                                  p7.t2_tag AS t2_tag,
                                  p7.t2_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      p8.t0_tag AS t0_tag,
                                      p8.t0_value AS t0_value,
                                      p8.t1_tag AS t1_tag,
                                      p8.t1_value AS t1_value,
                                      p8.t2_tag AS t2_tag,
                                      p8.t2_value AS t2_value
                                    FROM
                                      (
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
                                              fused_10.t0_tag AS t0_tag,
                                              fused_10.t0_value AS t0_value,
                                              'string'::text AS t1_tag,
                                              'edit'::text COLLATE "C" AS t1_value,
                                              fused_10.t1_tag AS t2_tag,
                                              fused_10.t1_value AS t2_value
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
                                                              fused_14.t3_tag AS t0_tag,
                                                              fused_14.t3_value AS t0_value,
                                                              fused_14.t5_tag AS t1_tag,
                                                              fused_14.t5_value AS t1_value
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
                                                                  p16.t0_tag AS t5_tag,
                                                                  p16.t0_value AS t5_value,
                                                                  p16.t1_tag AS t6_tag,
                                                                  p16.t1_value AS t6_value
                                                                FROM
                                                                  (
                                                                    SELECT
                                                                      fused_17.t0_tag AS t0_tag,
                                                                      fused_17.t0_value AS t0_value,
                                                                      fused_17.t1_tag AS t1_tag,
                                                                      fused_17.t1_value AS t1_value,
                                                                      fused_17.t2_tag AS t2_tag,
                                                                      fused_17.t2_value AS t2_value,
                                                                      fused_17.t0_tag AS t3_tag,
                                                                      fused_17.t0_value AS t3_value,
                                                                      fused_17.t2_tag AS t4_tag,
                                                                      fused_17.t2_value AS t4_value
                                                                    FROM
                                                                      (
                                                                        SELECT
                                                                          p18.t0_tag AS t0_tag,
                                                                          p18.t0_value AS t0_value,
                                                                          p18.t1_tag AS t1_tag,
                                                                          p18.t1_value AS t1_value,
                                                                          p18.t2_tag AS t2_tag,
                                                                          p18.t2_value AS t2_value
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
                                                                          ) AS p18
                                                                        WHERE
                                                                          p18.t0_tag = 'identity:User'::text
                                                                          AND p18.t0_value COLLATE "C" = $1::text
                                                                      ) AS fused_17
                                                                    WHERE
                                                                      fused_17.t1_tag = 'string'::text
                                                                      AND fused_17.t1_value COLLATE "C" IN ('admin'::text, 'editor'::text)
                                                                  ) AS p15
                                                                  CROSS JOIN LATERAL (
                                                                    SELECT
                                                                      p19.t0_tag AS t0_tag,
                                                                      p19.t0_value AS t0_value,
                                                                      p19.t1_tag AS t1_tag,
                                                                      p19.t1_value AS t1_value
                                                                    FROM
                                                                      (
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
                                                                      ) AS p19
                                                                    WHERE
                                                                      p19.t0_tag = 'identity:Document'::text
                                                                      AND p19.t0_value COLLATE "C" = $2::text
                                                                  ) AS p16
                                                              ) AS fused_14
                                                            WHERE
                                                              fused_14.t4_tag = fused_14.t6_tag
                                                              AND fused_14.t4_value = fused_14.t6_value
                                                              AND fused_14.t3_tag = 'identity:User'
                                                              AND fused_14.t5_tag = 'identity:Document'
                                                          ) AS p13
                                                      ) AS p12
                                                    WHERE
                                                      p12.t0_tag = 'identity:User'::text
                                                      AND p12.t0_value COLLATE "C" = $1::text
                                                  ) AS p11
                                                WHERE
                                                  p11.t1_tag = 'identity:Document'::text
                                                  AND p11.t1_value COLLATE "C" = $2::text
                                              ) AS fused_10
                                          ) AS p9
                                      ) AS p8
                                    WHERE
                                      p8.t0_tag = 'identity:User'::text
                                      AND p8.t0_value COLLATE "C" = $1::text
                                  ) AS p7
                                WHERE
                                  p7.t1_tag = 'string'::text
                                  AND p7.t1_value COLLATE "C" = $3::text
                              ) AS p6
                            WHERE
                              p6.t2_tag = 'identity:Document'::text
                              AND p6.t2_value COLLATE "C" = $2::text
                          ) AS fused_5
                      ) AS p4
                  ) AS p3
                WHERE
                  p3.t0_tag = 'identity:User'::text
                  AND p3.t0_value COLLATE "C" = $1::text
              ) AS p2
            WHERE
              p2.t1_tag = 'string'::text
              AND p2.t1_value COLLATE "C" = $3::text
          ) AS p1
        WHERE
          p1.t2_tag = 'identity:Document'::text
          AND p1.t2_value COLLATE "C" = $2::text
      ) AS fused_0
    WHERE
      fused_0.t0_tag = 'identity:User'::text
      AND fused_0.t0_value COLLATE "C" = $1::text
      AND fused_0.t1_tag = 'string'::text
      AND fused_0.t1_value COLLATE "C" = $3::text
      AND fused_0.t2_tag = 'identity:Document'::text
      AND fused_0.t2_value COLLATE "C" = $2::text
  ) AS result
-- Parameters: ["alice","first","edit"]
