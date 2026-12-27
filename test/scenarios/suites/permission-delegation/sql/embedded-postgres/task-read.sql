WITH
  pg_def_31 AS (
    SELECT
      fused_32.t0_tag AS t0_tag,
      fused_32.t0_value AS t0_value,
      fused_32.t1_tag AS t1_tag,
      fused_32.t1_value AS t1_value
    FROM
      (
        SELECT
          'identity:Task'::text AS t0_tag,
          s."task_id"::text COLLATE "C" AS t0_value,
          'identity:Meeting'::text AS t1_tag,
          s."meeting_id"::text COLLATE "C" AS t1_value
        FROM
          "public"."tasks" AS s
        WHERE
          s."task_id" IS NOT NULL
          AND s."meeting_id" IS NOT NULL
      ) AS fused_32
    WHERE
      fused_32.t0_tag = 'identity:Task'
      AND fused_32.t1_tag = 'identity:Meeting'
      AND fused_32.t0_tag = 'identity:Task'::text
      AND fused_32.t0_value = $1::text
  ),
  pg_def_45 AS (
    SELECT
      fused_46.t0_tag AS t0_tag,
      fused_46.t0_value AS t0_value,
      fused_46.t1_tag AS t1_tag,
      fused_46.t1_value AS t1_value
    FROM
      (
        SELECT
          'identity:Meeting'::text AS t0_tag,
          s."meeting_id"::text COLLATE "C" AS t0_value,
          'identity:Household'::text AS t1_tag,
          s."household_id"::text COLLATE "C" AS t1_value
        FROM
          "public"."meetings" AS s
        WHERE
          s."meeting_id" IS NOT NULL
          AND s."household_id" IS NOT NULL
      ) AS fused_46
    WHERE
      fused_46.t0_tag = 'identity:Meeting'
      AND fused_46.t1_tag = 'identity:Household'
  ),
  pg_def_56 AS (
    SELECT
      fused_57.t0_tag AS t0_tag,
      fused_57.t0_value AS t0_value,
      fused_57.t1_tag AS t1_tag,
      fused_57.t1_value AS t1_value
    FROM
      (
        SELECT
          'identity:Household'::text AS t0_tag,
          s."household_id"::text COLLATE "C" AS t0_value,
          'identity:User'::text AS t1_tag,
          s."member_id"::text COLLATE "C" AS t1_value
        FROM
          "public"."household_members" AS s
        WHERE
          s."household_id" IS NOT NULL
          AND s."member_id" IS NOT NULL
      ) AS fused_57
    WHERE
      fused_57.t0_tag = 'identity:Household'
      AND fused_57.t1_tag = 'identity:User'
      AND fused_57.t1_tag = 'identity:User'::text
      AND fused_57.t1_value = $2::text
  ),
  pg_def_47 AS (
    SELECT
      p48.t0_tag AS t0_tag,
      p48.t0_value AS t0_value,
      p48.t1_tag AS t1_tag,
      p48.t1_value AS t1_value,
      p48.t2_tag AS t2_tag,
      p48.t2_value AS t2_value
    FROM
      (
        SELECT
          p49.t0_tag AS t0_tag,
          p49.t0_value AS t0_value,
          p49.t1_tag AS t1_tag,
          p49.t1_value AS t1_value,
          p49.t2_tag AS t2_tag,
          p49.t2_value AS t2_value
        FROM
          (
            SELECT
              p50.t0_tag AS t0_tag,
              p50.t0_value AS t0_value,
              p50.t1_tag AS t1_tag,
              p50.t1_value AS t1_value,
              p50.t2_tag AS t2_tag,
              p50.t2_value AS t2_value
            FROM
              (
                SELECT
                  p51.t0_tag AS t0_tag,
                  p51.t0_value AS t0_value,
                  p51.t1_tag AS t1_tag,
                  p51.t1_value AS t1_value,
                  p51.t2_tag AS t2_tag,
                  p51.t2_value AS t2_value
                FROM
                  (
                    SELECT
                      p52.t0_tag AS t0_tag,
                      p52.t0_value AS t0_value,
                      p52.t1_tag AS t1_tag,
                      p52.t1_value AS t1_value,
                      p52.t2_tag AS t2_tag,
                      p52.t2_value AS t2_value
                    FROM
                      (
                        SELECT
                          p53.t0_tag AS t0_tag,
                          p53.t0_value AS t0_value,
                          p53.t1_tag AS t1_tag,
                          p53.t1_value AS t1_value,
                          p53.t2_tag AS t2_tag,
                          p53.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              p54.t0_tag AS t0_tag,
                              p54.t0_value AS t0_value,
                              p54.t1_tag AS t1_tag,
                              p54.t1_value AS t1_value,
                              p54.t2_tag AS t2_tag,
                              p54.t2_value AS t2_value
                            FROM
                              (
                                SELECT
                                  fused_55.t1_tag AS t0_tag,
                                  fused_55.t1_value AS t0_value,
                                  'string'::text AS t1_tag,
                                  'read'::text COLLATE "C" AS t1_value,
                                  fused_55.t0_tag AS t2_tag,
                                  fused_55.t0_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value,
                                      d.t1_tag AS t1_tag,
                                      d.t1_value AS t1_value
                                    FROM
                                      pg_def_56 AS d
                                  ) AS fused_55
                                WHERE
                                  fused_55.t1_tag = 'identity:User'
                                  AND fused_55.t0_tag = 'identity:Household'
                              ) AS p54
                          ) AS p53
                        WHERE
                          p53.t0_tag = 'identity:User'
                      ) AS p52
                    WHERE
                      p52.t1_tag = 'string'
                  ) AS p51
                WHERE
                  p51.t2_tag = 'identity:Household'
              ) AS p50
            WHERE
              p50.t1_tag = 'string'::text
              AND p50.t1_value = 'read'::text
          ) AS p49
        WHERE
          p49.t0_tag = 'identity:User'::text
          AND p49.t0_value = $2::text
      ) AS p48
    WHERE
      p48.t1_tag = 'string'::text
      AND p48.t1_value = 'read'::text
  ),
  pg_def_33 AS (
    SELECT
      p34.t0_tag AS t0_tag,
      p34.t0_value AS t0_value,
      p34.t1_tag AS t1_tag,
      p34.t1_value AS t1_value,
      p34.t2_tag AS t2_tag,
      p34.t2_value AS t2_value
    FROM
      (
        SELECT
          p35.t0_tag AS t0_tag,
          p35.t0_value AS t0_value,
          p35.t1_tag AS t1_tag,
          p35.t1_value AS t1_value,
          p35.t2_tag AS t2_tag,
          p35.t2_value AS t2_value
        FROM
          (
            SELECT
              p36.t0_tag AS t0_tag,
              p36.t0_value AS t0_value,
              p36.t1_tag AS t1_tag,
              p36.t1_value AS t1_value,
              p36.t2_tag AS t2_tag,
              p36.t2_value AS t2_value
            FROM
              (
                SELECT
                  p37.t0_tag AS t0_tag,
                  p37.t0_value AS t0_value,
                  p37.t1_tag AS t1_tag,
                  p37.t1_value AS t1_value,
                  p37.t2_tag AS t2_tag,
                  p37.t2_value AS t2_value
                FROM
                  (
                    SELECT
                      p38.t0_tag AS t0_tag,
                      p38.t0_value AS t0_value,
                      p38.t1_tag AS t1_tag,
                      p38.t1_value AS t1_value,
                      p38.t2_tag AS t2_tag,
                      p38.t2_value AS t2_value
                    FROM
                      (
                        SELECT
                          p39.t0_tag AS t0_tag,
                          p39.t0_value AS t0_value,
                          p39.t1_tag AS t1_tag,
                          p39.t1_value AS t1_value,
                          p39.t2_tag AS t2_tag,
                          p39.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              p40.t0_tag AS t0_tag,
                              p40.t0_value AS t0_value,
                              p40.t1_tag AS t1_tag,
                              p40.t1_value AS t1_value,
                              p40.t2_tag AS t2_tag,
                              p40.t2_value AS t2_value
                            FROM
                              (
                                SELECT
                                  fused_41.t4_tag AS t0_tag,
                                  fused_41.t4_value AS t0_value,
                                  'string'::text AS t1_tag,
                                  'read'::text COLLATE "C" AS t1_value,
                                  fused_41.t2_tag AS t2_tag,
                                  fused_41.t2_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      p42.t0_tag AS t0_tag,
                                      p42.t0_value AS t0_value,
                                      p42.t1_tag AS t1_tag,
                                      p42.t1_value AS t1_value,
                                      p42.t2_tag AS t2_tag,
                                      p42.t2_value AS t2_value,
                                      p42.t3_tag AS t3_tag,
                                      p42.t3_value AS t3_value,
                                      p43.t0_tag AS t4_tag,
                                      p43.t0_value AS t4_value,
                                      p43.t1_tag AS t5_tag,
                                      p43.t1_value AS t5_value,
                                      p43.t2_tag AS t6_tag,
                                      p43.t2_value AS t6_value
                                    FROM
                                      (
                                        SELECT
                                          fused_44.t0_tag AS t0_tag,
                                          fused_44.t0_value AS t0_value,
                                          fused_44.t1_tag AS t1_tag,
                                          fused_44.t1_value AS t1_value,
                                          fused_44.t0_tag AS t2_tag,
                                          fused_44.t0_value AS t2_value,
                                          fused_44.t1_tag AS t3_tag,
                                          fused_44.t1_value AS t3_value
                                        FROM
                                          (
                                            SELECT
                                              d.t0_tag AS t0_tag,
                                              d.t0_value AS t0_value,
                                              d.t1_tag AS t1_tag,
                                              d.t1_value AS t1_value
                                            FROM
                                              pg_def_45 AS d
                                          ) AS fused_44
                                      ) AS p42
                                      CROSS JOIN LATERAL (
                                        SELECT
                                          d.t0_tag AS t0_tag,
                                          d.t0_value AS t0_value,
                                          d.t1_tag AS t1_tag,
                                          d.t1_value AS t1_value,
                                          d.t2_tag AS t2_tag,
                                          d.t2_value AS t2_value
                                        FROM
                                          pg_def_47 AS d
                                      ) AS p43
                                  ) AS fused_41
                                WHERE
                                  fused_41.t5_tag = 'string'::text
                                  AND fused_41.t5_value = 'read'::text
                                  AND fused_41.t3_tag = fused_41.t6_tag
                                  AND fused_41.t3_value = fused_41.t6_value
                                  AND fused_41.t4_tag = 'identity:User'
                                  AND fused_41.t2_tag = 'identity:Meeting'
                                  AND fused_41.t3_tag = 'identity:Household'
                              ) AS p40
                          ) AS p39
                        WHERE
                          p39.t0_tag = 'identity:User'
                      ) AS p38
                    WHERE
                      p38.t1_tag = 'string'
                  ) AS p37
                WHERE
                  p37.t2_tag = 'identity:Meeting'
              ) AS p36
            WHERE
              p36.t1_tag = 'string'::text
              AND p36.t1_value = 'read'::text
          ) AS p35
        WHERE
          p35.t0_tag = 'identity:User'::text
          AND p35.t0_value = $2::text
      ) AS p34
    WHERE
      p34.t1_tag = 'string'::text
      AND p34.t1_value = 'read'::text
  ),
  pg_def_19 AS (
    SELECT
      p20.t0_tag AS t0_tag,
      p20.t0_value AS t0_value,
      p20.t1_tag AS t1_tag,
      p20.t1_value AS t1_value,
      p20.t2_tag AS t2_tag,
      p20.t2_value AS t2_value
    FROM
      (
        SELECT
          p21.t0_tag AS t0_tag,
          p21.t0_value AS t0_value,
          p21.t1_tag AS t1_tag,
          p21.t1_value AS t1_value,
          p21.t2_tag AS t2_tag,
          p21.t2_value AS t2_value
        FROM
          (
            SELECT
              p22.t0_tag AS t0_tag,
              p22.t0_value AS t0_value,
              p22.t1_tag AS t1_tag,
              p22.t1_value AS t1_value,
              p22.t2_tag AS t2_tag,
              p22.t2_value AS t2_value
            FROM
              (
                SELECT
                  p23.t0_tag AS t0_tag,
                  p23.t0_value AS t0_value,
                  p23.t1_tag AS t1_tag,
                  p23.t1_value AS t1_value,
                  p23.t2_tag AS t2_tag,
                  p23.t2_value AS t2_value
                FROM
                  (
                    SELECT
                      p24.t0_tag AS t0_tag,
                      p24.t0_value AS t0_value,
                      p24.t1_tag AS t1_tag,
                      p24.t1_value AS t1_value,
                      p24.t2_tag AS t2_tag,
                      p24.t2_value AS t2_value
                    FROM
                      (
                        SELECT
                          p25.t0_tag AS t0_tag,
                          p25.t0_value AS t0_value,
                          p25.t1_tag AS t1_tag,
                          p25.t1_value AS t1_value,
                          p25.t2_tag AS t2_tag,
                          p25.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              p26.t0_tag AS t0_tag,
                              p26.t0_value AS t0_value,
                              p26.t1_tag AS t1_tag,
                              p26.t1_value AS t1_value,
                              p26.t2_tag AS t2_tag,
                              p26.t2_value AS t2_value
                            FROM
                              (
                                SELECT
                                  fused_27.t4_tag AS t0_tag,
                                  fused_27.t4_value AS t0_value,
                                  'string'::text AS t1_tag,
                                  'read'::text COLLATE "C" AS t1_value,
                                  fused_27.t2_tag AS t2_tag,
                                  fused_27.t2_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      p28.t0_tag AS t0_tag,
                                      p28.t0_value AS t0_value,
                                      p28.t1_tag AS t1_tag,
                                      p28.t1_value AS t1_value,
                                      p28.t2_tag AS t2_tag,
                                      p28.t2_value AS t2_value,
                                      p28.t3_tag AS t3_tag,
                                      p28.t3_value AS t3_value,
                                      p29.t0_tag AS t4_tag,
                                      p29.t0_value AS t4_value,
                                      p29.t1_tag AS t5_tag,
                                      p29.t1_value AS t5_value,
                                      p29.t2_tag AS t6_tag,
                                      p29.t2_value AS t6_value
                                    FROM
                                      (
                                        SELECT
                                          fused_30.t0_tag AS t0_tag,
                                          fused_30.t0_value AS t0_value,
                                          fused_30.t1_tag AS t1_tag,
                                          fused_30.t1_value AS t1_value,
                                          fused_30.t0_tag AS t2_tag,
                                          fused_30.t0_value AS t2_value,
                                          fused_30.t1_tag AS t3_tag,
                                          fused_30.t1_value AS t3_value
                                        FROM
                                          (
                                            SELECT
                                              d.t0_tag AS t0_tag,
                                              d.t0_value AS t0_value,
                                              d.t1_tag AS t1_tag,
                                              d.t1_value AS t1_value
                                            FROM
                                              pg_def_31 AS d
                                          ) AS fused_30
                                      ) AS p28
                                      CROSS JOIN LATERAL (
                                        SELECT
                                          d.t0_tag AS t0_tag,
                                          d.t0_value AS t0_value,
                                          d.t1_tag AS t1_tag,
                                          d.t1_value AS t1_value,
                                          d.t2_tag AS t2_tag,
                                          d.t2_value AS t2_value
                                        FROM
                                          pg_def_33 AS d
                                      ) AS p29
                                  ) AS fused_27
                                WHERE
                                  fused_27.t5_tag = 'string'::text
                                  AND fused_27.t5_value = 'read'::text
                                  AND fused_27.t3_tag = fused_27.t6_tag
                                  AND fused_27.t3_value = fused_27.t6_value
                                  AND fused_27.t4_tag = 'identity:User'
                                  AND fused_27.t2_tag = 'identity:Task'
                                  AND fused_27.t3_tag = 'identity:Meeting'
                              ) AS p26
                          ) AS p25
                        WHERE
                          p25.t0_tag = 'identity:User'
                      ) AS p24
                    WHERE
                      p24.t1_tag = 'string'
                  ) AS p23
                WHERE
                  p23.t2_tag = 'identity:Task'
              ) AS p22
            WHERE
              p22.t0_tag = 'identity:User'::text
              AND p22.t0_value = $2::text
          ) AS p21
        WHERE
          p21.t1_tag = 'string'::text
          AND p21.t1_value = $3::text
      ) AS p20
    WHERE
      p20.t2_tag = 'identity:Task'::text
      AND p20.t2_value = $1::text
  ),
  pg_def_10 AS (
    SELECT
      p11.t0_tag AS t0_tag,
      p11.t0_value AS t0_value,
      p11.t1_tag AS t1_tag,
      p11.t1_value AS t1_value,
      p11.t2_tag AS t2_tag,
      p11.t2_value AS t2_value
    FROM
      (
        SELECT
          p12.t0_tag AS t0_tag,
          p12.t0_value AS t0_value,
          p12.t1_tag AS t1_tag,
          p12.t1_value AS t1_value,
          p12.t2_tag AS t2_tag,
          p12.t2_value AS t2_value
        FROM
          (
            SELECT
              p13.t0_tag AS t0_tag,
              p13.t0_value AS t0_value,
              p13.t1_tag AS t1_tag,
              p13.t1_value AS t1_value,
              p13.t2_tag AS t2_tag,
              p13.t2_value AS t2_value
            FROM
              (
                SELECT
                  p14.t0_tag AS t0_tag,
                  p14.t0_value AS t0_value,
                  p14.t1_tag AS t1_tag,
                  p14.t1_value AS t1_value,
                  p14.t2_tag AS t2_tag,
                  p14.t2_value AS t2_value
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
                          p16.t0_tag AS t0_tag,
                          p16.t0_value AS t0_value,
                          p16.t1_tag AS t1_tag,
                          p16.t1_value AS t1_value,
                          p16.t2_tag AS t2_tag,
                          p16.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              p17.t0_tag AS t0_tag,
                              p17.t0_value AS t0_value,
                              p17.t1_tag AS t1_tag,
                              p17.t1_value AS t1_value,
                              p17.t2_tag AS t2_tag,
                              p17.t2_value AS t2_value
                            FROM
                              (
                                SELECT
                                  fused_18.t0_tag AS t0_tag,
                                  fused_18.t0_value AS t0_value,
                                  fused_18.t1_tag AS t1_tag,
                                  fused_18.t1_value AS t1_value,
                                  fused_18.t2_tag AS t2_tag,
                                  fused_18.t2_value AS t2_value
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
                                      pg_def_19 AS d
                                  ) AS fused_18
                                WHERE
                                  fused_18.t0_tag = 'identity:User'
                              ) AS p17
                          ) AS p16
                        WHERE
                          p16.t0_tag = 'identity:User'
                      ) AS p15
                    WHERE
                      p15.t1_tag = 'string'
                  ) AS p14
                WHERE
                  p14.t2_tag = 'identity:Task'
              ) AS p13
            WHERE
              p13.t0_tag = 'identity:User'::text
              AND p13.t0_value = $2::text
          ) AS p12
        WHERE
          p12.t1_tag = 'string'::text
          AND p12.t1_value = $3::text
      ) AS p11
    WHERE
      p11.t2_tag = 'identity:Task'::text
      AND p11.t2_value = $1::text
  ),
  pg_def_1 AS (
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
              p4.t0_tag AS t0_tag,
              p4.t0_value AS t0_value,
              p4.t1_tag AS t1_tag,
              p4.t1_value AS t1_value,
              p4.t2_tag AS t2_tag,
              p4.t2_value AS t2_value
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
                              p8.t0_tag AS t0_tag,
                              p8.t0_value AS t0_value,
                              p8.t1_tag AS t1_tag,
                              p8.t1_value AS t1_value,
                              p8.t2_tag AS t2_tag,
                              p8.t2_value AS t2_value
                            FROM
                              (
                                SELECT
                                  fused_9.t0_tag AS t0_tag,
                                  fused_9.t0_value AS t0_value,
                                  fused_9.t1_tag AS t1_tag,
                                  fused_9.t1_value AS t1_value,
                                  fused_9.t2_tag AS t2_tag,
                                  fused_9.t2_value AS t2_value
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
                                      pg_def_10 AS d
                                  ) AS fused_9
                              ) AS p8
                          ) AS p7
                        WHERE
                          p7.t0_tag = 'identity:User'
                      ) AS p6
                    WHERE
                      p6.t1_tag = 'string'
                  ) AS p5
                WHERE
                  p5.t2_tag = 'identity:Task'
              ) AS p4
            WHERE
              p4.t0_tag = 'identity:User'::text
              AND p4.t0_value = $2::text
          ) AS p3
        WHERE
          p3.t1_tag = 'string'::text
          AND p3.t1_value = $3::text
      ) AS p2
    WHERE
      p2.t2_tag = 'identity:Task'::text
      AND p2.t2_value = $1::text
  )
SELECT
  EXISTS (
    SELECT
      fused_0.t0_tag AS t0_tag,
      fused_0.t0_value AS t0_value,
      fused_0.t1_tag AS t1_tag,
      fused_0.t1_value AS t1_value,
      fused_0.t2_tag AS t2_tag,
      fused_0.t2_value AS t2_value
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
      AND fused_0.t0_value = $2::text
      AND fused_0.t1_tag = 'string'::text
      AND fused_0.t1_value = $3::text
      AND fused_0.t2_tag = 'identity:Task'::text
      AND fused_0.t2_value = $1::text
  ) AS result
-- Parameters: ["agenda","alice","read"]
