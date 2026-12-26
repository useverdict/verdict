WITH RECURSIVE
  pg_def_5 AS (
    SELECT DISTINCT
      'identity:Project'::text AS t0_tag,
      s."project_id"::text COLLATE "C" AS t0_value,
      'string'::text AS t1_tag,
      s."role"::text COLLATE "C" AS t1_value,
      'string'::text AS t2_tag,
      s."state"::text COLLATE "C" AS t2_value
    FROM
      "public"."assignments" AS s
    WHERE
      s."project_id" IS NOT NULL
      AND s."role" IS NOT NULL
      AND s."state" IS NOT NULL
  ),
  pg_def_1 AS (
    SELECT
      fused_2.t2_tag AS t0_tag,
      fused_2.t2_value AS t0_value
    FROM
      (
        SELECT
          p3.t0_tag AS t0_tag,
          p3.t0_value AS t0_value,
          p3.t1_tag AS t1_tag,
          p3.t1_value AS t1_value,
          p4.t0_tag AS t2_tag,
          p4.t0_value AS t2_value,
          p4.t1_tag AS t3_tag,
          p4.t1_value AS t3_value,
          p4.t2_tag AS t4_tag,
          p4.t2_value AS t4_value
        FROM
          (
            SELECT
              t0_tag,
              t0_value,
              t1_tag,
              t1_value
            FROM
              (
                VALUES
                  (
                    'string'::text,
                    'admin'::text COLLATE "C",
                    'string'::text,
                    'active'::text COLLATE "C"
                  ),
                  (
                    'string'::text,
                    'editor'::text,
                    'string'::text,
                    'pending'::text
                  )
              ) AS literals (t0_tag, t0_value, t1_tag, t1_value)
          ) AS p3
          CROSS JOIN LATERAL (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value,
              d.t1_tag AS t1_tag,
              d.t1_value AS t1_value,
              d.t2_tag AS t2_tag,
              d.t2_value AS t2_value
            FROM
              pg_def_5 AS d
          ) AS p4
      ) AS fused_2
    WHERE
      fused_2.t0_tag = fused_2.t3_tag
      AND fused_2.t0_value = fused_2.t3_value
      AND fused_2.t1_tag = fused_2.t4_tag
      AND fused_2.t1_value = fused_2.t4_value
      AND fused_2.t2_tag = fused_2.t2_tag
      AND fused_2.t2_value = fused_2.t2_value
  )
SELECT
  result.t0_tag AS t0_tag,
  result.t0_value AS t0_value
FROM
  (
    SELECT
      fused_0.t0_tag AS t0_tag,
      fused_0.t0_value AS t0_value
    FROM
      (
        SELECT
          d.t0_tag AS t0_tag,
          d.t0_value AS t0_value
        FROM
          pg_def_1 AS d
      ) AS fused_0
  ) AS result
-- Parameters: []
