SELECT DISTINCT
  *
FROM
  (
    WITH
      pg_def_16 AS (
        SELECT
          fused_17.t0_tag AS t0_tag,
          fused_17.t0_value AS t0_value,
          fused_17.t1_tag AS t1_tag,
          fused_17.t1_value AS t1_value
        FROM
          (
            SELECT DISTINCT
              'identity:Task'::text AS t0_tag,
              s."task_id"::text COLLATE "C" AS t0_value,
              'identity:Meeting'::text AS t1_tag,
              s."meeting_id"::text COLLATE "C" AS t1_value
            FROM
              "public"."tasks" AS s
            WHERE
              s."task_id" IS NOT NULL
              AND s."meeting_id" IS NOT NULL
          ) AS fused_17
        WHERE
          fused_17.t0_tag = 'identity:Task'
          AND fused_17.t1_tag = 'identity:Meeting'
      ),
      pg_def_30 AS (
        SELECT
          fused_31.t0_tag AS t0_tag,
          fused_31.t0_value AS t0_value,
          fused_31.t1_tag AS t1_tag,
          fused_31.t1_value AS t1_value
        FROM
          (
            SELECT DISTINCT
              'identity:Meeting'::text AS t0_tag,
              s."meeting_id"::text COLLATE "C" AS t0_value,
              'identity:Household'::text AS t1_tag,
              s."household_id"::text COLLATE "C" AS t1_value
            FROM
              "public"."meetings" AS s
            WHERE
              s."meeting_id" IS NOT NULL
              AND s."household_id" IS NOT NULL
          ) AS fused_31
        WHERE
          fused_31.t0_tag = 'identity:Meeting'
          AND fused_31.t1_tag = 'identity:Household'
      ),
      pg_def_41 AS (
        SELECT
          fused_42.t0_tag AS t0_tag,
          fused_42.t0_value AS t0_value,
          fused_42.t1_tag AS t1_tag,
          fused_42.t1_value AS t1_value
        FROM
          (
            SELECT DISTINCT
              'identity:Household'::text AS t0_tag,
              s."household_id"::text COLLATE "C" AS t0_value,
              'identity:User'::text AS t1_tag,
              s."member_id"::text COLLATE "C" AS t1_value
            FROM
              "public"."household_members" AS s
            WHERE
              s."household_id" IS NOT NULL
              AND s."member_id" IS NOT NULL
          ) AS fused_42
        WHERE
          fused_42.t0_tag = 'identity:Household'
          AND fused_42.t1_tag = 'identity:User'
          AND fused_42.t1_tag = 'identity:User'::text
          AND fused_42.t1_value = $1::text
      ),
      pg_def_32 AS (
        SELECT DISTINCT
          p33.t0_tag AS t0_tag,
          p33.t0_value AS t0_value,
          p33.t1_tag AS t1_tag,
          p33.t1_value AS t1_value,
          p33.t2_tag AS t2_tag,
          p33.t2_value AS t2_value
        FROM
          (
            SELECT DISTINCT
              p34.t0_tag AS t0_tag,
              p34.t0_value AS t0_value,
              p34.t1_tag AS t1_tag,
              p34.t1_value AS t1_value,
              p34.t2_tag AS t2_tag,
              p34.t2_value AS t2_value
            FROM
              (
                SELECT DISTINCT
                  p35.t0_tag AS t0_tag,
                  p35.t0_value AS t0_value,
                  p35.t1_tag AS t1_tag,
                  p35.t1_value AS t1_value,
                  p35.t2_tag AS t2_tag,
                  p35.t2_value AS t2_value
                FROM
                  (
                    SELECT DISTINCT
                      p36.t0_tag AS t0_tag,
                      p36.t0_value AS t0_value,
                      p36.t1_tag AS t1_tag,
                      p36.t1_value AS t1_value,
                      p36.t2_tag AS t2_tag,
                      p36.t2_value AS t2_value
                    FROM
                      (
                        SELECT DISTINCT
                          p37.t0_tag AS t0_tag,
                          p37.t0_value AS t0_value,
                          p37.t1_tag AS t1_tag,
                          p37.t1_value AS t1_value,
                          p37.t2_tag AS t2_tag,
                          p37.t2_value AS t2_value
                        FROM
                          (
                            SELECT DISTINCT
                              p38.t0_tag AS t0_tag,
                              p38.t0_value AS t0_value,
                              p38.t1_tag AS t1_tag,
                              p38.t1_value AS t1_value,
                              p38.t2_tag AS t2_tag,
                              p38.t2_value AS t2_value
                            FROM
                              (
                                SELECT DISTINCT
                                  p39.t0_tag AS t0_tag,
                                  p39.t0_value AS t0_value,
                                  p39.t1_tag AS t1_tag,
                                  p39.t1_value AS t1_value,
                                  p39.t2_tag AS t2_tag,
                                  p39.t2_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      fused_40.t1_tag AS t0_tag,
                                      fused_40.t1_value AS t0_value,
                                      'string'::text AS t1_tag,
                                      'read'::text COLLATE "C" AS t1_value,
                                      fused_40.t0_tag AS t2_tag,
                                      fused_40.t0_value AS t2_value
                                    FROM
                                      (
                                        SELECT
                                          d.t0_tag AS t0_tag,
                                          d.t0_value AS t0_value,
                                          d.t1_tag AS t1_tag,
                                          d.t1_value AS t1_value
                                        FROM
                                          pg_def_41 AS d
                                      ) AS fused_40
                                    WHERE
                                      fused_40.t1_tag = 'identity:User'
                                      AND fused_40.t0_tag = 'identity:Household'
                                  ) AS p39
                              ) AS p38
                            WHERE
                              p38.t0_tag = 'identity:User'
                          ) AS p37
                        WHERE
                          p37.t1_tag = 'string'
                      ) AS p36
                    WHERE
                      p36.t2_tag = 'identity:Household'
                  ) AS p35
                WHERE
                  p35.t1_tag = 'string'::text
                  AND p35.t1_value = 'read'::text
              ) AS p34
            WHERE
              p34.t0_tag = 'identity:User'::text
              AND p34.t0_value = $1::text
          ) AS p33
        WHERE
          p33.t1_tag = 'string'::text
          AND p33.t1_value = 'read'::text
      ),
      pg_def_18 AS (
        SELECT DISTINCT
          p19.t0_tag AS t0_tag,
          p19.t0_value AS t0_value,
          p19.t1_tag AS t1_tag,
          p19.t1_value AS t1_value,
          p19.t2_tag AS t2_tag,
          p19.t2_value AS t2_value
        FROM
          (
            SELECT DISTINCT
              p20.t0_tag AS t0_tag,
              p20.t0_value AS t0_value,
              p20.t1_tag AS t1_tag,
              p20.t1_value AS t1_value,
              p20.t2_tag AS t2_tag,
              p20.t2_value AS t2_value
            FROM
              (
                SELECT DISTINCT
                  p21.t0_tag AS t0_tag,
                  p21.t0_value AS t0_value,
                  p21.t1_tag AS t1_tag,
                  p21.t1_value AS t1_value,
                  p21.t2_tag AS t2_tag,
                  p21.t2_value AS t2_value
                FROM
                  (
                    SELECT DISTINCT
                      p22.t0_tag AS t0_tag,
                      p22.t0_value AS t0_value,
                      p22.t1_tag AS t1_tag,
                      p22.t1_value AS t1_value,
                      p22.t2_tag AS t2_tag,
                      p22.t2_value AS t2_value
                    FROM
                      (
                        SELECT DISTINCT
                          p23.t0_tag AS t0_tag,
                          p23.t0_value AS t0_value,
                          p23.t1_tag AS t1_tag,
                          p23.t1_value AS t1_value,
                          p23.t2_tag AS t2_tag,
                          p23.t2_value AS t2_value
                        FROM
                          (
                            SELECT DISTINCT
                              p24.t0_tag AS t0_tag,
                              p24.t0_value AS t0_value,
                              p24.t1_tag AS t1_tag,
                              p24.t1_value AS t1_value,
                              p24.t2_tag AS t2_tag,
                              p24.t2_value AS t2_value
                            FROM
                              (
                                SELECT DISTINCT
                                  p25.t0_tag AS t0_tag,
                                  p25.t0_value AS t0_value,
                                  p25.t1_tag AS t1_tag,
                                  p25.t1_value AS t1_value,
                                  p25.t2_tag AS t2_tag,
                                  p25.t2_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      fused_26.t4_tag AS t0_tag,
                                      fused_26.t4_value AS t0_value,
                                      'string'::text AS t1_tag,
                                      'read'::text COLLATE "C" AS t1_value,
                                      fused_26.t2_tag AS t2_tag,
                                      fused_26.t2_value AS t2_value
                                    FROM
                                      (
                                        SELECT
                                          p27.t0_tag AS t0_tag,
                                          p27.t0_value AS t0_value,
                                          p27.t1_tag AS t1_tag,
                                          p27.t1_value AS t1_value,
                                          p27.t2_tag AS t2_tag,
                                          p27.t2_value AS t2_value,
                                          p27.t3_tag AS t3_tag,
                                          p27.t3_value AS t3_value,
                                          p28.t0_tag AS t4_tag,
                                          p28.t0_value AS t4_value,
                                          p28.t1_tag AS t5_tag,
                                          p28.t1_value AS t5_value,
                                          p28.t2_tag AS t6_tag,
                                          p28.t2_value AS t6_value
                                        FROM
                                          (
                                            SELECT
                                              fused_29.t0_tag AS t0_tag,
                                              fused_29.t0_value AS t0_value,
                                              fused_29.t1_tag AS t1_tag,
                                              fused_29.t1_value AS t1_value,
                                              fused_29.t0_tag AS t2_tag,
                                              fused_29.t0_value AS t2_value,
                                              fused_29.t1_tag AS t3_tag,
                                              fused_29.t1_value AS t3_value
                                            FROM
                                              (
                                                SELECT
                                                  d.t0_tag AS t0_tag,
                                                  d.t0_value AS t0_value,
                                                  d.t1_tag AS t1_tag,
                                                  d.t1_value AS t1_value
                                                FROM
                                                  pg_def_30 AS d
                                              ) AS fused_29
                                          ) AS p27
                                          CROSS JOIN LATERAL (
                                            SELECT
                                              d.t0_tag AS t0_tag,
                                              d.t0_value AS t0_value,
                                              d.t1_tag AS t1_tag,
                                              d.t1_value AS t1_value,
                                              d.t2_tag AS t2_tag,
                                              d.t2_value AS t2_value
                                            FROM
                                              pg_def_32 AS d
                                          ) AS p28
                                      ) AS fused_26
                                    WHERE
                                      fused_26.t5_tag = 'string'::text
                                      AND fused_26.t5_value = 'read'::text
                                      AND fused_26.t3_tag = fused_26.t6_tag
                                      AND fused_26.t3_value = fused_26.t6_value
                                      AND fused_26.t4_tag = 'identity:User'
                                      AND fused_26.t2_tag = 'identity:Meeting'
                                      AND fused_26.t3_tag = 'identity:Household'
                                  ) AS p25
                              ) AS p24
                            WHERE
                              p24.t0_tag = 'identity:User'
                          ) AS p23
                        WHERE
                          p23.t1_tag = 'string'
                      ) AS p22
                    WHERE
                      p22.t2_tag = 'identity:Meeting'
                  ) AS p21
                WHERE
                  p21.t1_tag = 'string'::text
                  AND p21.t1_value = 'read'::text
              ) AS p20
            WHERE
              p20.t0_tag = 'identity:User'::text
              AND p20.t0_value = $1::text
          ) AS p19
        WHERE
          p19.t1_tag = 'string'::text
          AND p19.t1_value = 'read'::text
      ),
      pg_def_5 AS (
        SELECT DISTINCT
          p6.t0_tag AS t0_tag,
          p6.t0_value AS t0_value,
          p6.t1_tag AS t1_tag,
          p6.t1_value AS t1_value,
          p6.t2_tag AS t2_tag,
          p6.t2_value AS t2_value
        FROM
          (
            SELECT DISTINCT
              p7.t0_tag AS t0_tag,
              p7.t0_value AS t0_value,
              p7.t1_tag AS t1_tag,
              p7.t1_value AS t1_value,
              p7.t2_tag AS t2_tag,
              p7.t2_value AS t2_value
            FROM
              (
                SELECT DISTINCT
                  p8.t0_tag AS t0_tag,
                  p8.t0_value AS t0_value,
                  p8.t1_tag AS t1_tag,
                  p8.t1_value AS t1_value,
                  p8.t2_tag AS t2_tag,
                  p8.t2_value AS t2_value
                FROM
                  (
                    SELECT DISTINCT
                      p9.t0_tag AS t0_tag,
                      p9.t0_value AS t0_value,
                      p9.t1_tag AS t1_tag,
                      p9.t1_value AS t1_value,
                      p9.t2_tag AS t2_tag,
                      p9.t2_value AS t2_value
                    FROM
                      (
                        SELECT DISTINCT
                          p10.t0_tag AS t0_tag,
                          p10.t0_value AS t0_value,
                          p10.t1_tag AS t1_tag,
                          p10.t1_value AS t1_value,
                          p10.t2_tag AS t2_tag,
                          p10.t2_value AS t2_value
                        FROM
                          (
                            SELECT DISTINCT
                              p11.t0_tag AS t0_tag,
                              p11.t0_value AS t0_value,
                              p11.t1_tag AS t1_tag,
                              p11.t1_value AS t1_value,
                              p11.t2_tag AS t2_tag,
                              p11.t2_value AS t2_value
                            FROM
                              (
                                SELECT
                                  fused_12.t4_tag AS t0_tag,
                                  fused_12.t4_value AS t0_value,
                                  'string'::text AS t1_tag,
                                  'read'::text COLLATE "C" AS t1_value,
                                  fused_12.t2_tag AS t2_tag,
                                  fused_12.t2_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      p13.t0_tag AS t0_tag,
                                      p13.t0_value AS t0_value,
                                      p13.t1_tag AS t1_tag,
                                      p13.t1_value AS t1_value,
                                      p13.t2_tag AS t2_tag,
                                      p13.t2_value AS t2_value,
                                      p13.t3_tag AS t3_tag,
                                      p13.t3_value AS t3_value,
                                      p14.t0_tag AS t4_tag,
                                      p14.t0_value AS t4_value,
                                      p14.t1_tag AS t5_tag,
                                      p14.t1_value AS t5_value,
                                      p14.t2_tag AS t6_tag,
                                      p14.t2_value AS t6_value
                                    FROM
                                      (
                                        SELECT
                                          fused_15.t0_tag AS t0_tag,
                                          fused_15.t0_value AS t0_value,
                                          fused_15.t1_tag AS t1_tag,
                                          fused_15.t1_value AS t1_value,
                                          fused_15.t0_tag AS t2_tag,
                                          fused_15.t0_value AS t2_value,
                                          fused_15.t1_tag AS t3_tag,
                                          fused_15.t1_value AS t3_value
                                        FROM
                                          (
                                            SELECT
                                              d.t0_tag AS t0_tag,
                                              d.t0_value AS t0_value,
                                              d.t1_tag AS t1_tag,
                                              d.t1_value AS t1_value
                                            FROM
                                              pg_def_16 AS d
                                          ) AS fused_15
                                      ) AS p13
                                      CROSS JOIN LATERAL (
                                        SELECT
                                          d.t0_tag AS t0_tag,
                                          d.t0_value AS t0_value,
                                          d.t1_tag AS t1_tag,
                                          d.t1_value AS t1_value,
                                          d.t2_tag AS t2_tag,
                                          d.t2_value AS t2_value
                                        FROM
                                          pg_def_18 AS d
                                      ) AS p14
                                  ) AS fused_12
                                WHERE
                                  fused_12.t5_tag = 'string'::text
                                  AND fused_12.t5_value = 'read'::text
                                  AND fused_12.t3_tag = fused_12.t6_tag
                                  AND fused_12.t3_value = fused_12.t6_value
                                  AND fused_12.t4_tag = 'identity:User'
                                  AND fused_12.t2_tag = 'identity:Task'
                                  AND fused_12.t3_tag = 'identity:Meeting'
                              ) AS p11
                          ) AS p10
                        WHERE
                          p10.t0_tag = 'identity:User'
                      ) AS p9
                    WHERE
                      p9.t1_tag = 'string'
                  ) AS p8
                WHERE
                  p8.t2_tag = 'identity:Task'
              ) AS p7
            WHERE
              p7.t0_tag = 'identity:User'::text
              AND p7.t0_value = $1::text
          ) AS p6
        WHERE
          p6.t1_tag = 'string'::text
          AND p6.t1_value = $2::text
      ),
      pg_def_3 AS (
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
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value,
              d.t1_tag AS t1_tag,
              d.t1_value AS t1_value,
              d.t2_tag AS t2_tag,
              d.t2_value AS t2_value
            FROM
              pg_def_5 AS d
          ) AS fused_4
        WHERE
          fused_4.t0_tag = 'identity:User'
          AND fused_4.t0_tag = 'identity:User'
          AND fused_4.t1_tag = 'string'
          AND fused_4.t2_tag = 'identity:Task'
          AND fused_4.t0_tag = 'identity:User'::text
          AND fused_4.t0_value = $1::text
          AND fused_4.t1_tag = 'string'::text
          AND fused_4.t1_value = $2::text
      ),
      pg_def_1 AS (
        SELECT
          fused_2.t0_tag AS t0_tag,
          fused_2.t0_value AS t0_value,
          fused_2.t1_tag AS t1_tag,
          fused_2.t1_value AS t1_value,
          fused_2.t2_tag AS t2_tag,
          fused_2.t2_value AS t2_value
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
          fused_2.t0_tag = 'identity:User'
          AND fused_2.t1_tag = 'string'
          AND fused_2.t2_tag = 'identity:Task'
          AND fused_2.t0_tag = 'identity:User'::text
          AND fused_2.t0_value = $1::text
          AND fused_2.t1_tag = 'string'::text
          AND fused_2.t1_value = $2::text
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
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value,
              d.t1_tag AS t1_tag,
              d.t1_value AS t1_value,
              d.t2_tag AS t2_tag,
              d.t2_value AS t2_value
            FROM
              pg_def_1 AS d
          ) AS fused_0
        WHERE
          fused_0.t0_tag = 'identity:User'::text
          AND fused_0.t0_value = $1::text
          AND fused_0.t1_tag = 'string'::text
          AND fused_0.t1_value = $2::text
          AND fused_0.t2_tag = 'identity:Task'
      ) AS result
  ) AS "verdict_distinct_bindings"
-- Parameters: ["alice","read"]
