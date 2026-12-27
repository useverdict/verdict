SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY
-- Parameters: []

SAVEPOINT verdict_filter_chunk
-- Parameters: []

WITH RECURSIVE
  pg_def_5 AS (
    SELECT DISTINCT
      'identity:Document'::text AS t0_tag,
      incoming.v0 COLLATE "C" AS t0_value
    FROM
      unnest($1::text::text[]) AS incoming (v0)
  )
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
          fused_1.t2_tag AS t0_tag,
          fused_1.t2_value AS t0_value,
          fused_1.t3_tag AS t1_tag,
          fused_1.t3_value AS t1_value,
          fused_1.t1_tag AS t2_tag,
          fused_1.t1_value AS t2_value
        FROM
          (
            SELECT
              p2.t0_tag AS t0_tag,
              p2.t0_value AS t0_value,
              p2.t1_tag AS t1_tag,
              p2.t1_value AS t1_value,
              p3.t0_tag AS t2_tag,
              p3.t0_value AS t2_value,
              p3.t1_tag AS t3_tag,
              p3.t1_value AS t3_value,
              p3.t2_tag AS t4_tag,
              p3.t2_value AS t4_value
            FROM
              (
                SELECT
                  p4.t0_tag AS t0_tag,
                  p4.t0_value AS t0_value,
                  p4.t0_tag AS t1_tag,
                  p4.t0_value AS t1_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_5 AS d
                  ) AS p4
              ) AS p2
              CROSS JOIN LATERAL (
                SELECT
                  fused_6.t2_tag AS t0_tag,
                  fused_6.t2_value AS t0_value,
                  fused_6.t3_tag AS t1_tag,
                  fused_6.t3_value AS t1_value,
                  fused_6.t1_tag AS t2_tag,
                  fused_6.t1_value AS t2_value
                FROM
                  (
                    SELECT
                      p7.t0_tag AS t0_tag,
                      p7.t0_value AS t0_value,
                      p7.t1_tag AS t1_tag,
                      p7.t1_value AS t1_value,
                      p8.t0_tag AS t2_tag,
                      p8.t0_value AS t2_value,
                      p8.t1_tag AS t3_tag,
                      p8.t1_value AS t3_value,
                      p8.t2_tag AS t4_tag,
                      p8.t2_value AS t4_value
                    FROM
                      (
                        SELECT
                          p9.t0_tag AS t0_tag,
                          p9.t0_value AS t0_value,
                          p9.t0_tag AS t1_tag,
                          p9.t0_value AS t1_value
                        FROM
                          (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value
                            FROM
                              pg_def_5 AS d
                          ) AS p9
                      ) AS p7
                      CROSS JOIN LATERAL (
                        SELECT
                          fused_10.t2_tag AS t0_tag,
                          fused_10.t2_value AS t0_value,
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
                              p11.t1_value AS t1_value,
                              p12.t0_tag AS t2_tag,
                              p12.t0_value AS t2_value,
                              p12.t1_tag AS t3_tag,
                              p12.t1_value AS t3_value
                            FROM
                              (
                                SELECT
                                  p13.t0_tag AS t0_tag,
                                  p13.t0_value AS t0_value,
                                  p13.t0_tag AS t1_tag,
                                  p13.t0_value AS t1_value
                                FROM
                                  (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value
                                    FROM
                                      pg_def_5 AS d
                                  ) AS p13
                              ) AS p11
                              CROSS JOIN LATERAL (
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
                                              ) AS p18
                                            WHERE
                                              p18.t0_tag = 'identity:User'::text
                                              AND p18.t0_value COLLATE "C" = $2::text
                                          ) AS fused_17
                                        WHERE
                                          fused_17.t1_tag = 'string'::text
                                          AND fused_17.t1_value COLLATE "C" IN ('admin'::text, 'editor'::text)
                                      ) AS p15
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
                                      ) AS p16
                                  ) AS fused_14
                                WHERE
                                  fused_14.t4_tag = fused_14.t6_tag
                                  AND fused_14.t4_value = fused_14.t6_value
                                  AND fused_14.t3_tag = 'identity:User'
                                  AND fused_14.t5_tag = 'identity:Document'
                                  AND fused_14.t3_tag = 'identity:User'::text
                                  AND fused_14.t3_value COLLATE "C" = $2::text
                              ) AS p12
                          ) AS fused_10
                        WHERE
                          fused_10.t1_tag = fused_10.t3_tag
                          AND fused_10.t1_value = fused_10.t3_value
                          AND fused_10.t2_tag = 'identity:User'::text
                          AND fused_10.t2_value COLLATE "C" = $2::text
                          AND 'string'::text = 'string'::text
                          AND 'edit'::text COLLATE "C" = $3::text
                      ) AS p8
                  ) AS fused_6
                WHERE
                  fused_6.t1_tag = fused_6.t4_tag
                  AND fused_6.t1_value = fused_6.t4_value
                  AND fused_6.t2_tag = 'identity:User'::text
                  AND fused_6.t2_value COLLATE "C" = $2::text
                  AND fused_6.t3_tag = 'string'::text
                  AND fused_6.t3_value COLLATE "C" = $3::text
              ) AS p3
          ) AS fused_1
        WHERE
          fused_1.t1_tag = fused_1.t4_tag
          AND fused_1.t1_value = fused_1.t4_value
          AND fused_1.t2_tag = 'identity:User'::text
          AND fused_1.t2_value COLLATE "C" = $2::text
          AND fused_1.t3_tag = 'string'::text
          AND fused_1.t3_value COLLATE "C" = $3::text
      ) AS fused_0
    WHERE
      fused_0.t0_tag = 'identity:User'::text
      AND fused_0.t0_value COLLATE "C" = $2::text
      AND fused_0.t1_tag = 'string'::text
      AND fused_0.t1_value COLLATE "C" = $3::text
      AND fused_0.t2_tag = 'identity:Document'
  ) AS result
-- Parameters: ["{\"first\",\"second\",\"third\"}","alice","edit"]

RELEASE SAVEPOINT verdict_filter_chunk
-- Parameters: []
