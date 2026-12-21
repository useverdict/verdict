WITH RECURSIVE
  pg_def_5 AS (
    SELECT
      fused_6.t0_tag AS t0_tag,
      fused_6.t0_value AS t0_value,
      fused_6.t1_tag AS t1_tag,
      fused_6.t1_value AS t1_value,
      fused_6.t2_tag AS t2_tag,
      fused_6.t2_value AS t2_value
    FROM
      (
        SELECT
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
      ) AS fused_6
    WHERE
      fused_6.t0_tag = 'identity:Secret'::text
      AND fused_6.t0_value = $1::text
      AND fused_6.t2_tag = 'boolean'::text
      AND fused_6.t2_value = false::boolean
  )
SELECT
  EXISTS (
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
          fused_1.t0_tag AS t0_tag,
          fused_1.t0_value AS t0_value,
          fused_1.t1_tag AS t1_tag,
          fused_1.t1_value AS t1_value,
          fused_1.t2_tag AS t2_tag,
          fused_1.t2_value AS t2_value
        FROM
          (
            SELECT
              p2.t0_tag AS t0_tag,
              p2.t0_value AS t0_value,
              p2.t1_tag AS t1_tag,
              p2.t1_value AS t1_value,
              p2.t2_tag AS t2_tag,
              p2.t2_value AS t2_value,
              p3.t0_tag AS t3_tag,
              p3.t0_value AS t3_value,
              p3.t1_tag AS t4_tag,
              p3.t1_value AS t4_value,
              p3.t2_tag AS t5_tag,
              p3.t2_value AS t5_value
            FROM
              (
                SELECT
                  'identity:Secret'::text AS t0_tag,
                  $1::text COLLATE "C" AS t0_value,
                  'string'::text AS t1_tag,
                  $2::text COLLATE "C" AS t1_value,
                  'identity:Environment'::text AS t2_tag,
                  $3::text COLLATE "C" AS t2_value
                FROM
                  (
                    SELECT
                      1 AS unit
                  ) AS fused_4
              ) AS p2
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
              ) AS p3
          ) AS fused_1
        WHERE
          fused_1.t0_tag = fused_1.t3_tag
          AND fused_1.t0_value = fused_1.t3_value
          AND fused_1.t5_tag = 'boolean'::text
          AND fused_1.t5_value = false::boolean
          AND fused_1.t2_tag = 'identity:Environment'
          AND fused_1.t4_tag = 'identity:Environment'
      ) AS p0
  ) AS result
-- Parameters: ["assigned","edit","other"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"Secret"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:2","type":{"kind":"identity","type":"Environment"},"encodedComponent":"text"}]
