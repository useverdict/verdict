SELECT
  EXISTS (
    SELECT
      fused_0.t0_tag AS t0_tag,
      fused_0.t0_value AS t0_value,
      fused_0.t1_tag AS t1_tag,
      fused_0.t1_value AS t1_value
    FROM
      (
        SELECT
          p1.t0_tag AS t0_tag,
          p1.t0_value AS t0_value,
          p1.t1_tag AS t1_tag,
          p1.t1_value AS t1_value
        FROM
          (
            SELECT
              p2.t0_tag AS t0_tag,
              p2.t0_value AS t0_value,
              p2.t1_tag AS t1_tag,
              p2.t1_value AS t1_value
            FROM
              (
                SELECT
                  p3.t0_tag AS t0_tag,
                  p3.t0_value AS t0_value,
                  p3.t1_tag AS t1_tag,
                  p3.t1_value AS t1_value
                FROM
                  (
                    SELECT
                      fused_4.t3_tag AS t0_tag,
                      fused_4.t3_value AS t0_value,
                      fused_4.t5_tag AS t1_tag,
                      fused_4.t5_value AS t1_value
                    FROM
                      (
                        SELECT
                          p5.t0_tag AS t0_tag,
                          p5.t0_value AS t0_value,
                          p5.t1_tag AS t1_tag,
                          p5.t1_value AS t1_value,
                          p5.t2_tag AS t2_tag,
                          p5.t2_value AS t2_value,
                          p5.t3_tag AS t3_tag,
                          p5.t3_value AS t3_value,
                          p5.t4_tag AS t4_tag,
                          p5.t4_value AS t4_value,
                          p6.t0_tag AS t5_tag,
                          p6.t0_value AS t5_value,
                          p6.t1_tag AS t6_tag,
                          p6.t1_value AS t6_value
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
                              fused_7.t2_tag AS t4_tag,
                              fused_7.t2_value AS t4_value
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
                                  ) AS p8
                                WHERE
                                  p8.t0_tag = 'identity:User'::text
                                  AND p8.t0_value = $1::text
                              ) AS fused_7
                            WHERE
                              fused_7.t1_tag = 'string'::text
                              AND fused_7.t1_value IN ('admin'::text, 'editor'::text)
                          ) AS p5
                          CROSS JOIN LATERAL (
                            SELECT
                              p9.t0_tag AS t0_tag,
                              p9.t0_value AS t0_value,
                              p9.t1_tag AS t1_tag,
                              p9.t1_value AS t1_value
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
                              ) AS p9
                            WHERE
                              p9.t0_tag = 'identity:Document'::text
                              AND p9.t0_value = $2::text
                          ) AS p6
                      ) AS fused_4
                    WHERE
                      fused_4.t4_tag = fused_4.t6_tag
                      AND fused_4.t4_value = fused_4.t6_value
                      AND fused_4.t3_tag = 'identity:User'
                      AND fused_4.t5_tag = 'identity:Document'
                  ) AS p3
              ) AS p2
            WHERE
              p2.t0_tag = 'identity:User'::text
              AND p2.t0_value = $1::text
          ) AS p1
        WHERE
          p1.t1_tag = 'identity:Document'::text
          AND p1.t1_value = $2::text
      ) AS fused_0
    WHERE
      fused_0.t0_tag = 'identity:User'::text
      AND fused_0.t0_value = $1::text
      AND fused_0.t1_tag = 'identity:Document'::text
      AND fused_0.t1_value = $2::text
  ) AS result
-- Parameters: ["alice","first"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"}]
