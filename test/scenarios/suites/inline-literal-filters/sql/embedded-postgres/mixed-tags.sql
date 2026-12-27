WITH RECURSIVE
  pg_def_7 AS (
    SELECT
      p8.t0_tag AS t0_tag,
      p8.t0_value AS t0_value,
      p8.t1_tag AS t1_tag,
      p8.t1_value AS t1_value,
      p8.t2_tag AS t2_tag,
      p8.t2_value AS t2_value
    FROM
      (
        SELECT DISTINCT
          'identity:User'::text AS t0_tag,
          s."actor_id"::text COLLATE "C" AS t0_value,
          'string'::text AS t1_tag,
          to_jsonb(s."label"::text::text) AS t1_value,
          'identity:Project'::text AS t2_tag,
          s."project_id"::text COLLATE "C" AS t2_value
        FROM
          "public"."project_labels" AS s
        WHERE
          s."actor_id" IS NOT NULL
          AND s."label" IS NOT NULL
          AND s."project_id" IS NOT NULL
        UNION
        SELECT DISTINCT
          'identity:User'::text AS t0_tag,
          s."actor_id"::text COLLATE "C" AS t0_value,
          'integer'::text AS t1_tag,
          to_jsonb(s."level"::text) AS t1_value,
          'identity:Project'::text AS t2_tag,
          s."project_id"::text COLLATE "C" AS t2_value
        FROM
          "public"."project_levels" AS s
        WHERE
          s."actor_id" IS NOT NULL
          AND s."level" IS NOT NULL
          AND s."project_id" IS NOT NULL
      ) AS p8
    WHERE
      p8.t0_tag = 'identity:User'::text
      AND p8.t0_value = $1::text
  ),
  pg_def_1 AS (
    SELECT
      fused_2.t1_tag AS t0_tag,
      fused_2.t1_value AS t0_value,
      fused_2.t3_tag AS t1_tag,
      fused_2.t3_value AS t1_value
    FROM
      (
        SELECT
          p3.t0_tag AS t0_tag,
          p3.t0_value AS t0_value,
          p4.t0_tag AS t1_tag,
          p4.t0_value AS t1_value,
          p4.t1_tag AS t2_tag,
          p4.t1_value AS t2_value,
          p4.t2_tag AS t3_tag,
          p4.t2_value AS t3_value
        FROM
          (
            (
              SELECT
                arm.t0_tag AS t0_tag,
                to_jsonb(arm.t0_value::text) AS t0_value
              FROM
                (
                  SELECT
                    'string'::text AS t0_tag,
                    '1'::text COLLATE "C" AS t0_value
                  FROM
                    (
                      SELECT
                        1 AS unit
                    ) AS p5
                ) AS arm
            )
            UNION ALL
            (
              SELECT
                arm.t0_tag AS t0_tag,
                to_jsonb(arm.t0_value::text) AS t0_value
              FROM
                (
                  SELECT
                    'integer'::text AS t0_tag,
                    '1'::bigint AS t0_value
                  FROM
                    (
                      SELECT
                        1 AS unit
                    ) AS p6
                ) AS arm
            )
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
              pg_def_7 AS d
          ) AS p4
      ) AS fused_2
    WHERE
      fused_2.t0_tag = fused_2.t2_tag
      AND fused_2.t0_value = fused_2.t2_value
      AND fused_2.t1_tag = fused_2.t1_tag
      AND fused_2.t1_value = fused_2.t1_value
      AND fused_2.t3_tag = fused_2.t3_tag
      AND fused_2.t3_value = fused_2.t3_value
      AND fused_2.t1_tag = 'identity:User'::text
      AND fused_2.t1_value = $1::text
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
