WITH RECURSIVE
  pg_def_3 AS (
    SELECT
      p4.t0_tag AS t0_tag,
      p4.t0_value AS t0_value,
      p4.t1_tag AS t1_tag,
      p4.t1_value AS t1_value,
      p4.t2_tag AS t2_tag,
      p4.t2_value AS t2_value
    FROM
      (
        SELECT DISTINCT
          'identity:Secret'::text AS t0_tag,
          s."id"::text COLLATE "C" AS t0_value,
          'identity:Environment'::text AS t1_tag,
          s."env_id"::text COLLATE "C" AS t1_value,
          'boolean'::text AS t2_tag,
          s."archived" AS t2_value
        FROM
          "public"."secrets" AS s
        WHERE
          s."id" IS NOT NULL
          AND s."env_id" IS NOT NULL
          AND s."archived" IS NOT NULL
      ) AS p4
    WHERE
      p4.t2_tag = 'boolean'::text
      AND p4.t2_value = false::boolean
  ),
  pg_def_1 AS (
    SELECT
      fused_2.t0_tag AS t0_tag,
      fused_2.t0_value AS t0_value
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
          pg_def_3 AS d
      ) AS fused_2
    WHERE
      fused_2.t2_tag = 'boolean'::text
      AND fused_2.t2_value = false::boolean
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
