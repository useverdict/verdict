SELECT DISTINCT
  *
FROM
  (
    SELECT
      result.t0_tag AS t0_tag,
      result.t0_value AS t0_value
    FROM
      (
        SELECT
          fused_0.t2_tag AS t0_tag,
          fused_0.t2_value AS t0_value
        FROM
          (
            SELECT
              fused_1.t0_tag AS t0_tag,
              fused_1.t0_value AS t0_value,
              fused_1.t1_tag AS t1_tag,
              fused_1.t1_value AS t1_value,
              fused_1.t2_tag AS t2_tag,
              fused_1.t2_value AS t2_value
            FROM
              (
                SELECT
                  fused_2.t0_tag AS t0_tag,
                  fused_2.t0_value AS t0_value,
                  'string'::text AS t1_tag,
                  'edit'::text COLLATE "C" AS t1_value,
                  fused_2.t1_tag AS t2_tag,
                  fused_2.t1_value AS t2_value
                FROM
                  (
                    SELECT
                      fused_3.t3_tag AS t0_tag,
                      fused_3.t3_value AS t0_value,
                      fused_3.t5_tag AS t1_tag,
                      fused_3.t5_value AS t1_value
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
                          p4.t4_tag AS t4_tag,
                          p4.t4_value AS t4_value,
                          p5.t0_tag AS t5_tag,
                          p5.t0_value AS t5_value,
                          p5.t1_tag AS t6_tag,
                          p5.t1_value AS t6_value
                        FROM
                          (
                            SELECT
                              fused_6.t0_tag AS t0_tag,
                              fused_6.t0_value AS t0_value,
                              fused_6.t1_tag AS t1_tag,
                              fused_6.t1_value AS t1_value,
                              fused_6.t2_tag AS t2_tag,
                              fused_6.t2_value AS t2_value,
                              fused_6.t0_tag AS t3_tag,
                              fused_6.t0_value AS t3_value,
                              fused_6.t2_tag AS t4_tag,
                              fused_6.t2_value AS t4_value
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
                                  ) AS p7
                                WHERE
                                  p7.t0_tag = 'identity:User'::text
                                  AND p7.t0_value COLLATE "C" = $1::text
                              ) AS fused_6
                            WHERE
                              fused_6.t1_tag = 'string'::text
                              AND fused_6.t1_value COLLATE "C" IN ('admin'::text, 'editor'::text)
                          ) AS p4
                          CROSS JOIN LATERAL (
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
                          ) AS p5
                      ) AS fused_3
                    WHERE
                      fused_3.t4_tag = fused_3.t6_tag
                      AND fused_3.t4_value = fused_3.t6_value
                      AND fused_3.t3_tag = 'identity:User'
                      AND fused_3.t5_tag = 'identity:Document'
                      AND fused_3.t3_tag = 'identity:User'::text
                      AND fused_3.t3_value COLLATE "C" = $1::text
                  ) AS fused_2
                WHERE
                  fused_2.t0_tag = 'identity:User'::text
                  AND fused_2.t0_value COLLATE "C" = $1::text
                  AND 'string'::text = 'string'::text
                  AND 'edit'::text COLLATE "C" = $2::text
              ) AS fused_1
            WHERE
              fused_1.t0_tag = 'identity:User'::text
              AND fused_1.t0_value COLLATE "C" = $1::text
              AND fused_1.t1_tag = 'string'::text
              AND fused_1.t1_value COLLATE "C" = $2::text
          ) AS fused_0
        WHERE
          fused_0.t0_tag = 'identity:User'::text
          AND fused_0.t0_value COLLATE "C" = $1::text
          AND fused_0.t1_tag = 'string'::text
          AND fused_0.t1_value COLLATE "C" = $2::text
          AND fused_0.t2_tag = 'identity:Document'
      ) AS result
  ) AS "verdict_distinct_bindings"
-- Parameters: ["alice","edit"]
