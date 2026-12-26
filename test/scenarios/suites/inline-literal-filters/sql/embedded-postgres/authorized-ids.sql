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
                      fused_4.t0_tag AS t0_tag,
                      fused_4.t0_value AS t0_value,
                      fused_4.t1_tag AS t1_tag,
                      fused_4.t1_value AS t1_value,
                      fused_4.t2_tag AS t2_tag,
                      fused_4.t2_value AS t2_value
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
                                  p7.t0_tag AS t0_tag,
                                  p7.t0_value AS t0_value,
                                  p7.t1_tag AS t1_tag,
                                  p7.t1_value AS t1_value,
                                  p7.t2_tag AS t2_tag,
                                  p7.t2_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      fused_8.t0_tag AS t0_tag,
                                      fused_8.t0_value AS t0_value,
                                      'string'::text AS t1_tag,
                                      'edit'::text COLLATE "C" AS t1_value,
                                      fused_8.t1_tag AS t2_tag,
                                      fused_8.t1_value AS t2_value
                                    FROM
                                      (
                                        SELECT
                                          p9.t0_tag AS t0_tag,
                                          p9.t0_value AS t0_value,
                                          p9.t1_tag AS t1_tag,
                                          p9.t1_value AS t1_value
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
                                                  fused_11.t3_tag AS t0_tag,
                                                  fused_11.t3_value AS t0_value,
                                                  fused_11.t5_tag AS t1_tag,
                                                  fused_11.t5_value AS t1_value
                                                FROM
                                                  (
                                                    SELECT
                                                      p12.t0_tag AS t0_tag,
                                                      p12.t0_value AS t0_value,
                                                      p12.t1_tag AS t1_tag,
                                                      p12.t1_value AS t1_value,
                                                      p12.t2_tag AS t2_tag,
                                                      p12.t2_value AS t2_value,
                                                      p12.t3_tag AS t3_tag,
                                                      p12.t3_value AS t3_value,
                                                      p12.t4_tag AS t4_tag,
                                                      p12.t4_value AS t4_value,
                                                      p13.t0_tag AS t5_tag,
                                                      p13.t0_value AS t5_value,
                                                      p13.t1_tag AS t6_tag,
                                                      p13.t1_value AS t6_value
                                                    FROM
                                                      (
                                                        SELECT
                                                          fused_14.t0_tag AS t0_tag,
                                                          fused_14.t0_value AS t0_value,
                                                          fused_14.t1_tag AS t1_tag,
                                                          fused_14.t1_value AS t1_value,
                                                          fused_14.t2_tag AS t2_tag,
                                                          fused_14.t2_value AS t2_value,
                                                          fused_14.t0_tag AS t3_tag,
                                                          fused_14.t0_value AS t3_value,
                                                          fused_14.t2_tag AS t4_tag,
                                                          fused_14.t2_value AS t4_value
                                                        FROM
                                                          (
                                                            SELECT
                                                              p15.t0_tag AS t0_tag,
                                                              p15.t0_value AS t0_value,
                                                              p15.t1_tag AS t1_tag,
                                                              p15.t1_value AS t1_value,
                                                              p15.t2_tag AS t2_tag,
                                                              p15.t2_value AS t2_value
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
                                                              ) AS p15
                                                            WHERE
                                                              p15.t0_tag = 'identity:User'::text
                                                              AND p15.t0_value COLLATE "C" = $1::text
                                                          ) AS fused_14
                                                        WHERE
                                                          fused_14.t1_tag = 'string'::text
                                                          AND fused_14.t1_value COLLATE "C" IN ('admin'::text, 'editor'::text)
                                                      ) AS p12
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
                                                      ) AS p13
                                                  ) AS fused_11
                                                WHERE
                                                  fused_11.t4_tag = fused_11.t6_tag
                                                  AND fused_11.t4_value = fused_11.t6_value
                                                  AND fused_11.t3_tag = 'identity:User'
                                                  AND fused_11.t5_tag = 'identity:Document'
                                              ) AS p10
                                          ) AS p9
                                        WHERE
                                          p9.t0_tag = 'identity:User'::text
                                          AND p9.t0_value COLLATE "C" = $1::text
                                      ) AS fused_8
                                  ) AS p7
                              ) AS p6
                            WHERE
                              p6.t0_tag = 'identity:User'::text
                              AND p6.t0_value COLLATE "C" = $1::text
                          ) AS p5
                        WHERE
                          p5.t1_tag = 'string'::text
                          AND p5.t1_value COLLATE "C" = $2::text
                      ) AS fused_4
                  ) AS p3
              ) AS p2
            WHERE
              p2.t0_tag = 'identity:User'::text
              AND p2.t0_value COLLATE "C" = $1::text
          ) AS p1
        WHERE
          p1.t1_tag = 'string'::text
          AND p1.t1_value COLLATE "C" = $2::text
      ) AS fused_0
    WHERE
      fused_0.t0_tag = 'identity:User'::text
      AND fused_0.t0_value COLLATE "C" = $1::text
      AND fused_0.t1_tag = 'string'::text
      AND fused_0.t1_value COLLATE "C" = $2::text
      AND fused_0.t2_tag = 'identity:Document'
  ) AS result
-- Parameters: ["alice","edit"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"}]
