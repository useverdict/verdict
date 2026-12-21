WITH RECURSIVE
  pg_def_9 AS (
    SELECT
      fused_10.t0_tag AS t0_tag,
      fused_10.t0_value AS t0_value,
      fused_10.t1_tag AS t1_tag,
      fused_10.t1_value AS t1_value
    FROM
      (
        SELECT
          'identity:Document'::text AS t0_tag,
          s."document_id"::text COLLATE "C" AS t0_value,
          'identity:User'::text AS t1_tag,
          s."owner_id"::text COLLATE "C" AS t1_value
        FROM
          "public"."document_owners" AS s
        WHERE
          s."document_id" IS NOT NULL
          AND s."owner_id" IS NOT NULL
      ) AS fused_10
    WHERE
      fused_10.t0_tag = 'identity:Document'::text
      AND fused_10.t0_value = $1::text
      AND fused_10.t1_tag = 'identity:User'::text
      AND fused_10.t1_value = $2::text
  ),
  pg_def_11 AS (
    SELECT
      p12.t0_tag AS t0_tag,
      p12.t0_value AS t0_value
    FROM
      (
        SELECT
          'identity:User'::text AS t0_tag,
          incoming.v0 COLLATE "C" AS t0_value
        FROM
          unnest($3::text::text[]) AS incoming (v0)
      ) AS p12
    WHERE
      p12.t0_tag = 'identity:User'::text
      AND p12.t0_value = $2::text
  ),
  pg_def_1 AS (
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
              p4.t0_tag AS t0_tag,
              p4.t0_value AS t0_value,
              p4.t1_tag AS t1_tag,
              p4.t1_value AS t1_value
            FROM
              (
                SELECT
                  fused_5.t3_tag AS t0_tag,
                  fused_5.t3_value AS t0_value,
                  fused_5.t2_tag AS t1_tag,
                  fused_5.t2_value AS t1_value
                FROM
                  (
                    SELECT
                      p6.t0_tag AS t0_tag,
                      p6.t0_value AS t0_value,
                      p6.t1_tag AS t1_tag,
                      p6.t1_value AS t1_value,
                      p6.t2_tag AS t2_tag,
                      p6.t2_value AS t2_value,
                      p6.t3_tag AS t3_tag,
                      p6.t3_value AS t3_value,
                      p7.t0_tag AS t4_tag,
                      p7.t0_value AS t4_value
                    FROM
                      (
                        SELECT
                          fused_8.t0_tag AS t0_tag,
                          fused_8.t0_value AS t0_value,
                          fused_8.t1_tag AS t1_tag,
                          fused_8.t1_value AS t1_value,
                          fused_8.t0_tag AS t2_tag,
                          fused_8.t0_value AS t2_value,
                          fused_8.t1_tag AS t3_tag,
                          fused_8.t1_value AS t3_value
                        FROM
                          (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value
                            FROM
                              pg_def_9 AS d
                          ) AS fused_8
                      ) AS p6
                      CROSS JOIN LATERAL (
                        SELECT
                          d.t0_tag AS t0_tag,
                          d.t0_value AS t0_value
                        FROM
                          pg_def_11 AS d
                      ) AS p7
                  ) AS fused_5
                WHERE
                  fused_5.t3_tag = fused_5.t4_tag
                  AND fused_5.t3_value = fused_5.t4_value
              ) AS p4
          ) AS p3
        WHERE
          p3.t0_tag = 'identity:User'::text
          AND p3.t0_value = $2::text
      ) AS p2
    WHERE
      p2.t1_tag = 'identity:Document'::text
      AND p2.t1_value = $1::text
  )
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
          d.t0_tag AS t0_tag,
          d.t0_value AS t0_value,
          d.t1_tag AS t1_tag,
          d.t1_value AS t1_value
        FROM
          pg_def_1 AS d
      ) AS fused_0
    WHERE
      fused_0.t0_tag = 'identity:User'::text
      AND fused_0.t0_value = $2::text
      AND fused_0.t1_tag = 'identity:Document'::text
      AND fused_0.t1_value = $1::text
  ) AS result
-- Parameters: ["draft","alice","{\"alice\"}"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"identity","type":"Document"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"context-array","predicate":"authenticated","tags":["identity:User"],"argumentPosition":0,"arrayComponent":"value"}]
