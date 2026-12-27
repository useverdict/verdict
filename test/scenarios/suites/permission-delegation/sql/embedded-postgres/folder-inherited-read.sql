WITH RECURSIVE
  pg_def_22 AS (
    SELECT
      fused_23.t0_tag AS t0_tag,
      fused_23.t0_value AS t0_value,
      fused_23.t1_tag AS t1_tag,
      fused_23.t1_value AS t1_value
    FROM
      (
        SELECT
          'identity:User'::text AS t0_tag,
          s."actor"::text COLLATE "C" AS t0_value,
          'identity:Folder'::text AS t1_tag,
          s."folder"::text COLLATE "C" AS t1_value
        FROM
          "public"."folder_grants" AS s
        WHERE
          s."actor" IS NOT NULL
          AND s."folder" IS NOT NULL
      ) AS fused_23
    WHERE
      fused_23.t0_tag = 'identity:User'
      AND fused_23.t1_tag = 'identity:Folder'
  ),
  pg_def_28 AS (
    SELECT
      p29.t0_tag AS t0_tag,
      p29.t0_value AS t0_value,
      p29.t1_tag AS t1_tag,
      p29.t1_value AS t1_value
    FROM
      (
        SELECT
          'identity:Folder'::text AS t0_tag,
          s."child"::text COLLATE "C" AS t0_value,
          'identity:Folder'::text AS t1_tag,
          s."parent"::text COLLATE "C" AS t1_value
        FROM
          "public"."folder_parents" AS s
        WHERE
          s."child" IS NOT NULL
          AND s."parent" IS NOT NULL
      ) AS p29
    WHERE
      p29.t0_tag = 'identity:Folder'
  ),
  pg_def_32 AS (
    SELECT DISTINCT
      fused_33.t0_tag AS t0_tag,
      fused_33.t0_value AS t0_value,
      fused_33.t1_tag AS t1_tag,
      fused_33.t1_value AS t1_value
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
      ) AS fused_33
    WHERE
      fused_33.t0_tag = 'identity:Household'
      AND fused_33.t1_tag = 'identity:User'
  ),
  pg_def_34 AS (
    SELECT DISTINCT
      fused_35.t0_tag AS t0_tag,
      fused_35.t0_value AS t0_value,
      fused_35.t1_tag AS t1_tag,
      fused_35.t1_value AS t1_value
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
      ) AS fused_35
    WHERE
      fused_35.t0_tag = 'identity:Meeting'
      AND fused_35.t1_tag = 'identity:Household'
  ),
  pg_def_36 AS (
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
                SELECT DISTINCT
                  p40.t0_tag AS t0_tag,
                  p40.t0_value AS t0_value,
                  p40.t1_tag AS t1_tag,
                  p40.t1_value AS t1_value,
                  p40.t2_tag AS t2_tag,
                  p40.t2_value AS t2_value
                FROM
                  (
                    SELECT DISTINCT
                      p41.t0_tag AS t0_tag,
                      p41.t0_value AS t0_value,
                      p41.t1_tag AS t1_tag,
                      p41.t1_value AS t1_value,
                      p41.t2_tag AS t2_tag,
                      p41.t2_value AS t2_value
                    FROM
                      (
                        SELECT
                          fused_42.t1_tag AS t0_tag,
                          fused_42.t1_value AS t0_value,
                          'string'::text AS t1_tag,
                          'read'::text COLLATE "C" AS t1_value,
                          fused_42.t0_tag AS t2_tag,
                          fused_42.t0_value AS t2_value
                        FROM
                          (
                            SELECT DISTINCT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value
                            FROM
                              pg_def_32 AS d
                          ) AS fused_42
                        WHERE
                          fused_42.t1_tag = 'identity:User'
                          AND fused_42.t0_tag = 'identity:Household'
                      ) AS p41
                  ) AS p40
                WHERE
                  p40.t0_tag = 'identity:User'
              ) AS p39
            WHERE
              p39.t1_tag = 'string'
          ) AS p38
        WHERE
          p38.t2_tag = 'identity:Household'
      ) AS p37
    WHERE
      p37.t1_tag = 'string'::text
      AND p37.t1_value = 'read'::text
  ),
  pg_def_43 AS (
    SELECT DISTINCT
      fused_44.t0_tag AS t0_tag,
      fused_44.t0_value AS t0_value,
      fused_44.t1_tag AS t1_tag,
      fused_44.t1_value AS t1_value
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
      ) AS fused_44
    WHERE
      fused_44.t0_tag = 'identity:Task'
      AND fused_44.t1_tag = 'identity:Meeting'
  ),
  pg_def_45 AS (
    SELECT DISTINCT
      p46.t0_tag AS t0_tag,
      p46.t0_value AS t0_value,
      p46.t1_tag AS t1_tag,
      p46.t1_value AS t1_value,
      p46.t2_tag AS t2_tag,
      p46.t2_value AS t2_value
    FROM
      (
        SELECT DISTINCT
          p47.t0_tag AS t0_tag,
          p47.t0_value AS t0_value,
          p47.t1_tag AS t1_tag,
          p47.t1_value AS t1_value,
          p47.t2_tag AS t2_tag,
          p47.t2_value AS t2_value
        FROM
          (
            SELECT DISTINCT
              p48.t0_tag AS t0_tag,
              p48.t0_value AS t0_value,
              p48.t1_tag AS t1_tag,
              p48.t1_value AS t1_value,
              p48.t2_tag AS t2_tag,
              p48.t2_value AS t2_value
            FROM
              (
                SELECT DISTINCT
                  p49.t0_tag AS t0_tag,
                  p49.t0_value AS t0_value,
                  p49.t1_tag AS t1_tag,
                  p49.t1_value AS t1_value,
                  p49.t2_tag AS t2_tag,
                  p49.t2_value AS t2_value
                FROM
                  (
                    SELECT DISTINCT
                      p50.t0_tag AS t0_tag,
                      p50.t0_value AS t0_value,
                      p50.t1_tag AS t1_tag,
                      p50.t1_value AS t1_value,
                      p50.t2_tag AS t2_tag,
                      p50.t2_value AS t2_value
                    FROM
                      (
                        SELECT
                          fused_51.t4_tag AS t0_tag,
                          fused_51.t4_value AS t0_value,
                          'string'::text AS t1_tag,
                          'read'::text COLLATE "C" AS t1_value,
                          fused_51.t2_tag AS t2_tag,
                          fused_51.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              p52.t0_tag AS t0_tag,
                              p52.t0_value AS t0_value,
                              p52.t1_tag AS t1_tag,
                              p52.t1_value AS t1_value,
                              p52.t2_tag AS t2_tag,
                              p52.t2_value AS t2_value,
                              p52.t3_tag AS t3_tag,
                              p52.t3_value AS t3_value,
                              p53.t0_tag AS t4_tag,
                              p53.t0_value AS t4_value,
                              p53.t1_tag AS t5_tag,
                              p53.t1_value AS t5_value,
                              p53.t2_tag AS t6_tag,
                              p53.t2_value AS t6_value
                            FROM
                              (
                                SELECT
                                  fused_54.t0_tag AS t0_tag,
                                  fused_54.t0_value AS t0_value,
                                  fused_54.t1_tag AS t1_tag,
                                  fused_54.t1_value AS t1_value,
                                  fused_54.t0_tag AS t2_tag,
                                  fused_54.t0_value AS t2_value,
                                  fused_54.t1_tag AS t3_tag,
                                  fused_54.t1_value AS t3_value
                                FROM
                                  (
                                    SELECT DISTINCT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value,
                                      d.t1_tag AS t1_tag,
                                      d.t1_value AS t1_value
                                    FROM
                                      pg_def_34 AS d
                                  ) AS fused_54
                              ) AS p52
                              CROSS JOIN LATERAL (
                                SELECT DISTINCT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value,
                                  d.t1_tag AS t1_tag,
                                  d.t1_value AS t1_value,
                                  d.t2_tag AS t2_tag,
                                  d.t2_value AS t2_value
                                FROM
                                  pg_def_36 AS d
                              ) AS p53
                          ) AS fused_51
                        WHERE
                          fused_51.t5_tag = 'string'::text
                          AND fused_51.t5_value = 'read'::text
                          AND fused_51.t3_tag = fused_51.t6_tag
                          AND fused_51.t3_value = fused_51.t6_value
                          AND fused_51.t4_tag = 'identity:User'
                          AND fused_51.t2_tag = 'identity:Meeting'
                          AND fused_51.t3_tag = 'identity:Household'
                      ) AS p50
                  ) AS p49
                WHERE
                  p49.t0_tag = 'identity:User'
              ) AS p48
            WHERE
              p48.t1_tag = 'string'
          ) AS p47
        WHERE
          p47.t2_tag = 'identity:Meeting'
      ) AS p46
    WHERE
      p46.t1_tag = 'string'::text
      AND p46.t1_value = 'read'::text
  ),
  pg_def_55 AS (
    SELECT DISTINCT
      fused_56.t0_tag AS t0_tag,
      fused_56.t0_value AS t0_value,
      fused_56.t1_tag AS t1_tag,
      fused_56.t1_value AS t1_value
    FROM
      (
        SELECT DISTINCT
          'identity:User'::text AS t0_tag,
          s."actor"::text COLLATE "C" AS t0_value,
          'identity:Folder'::text AS t1_tag,
          s."folder"::text COLLATE "C" AS t1_value
        FROM
          "public"."folder_grants" AS s
        WHERE
          s."actor" IS NOT NULL
          AND s."folder" IS NOT NULL
      ) AS fused_56
    WHERE
      fused_56.t0_tag = 'identity:User'
      AND fused_56.t1_tag = 'identity:Folder'
  ),
  pg_def_57 AS (
    SELECT DISTINCT
      p58.t0_tag AS t0_tag,
      p58.t0_value AS t0_value,
      p58.t1_tag AS t1_tag,
      p58.t1_value AS t1_value
    FROM
      (
        SELECT DISTINCT
          'identity:Folder'::text AS t0_tag,
          s."child"::text COLLATE "C" AS t0_value,
          'identity:Folder'::text AS t1_tag,
          s."parent"::text COLLATE "C" AS t1_value
        FROM
          "public"."folder_parents" AS s
        WHERE
          s."child" IS NOT NULL
          AND s."parent" IS NOT NULL
      ) AS p58
    WHERE
      p58.t0_tag = 'identity:Folder'
  ),
  pg_fix_30 AS (
    (
      (
        SELECT
          'typed:6:["has_permission",3]'::text AS member,
          r.t0_tag AS t0_tag,
          NULL::text COLLATE "C" AS t0_value,
          r.t1_tag AS t1_tag,
          NULL::text COLLATE "C" AS t1_value,
          r.t2_tag AS t2_tag,
          NULL::text COLLATE "C" AS t2_value
        FROM
          (
            SELECT DISTINCT
              fused_59.t0_tag AS t0_tag,
              fused_59.t0_value AS t0_value,
              fused_59.t1_tag AS t1_tag,
              fused_59.t1_value AS t1_value,
              fused_59.t2_tag AS t2_tag,
              fused_59.t2_value AS t2_value
            FROM
              (
                SELECT
                  NULL::text AS t0_tag,
                  NULL::jsonb AS t0_value,
                  NULL::text AS t1_tag,
                  NULL::jsonb AS t1_value,
                  NULL::text AS t2_tag,
                  NULL::jsonb AS t2_value
                WHERE
                  FALSE
              ) AS fused_59
            WHERE
              fused_59.t0_tag = 'identity:User'
              AND fused_59.t1_tag = 'string'
              AND fused_59.t1_tag = 'string'::text
              AND fused_59.t1_value = to_jsonb('read'::text::text)
          ) AS r
      )
      UNION
      (
        SELECT
          'typed:6:["has_permission",3]'::text AS member,
          r.t0_tag AS t0_tag,
          r.t0_value AS t0_value,
          r.t1_tag AS t1_tag,
          r.t1_value AS t1_value,
          r.t2_tag AS t2_tag,
          r.t2_value AS t2_value
        FROM
          (
            SELECT DISTINCT
              p60.t0_tag AS t0_tag,
              p60.t0_value AS t0_value,
              p60.t1_tag AS t1_tag,
              p60.t1_value AS t1_value,
              p60.t2_tag AS t2_tag,
              p60.t2_value AS t2_value
            FROM
              (
                SELECT DISTINCT
                  p61.t0_tag AS t0_tag,
                  p61.t0_value AS t0_value,
                  p61.t1_tag AS t1_tag,
                  p61.t1_value AS t1_value,
                  p61.t2_tag AS t2_tag,
                  p61.t2_value AS t2_value
                FROM
                  (
                    SELECT DISTINCT
                      p62.t0_tag AS t0_tag,
                      p62.t0_value AS t0_value,
                      p62.t1_tag AS t1_tag,
                      p62.t1_value AS t1_value,
                      p62.t2_tag AS t2_tag,
                      p62.t2_value AS t2_value
                    FROM
                      (
                        SELECT DISTINCT
                          p63.t0_tag AS t0_tag,
                          p63.t0_value AS t0_value,
                          p63.t1_tag AS t1_tag,
                          p63.t1_value AS t1_value,
                          p63.t2_tag AS t2_tag,
                          p63.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              fused_64.t1_tag AS t0_tag,
                              fused_64.t1_value AS t0_value,
                              'string'::text AS t1_tag,
                              'read'::text COLLATE "C" AS t1_value,
                              fused_64.t0_tag AS t2_tag,
                              fused_64.t0_value AS t2_value
                            FROM
                              (
                                SELECT DISTINCT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value,
                                  d.t1_tag AS t1_tag,
                                  d.t1_value AS t1_value
                                FROM
                                  pg_def_32 AS d
                              ) AS fused_64
                            WHERE
                              fused_64.t1_tag = 'identity:User'
                              AND fused_64.t0_tag = 'identity:Household'
                          ) AS p63
                      ) AS p62
                    WHERE
                      p62.t0_tag = 'identity:User'
                  ) AS p61
                WHERE
                  p61.t1_tag = 'string'
              ) AS p60
            WHERE
              p60.t1_tag = 'string'::text
              AND p60.t1_value = 'read'::text
          ) AS r
      )
      UNION
      (
        SELECT
          'typed:6:["has_permission",3]'::text AS member,
          r.t0_tag AS t0_tag,
          r.t0_value AS t0_value,
          r.t1_tag AS t1_tag,
          r.t1_value AS t1_value,
          r.t2_tag AS t2_tag,
          r.t2_value AS t2_value
        FROM
          (
            SELECT DISTINCT
              p65.t0_tag AS t0_tag,
              p65.t0_value AS t0_value,
              p65.t1_tag AS t1_tag,
              p65.t1_value AS t1_value,
              p65.t2_tag AS t2_tag,
              p65.t2_value AS t2_value
            FROM
              (
                SELECT DISTINCT
                  p66.t0_tag AS t0_tag,
                  p66.t0_value AS t0_value,
                  p66.t1_tag AS t1_tag,
                  p66.t1_value AS t1_value,
                  p66.t2_tag AS t2_tag,
                  p66.t2_value AS t2_value
                FROM
                  (
                    SELECT DISTINCT
                      p67.t0_tag AS t0_tag,
                      p67.t0_value AS t0_value,
                      p67.t1_tag AS t1_tag,
                      p67.t1_value AS t1_value,
                      p67.t2_tag AS t2_tag,
                      p67.t2_value AS t2_value
                    FROM
                      (
                        SELECT DISTINCT
                          p68.t0_tag AS t0_tag,
                          p68.t0_value AS t0_value,
                          p68.t1_tag AS t1_tag,
                          p68.t1_value AS t1_value,
                          p68.t2_tag AS t2_tag,
                          p68.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              fused_69.t4_tag AS t0_tag,
                              fused_69.t4_value AS t0_value,
                              'string'::text AS t1_tag,
                              'read'::text COLLATE "C" AS t1_value,
                              fused_69.t2_tag AS t2_tag,
                              fused_69.t2_value AS t2_value
                            FROM
                              (
                                SELECT
                                  p70.t0_tag AS t0_tag,
                                  p70.t0_value AS t0_value,
                                  p70.t1_tag AS t1_tag,
                                  p70.t1_value AS t1_value,
                                  p70.t2_tag AS t2_tag,
                                  p70.t2_value AS t2_value,
                                  p70.t3_tag AS t3_tag,
                                  p70.t3_value AS t3_value,
                                  p71.t0_tag AS t4_tag,
                                  p71.t0_value AS t4_value,
                                  p71.t1_tag AS t5_tag,
                                  p71.t1_value AS t5_value,
                                  p71.t2_tag AS t6_tag,
                                  p71.t2_value AS t6_value
                                FROM
                                  (
                                    SELECT
                                      fused_72.t0_tag AS t0_tag,
                                      fused_72.t0_value AS t0_value,
                                      fused_72.t1_tag AS t1_tag,
                                      fused_72.t1_value AS t1_value,
                                      fused_72.t0_tag AS t2_tag,
                                      fused_72.t0_value AS t2_value,
                                      fused_72.t1_tag AS t3_tag,
                                      fused_72.t1_value AS t3_value
                                    FROM
                                      (
                                        SELECT DISTINCT
                                          d.t0_tag AS t0_tag,
                                          d.t0_value AS t0_value,
                                          d.t1_tag AS t1_tag,
                                          d.t1_value AS t1_value
                                        FROM
                                          pg_def_34 AS d
                                      ) AS fused_72
                                  ) AS p70
                                  CROSS JOIN LATERAL (
                                    SELECT DISTINCT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value,
                                      d.t1_tag AS t1_tag,
                                      d.t1_value AS t1_value,
                                      d.t2_tag AS t2_tag,
                                      d.t2_value AS t2_value
                                    FROM
                                      pg_def_36 AS d
                                  ) AS p71
                              ) AS fused_69
                            WHERE
                              fused_69.t5_tag = 'string'::text
                              AND fused_69.t5_value = 'read'::text
                              AND fused_69.t3_tag = fused_69.t6_tag
                              AND fused_69.t3_value = fused_69.t6_value
                              AND fused_69.t4_tag = 'identity:User'
                              AND fused_69.t2_tag = 'identity:Meeting'
                              AND fused_69.t3_tag = 'identity:Household'
                          ) AS p68
                      ) AS p67
                    WHERE
                      p67.t0_tag = 'identity:User'
                  ) AS p66
                WHERE
                  p66.t1_tag = 'string'
              ) AS p65
            WHERE
              p65.t1_tag = 'string'::text
              AND p65.t1_value = 'read'::text
          ) AS r
      )
      UNION
      (
        SELECT
          'typed:6:["has_permission",3]'::text AS member,
          r.t0_tag AS t0_tag,
          r.t0_value AS t0_value,
          r.t1_tag AS t1_tag,
          r.t1_value AS t1_value,
          r.t2_tag AS t2_tag,
          r.t2_value AS t2_value
        FROM
          (
            SELECT DISTINCT
              p73.t0_tag AS t0_tag,
              p73.t0_value AS t0_value,
              p73.t1_tag AS t1_tag,
              p73.t1_value AS t1_value,
              p73.t2_tag AS t2_tag,
              p73.t2_value AS t2_value
            FROM
              (
                SELECT DISTINCT
                  p74.t0_tag AS t0_tag,
                  p74.t0_value AS t0_value,
                  p74.t1_tag AS t1_tag,
                  p74.t1_value AS t1_value,
                  p74.t2_tag AS t2_tag,
                  p74.t2_value AS t2_value
                FROM
                  (
                    SELECT DISTINCT
                      p75.t0_tag AS t0_tag,
                      p75.t0_value AS t0_value,
                      p75.t1_tag AS t1_tag,
                      p75.t1_value AS t1_value,
                      p75.t2_tag AS t2_tag,
                      p75.t2_value AS t2_value
                    FROM
                      (
                        SELECT DISTINCT
                          p76.t0_tag AS t0_tag,
                          p76.t0_value AS t0_value,
                          p76.t1_tag AS t1_tag,
                          p76.t1_value AS t1_value,
                          p76.t2_tag AS t2_tag,
                          p76.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              fused_77.t4_tag AS t0_tag,
                              fused_77.t4_value AS t0_value,
                              'string'::text AS t1_tag,
                              'read'::text COLLATE "C" AS t1_value,
                              fused_77.t2_tag AS t2_tag,
                              fused_77.t2_value AS t2_value
                            FROM
                              (
                                SELECT
                                  p78.t0_tag AS t0_tag,
                                  p78.t0_value AS t0_value,
                                  p78.t1_tag AS t1_tag,
                                  p78.t1_value AS t1_value,
                                  p78.t2_tag AS t2_tag,
                                  p78.t2_value AS t2_value,
                                  p78.t3_tag AS t3_tag,
                                  p78.t3_value AS t3_value,
                                  p79.t0_tag AS t4_tag,
                                  p79.t0_value AS t4_value,
                                  p79.t1_tag AS t5_tag,
                                  p79.t1_value AS t5_value,
                                  p79.t2_tag AS t6_tag,
                                  p79.t2_value AS t6_value
                                FROM
                                  (
                                    SELECT
                                      fused_80.t0_tag AS t0_tag,
                                      fused_80.t0_value AS t0_value,
                                      fused_80.t1_tag AS t1_tag,
                                      fused_80.t1_value AS t1_value,
                                      fused_80.t0_tag AS t2_tag,
                                      fused_80.t0_value AS t2_value,
                                      fused_80.t1_tag AS t3_tag,
                                      fused_80.t1_value AS t3_value
                                    FROM
                                      (
                                        SELECT DISTINCT
                                          d.t0_tag AS t0_tag,
                                          d.t0_value AS t0_value,
                                          d.t1_tag AS t1_tag,
                                          d.t1_value AS t1_value
                                        FROM
                                          pg_def_43 AS d
                                      ) AS fused_80
                                  ) AS p78
                                  CROSS JOIN LATERAL (
                                    SELECT DISTINCT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value,
                                      d.t1_tag AS t1_tag,
                                      d.t1_value AS t1_value,
                                      d.t2_tag AS t2_tag,
                                      d.t2_value AS t2_value
                                    FROM
                                      pg_def_45 AS d
                                  ) AS p79
                              ) AS fused_77
                            WHERE
                              fused_77.t5_tag = 'string'::text
                              AND fused_77.t5_value = 'read'::text
                              AND fused_77.t3_tag = fused_77.t6_tag
                              AND fused_77.t3_value = fused_77.t6_value
                              AND fused_77.t4_tag = 'identity:User'
                              AND fused_77.t2_tag = 'identity:Task'
                              AND fused_77.t3_tag = 'identity:Meeting'
                          ) AS p76
                      ) AS p75
                    WHERE
                      p75.t0_tag = 'identity:User'
                  ) AS p74
                WHERE
                  p74.t1_tag = 'string'
              ) AS p73
            WHERE
              p73.t1_tag = 'string'::text
              AND p73.t1_value = 'read'::text
          ) AS r
      )
      UNION
      (
        SELECT
          'typed:6:["has_permission",3]'::text AS member,
          r.t0_tag AS t0_tag,
          r.t0_value AS t0_value,
          r.t1_tag AS t1_tag,
          r.t1_value AS t1_value,
          r.t2_tag AS t2_tag,
          r.t2_value AS t2_value
        FROM
          (
            SELECT DISTINCT
              p81.t0_tag AS t0_tag,
              p81.t0_value AS t0_value,
              p81.t1_tag AS t1_tag,
              p81.t1_value AS t1_value,
              p81.t2_tag AS t2_tag,
              p81.t2_value AS t2_value
            FROM
              (
                SELECT DISTINCT
                  p82.t0_tag AS t0_tag,
                  p82.t0_value AS t0_value,
                  p82.t1_tag AS t1_tag,
                  p82.t1_value AS t1_value,
                  p82.t2_tag AS t2_tag,
                  p82.t2_value AS t2_value
                FROM
                  (
                    SELECT DISTINCT
                      p83.t0_tag AS t0_tag,
                      p83.t0_value AS t0_value,
                      p83.t1_tag AS t1_tag,
                      p83.t1_value AS t1_value,
                      p83.t2_tag AS t2_tag,
                      p83.t2_value AS t2_value
                    FROM
                      (
                        SELECT DISTINCT
                          p84.t0_tag AS t0_tag,
                          p84.t0_value AS t0_value,
                          p84.t1_tag AS t1_tag,
                          p84.t1_value AS t1_value,
                          p84.t2_tag AS t2_tag,
                          p84.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              fused_85.t0_tag AS t0_tag,
                              fused_85.t0_value AS t0_value,
                              'string'::text AS t1_tag,
                              'read'::text COLLATE "C" AS t1_value,
                              fused_85.t1_tag AS t2_tag,
                              fused_85.t1_value AS t2_value
                            FROM
                              (
                                SELECT DISTINCT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value,
                                  d.t1_tag AS t1_tag,
                                  d.t1_value AS t1_value
                                FROM
                                  pg_def_55 AS d
                              ) AS fused_85
                            WHERE
                              fused_85.t0_tag = 'identity:User'
                              AND fused_85.t1_tag = 'identity:Folder'
                          ) AS p84
                      ) AS p83
                    WHERE
                      p83.t0_tag = 'identity:User'
                  ) AS p82
                WHERE
                  p82.t1_tag = 'string'
              ) AS p81
            WHERE
              p81.t1_tag = 'string'::text
              AND p81.t1_value = 'read'::text
          ) AS r
      )
    )
    UNION
    SELECT
      next.*
    FROM
      pg_fix_30 AS w
      CROSS JOIN LATERAL (
        (
          SELECT
            'typed:6:["has_permission",3]'::text AS member,
            r.t0_tag AS t0_tag,
            r.t0_value AS t0_value,
            r.t1_tag AS t1_tag,
            r.t1_value AS t1_value,
            r.t2_tag AS t2_tag,
            r.t2_value AS t2_value
          FROM
            (
              SELECT DISTINCT
                p86.t0_tag AS t0_tag,
                p86.t0_value AS t0_value,
                p86.t1_tag AS t1_tag,
                p86.t1_value AS t1_value,
                p86.t2_tag AS t2_tag,
                p86.t2_value AS t2_value
              FROM
                (
                  SELECT DISTINCT
                    p87.t0_tag AS t0_tag,
                    p87.t0_value AS t0_value,
                    p87.t1_tag AS t1_tag,
                    p87.t1_value AS t1_value,
                    p87.t2_tag AS t2_tag,
                    p87.t2_value AS t2_value
                  FROM
                    (
                      SELECT DISTINCT
                        p88.t0_tag AS t0_tag,
                        p88.t0_value AS t0_value,
                        p88.t1_tag AS t1_tag,
                        p88.t1_value AS t1_value,
                        p88.t2_tag AS t2_tag,
                        p88.t2_value AS t2_value
                      FROM
                        (
                          SELECT DISTINCT
                            p89.t0_tag AS t0_tag,
                            p89.t0_value AS t0_value,
                            p89.t1_tag AS t1_tag,
                            p89.t1_value AS t1_value,
                            p89.t2_tag AS t2_tag,
                            p89.t2_value AS t2_value
                          FROM
                            (
                              SELECT
                                p90.t7_tag AS t0_tag,
                                p90.t7_value AS t0_value,
                                'string'::text AS t1_tag,
                                'read'::text COLLATE "C" AS t1_value,
                                p90.t2_tag AS t2_tag,
                                p90.t2_value AS t2_value
                              FROM
                                (
                                  SELECT
                                    p91.t0_tag AS t0_tag,
                                    p91.t0_value AS t0_value,
                                    p91.t1_tag AS t1_tag,
                                    p91.t1_value AS t1_value,
                                    p91.t2_tag AS t2_tag,
                                    p91.t2_value AS t2_value,
                                    p91.t3_tag AS t3_tag,
                                    p91.t3_value AS t3_value,
                                    p91.t4_tag AS t4_tag,
                                    p91.t4_value AS t4_value,
                                    p91.t5_tag AS t5_tag,
                                    p91.t5_value AS t5_value,
                                    p91.t6_tag AS t6_tag,
                                    p91.t6_value AS t6_value,
                                    p91.t7_tag AS t7_tag,
                                    p91.t7_value AS t7_value
                                  FROM
                                    (
                                      SELECT
                                        p92.t0_tag AS t0_tag,
                                        p92.t0_value AS t0_value,
                                        p92.t1_tag AS t1_tag,
                                        p92.t1_value AS t1_value,
                                        p92.t2_tag AS t2_tag,
                                        p92.t2_value AS t2_value,
                                        p92.t3_tag AS t3_tag,
                                        p92.t3_value AS t3_value,
                                        p92.t4_tag AS t4_tag,
                                        p92.t4_value AS t4_value,
                                        p92.t5_tag AS t5_tag,
                                        p92.t5_value AS t5_value,
                                        p92.t6_tag AS t6_tag,
                                        p92.t6_value AS t6_value,
                                        p92.t7_tag AS t7_tag,
                                        p92.t7_value AS t7_value
                                      FROM
                                        (
                                          SELECT
                                            p93.t0_tag AS t0_tag,
                                            p93.t0_value AS t0_value,
                                            p93.t1_tag AS t1_tag,
                                            p93.t1_value AS t1_value,
                                            p93.t2_tag AS t2_tag,
                                            p93.t2_value AS t2_value,
                                            p93.t3_tag AS t3_tag,
                                            p93.t3_value AS t3_value,
                                            p93.t4_tag AS t4_tag,
                                            p93.t4_value AS t4_value,
                                            p93.t5_tag AS t5_tag,
                                            p93.t5_value AS t5_value,
                                            p93.t6_tag AS t6_tag,
                                            p93.t6_value AS t6_value,
                                            p93.t7_tag AS t7_tag,
                                            p93.t7_value AS t7_value
                                          FROM
                                            (
                                              SELECT
                                                p94.t0_tag AS t0_tag,
                                                p94.t0_value AS t0_value,
                                                p94.t1_tag AS t1_tag,
                                                p94.t1_value AS t1_value,
                                                p94.t2_tag AS t2_tag,
                                                p94.t2_value AS t2_value,
                                                p94.t3_tag AS t3_tag,
                                                p94.t3_value AS t3_value,
                                                p94.t4_tag AS t4_tag,
                                                p94.t4_value AS t4_value,
                                                p94.t5_tag AS t5_tag,
                                                p94.t5_value AS t5_value,
                                                p94.t6_tag AS t6_tag,
                                                p94.t6_value AS t6_value,
                                                p94.t7_tag AS t7_tag,
                                                p94.t7_value AS t7_value
                                              FROM
                                                (
                                                  SELECT
                                                    p95.t0_tag AS t0_tag,
                                                    p95.t0_value AS t0_value,
                                                    p95.t1_tag AS t1_tag,
                                                    p95.t1_value AS t1_value,
                                                    p95.t2_tag AS t2_tag,
                                                    p95.t2_value AS t2_value,
                                                    p95.t3_tag AS t3_tag,
                                                    p95.t3_value AS t3_value,
                                                    p95.t4_tag AS t4_tag,
                                                    p95.t4_value AS t4_value,
                                                    p95.t5_tag AS t5_tag,
                                                    p95.t5_value AS t5_value,
                                                    p95.t6_tag AS t6_tag,
                                                    p95.t6_value AS t6_value,
                                                    p95.t4_tag AS t7_tag,
                                                    p95.t4_value AS t7_value
                                                  FROM
                                                    (
                                                      SELECT
                                                        p96.t0_tag AS t0_tag,
                                                        p96.t0_value AS t0_value,
                                                        p96.t1_tag AS t1_tag,
                                                        p96.t1_value AS t1_value,
                                                        p96.t2_tag AS t2_tag,
                                                        p96.t2_value AS t2_value,
                                                        p96.t3_tag AS t3_tag,
                                                        p96.t3_value AS t3_value,
                                                        p97.t0_tag AS t4_tag,
                                                        p97.t0_value AS t4_value,
                                                        p97.t1_tag AS t5_tag,
                                                        p97.t1_value AS t5_value,
                                                        p97.t2_tag AS t6_tag,
                                                        p97.t2_value AS t6_value
                                                      FROM
                                                        (
                                                          SELECT
                                                            p98.t0_tag AS t0_tag,
                                                            p98.t0_value AS t0_value,
                                                            p98.t1_tag AS t1_tag,
                                                            p98.t1_value AS t1_value,
                                                            p98.t2_tag AS t2_tag,
                                                            p98.t2_value AS t2_value,
                                                            p98.t1_tag AS t3_tag,
                                                            p98.t1_value AS t3_value
                                                          FROM
                                                            (
                                                              SELECT
                                                                p99.t0_tag AS t0_tag,
                                                                p99.t0_value AS t0_value,
                                                                p99.t1_tag AS t1_tag,
                                                                p99.t1_value AS t1_value,
                                                                p99.t0_tag AS t2_tag,
                                                                p99.t0_value AS t2_value
                                                              FROM
                                                                (
                                                                  SELECT DISTINCT
                                                                    d.t0_tag AS t0_tag,
                                                                    d.t0_value AS t0_value,
                                                                    d.t1_tag AS t1_tag,
                                                                    d.t1_value AS t1_value
                                                                  FROM
                                                                    pg_def_57 AS d
                                                                ) AS p99
                                                            ) AS p98
                                                        ) AS p96
                                                        CROSS JOIN LATERAL (
                                                          SELECT DISTINCT
                                                            w.t0_tag AS t0_tag,
                                                            w.t0_value AS t0_value,
                                                            w.t1_tag AS t1_tag,
                                                            w.t1_value AS t1_value,
                                                            w.t2_tag AS t2_tag,
                                                            w.t2_value AS t2_value
                                                          WHERE
                                                            w.member = 'typed:6:["has_permission",3]'
                                                        ) AS p97
                                                    ) AS p95
                                                ) AS p94
                                              WHERE
                                                p94.t5_tag = 'string'::text
                                                AND p94.t5_value = 'read'::text
                                            ) AS p93
                                          WHERE
                                            p93.t3_tag = p93.t6_tag
                                            AND p93.t3_value = p93.t6_value
                                        ) AS p92
                                      WHERE
                                        p92.t7_tag = 'identity:User'
                                    ) AS p91
                                  WHERE
                                    p91.t2_tag = 'identity:Folder'
                                ) AS p90
                            ) AS p89
                        ) AS p88
                      WHERE
                        p88.t0_tag = 'identity:User'
                    ) AS p87
                  WHERE
                    p87.t1_tag = 'string'
                ) AS p86
              WHERE
                p86.t1_tag = 'string'::text
                AND p86.t1_value = 'read'::text
            ) AS r
        )
      ) AS next
  ),
  pg_member_31 AS (
    SELECT
      f.t0_tag AS t0_tag,
      f.t0_value AS t0_value,
      f.t1_tag AS t1_tag,
      f.t1_value AS t1_value,
      f.t2_tag AS t2_tag,
      f.t2_value AS t2_value
    FROM
      pg_fix_30 AS f
    WHERE
      f.member = 'typed:6:["has_permission",3]'
  ),
  pg_def_19 AS (
    SELECT
      fused_20.t0_tag AS t0_tag,
      fused_20.t0_value AS t0_value,
      fused_20.t1_tag AS t1_tag,
      fused_20.t1_value AS t1_value,
      fused_20.t2_tag AS t2_tag,
      fused_20.t2_value AS t2_value
    FROM
      (
        (
          SELECT
            fused_21.t0_tag AS t0_tag,
            fused_21.t0_value AS t0_value,
            'string'::text AS t1_tag,
            'read'::text COLLATE "C" AS t1_value,
            fused_21.t1_tag AS t2_tag,
            fused_21.t1_value AS t2_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value,
                d.t1_tag AS t1_tag,
                d.t1_value AS t1_value
              FROM
                pg_def_22 AS d
            ) AS fused_21
          WHERE
            fused_21.t0_tag = 'identity:User'
            AND fused_21.t1_tag = 'identity:Folder'
        )
        UNION ALL
        (
          SELECT
            fused_24.t4_tag AS t0_tag,
            fused_24.t4_value AS t0_value,
            'string'::text AS t1_tag,
            'read'::text COLLATE "C" AS t1_value,
            fused_24.t2_tag AS t2_tag,
            fused_24.t2_value AS t2_value
          FROM
            (
              SELECT
                p25.t0_tag AS t0_tag,
                p25.t0_value AS t0_value,
                p25.t1_tag AS t1_tag,
                p25.t1_value AS t1_value,
                p25.t2_tag AS t2_tag,
                p25.t2_value AS t2_value,
                p25.t3_tag AS t3_tag,
                p25.t3_value AS t3_value,
                p26.t0_tag AS t4_tag,
                p26.t0_value AS t4_value,
                p26.t1_tag AS t5_tag,
                p26.t1_value AS t5_value,
                p26.t2_tag AS t6_tag,
                p26.t2_value AS t6_value
              FROM
                (
                  SELECT
                    fused_27.t0_tag AS t0_tag,
                    fused_27.t0_value AS t0_value,
                    fused_27.t1_tag AS t1_tag,
                    fused_27.t1_value AS t1_value,
                    fused_27.t0_tag AS t2_tag,
                    fused_27.t0_value AS t2_value,
                    fused_27.t1_tag AS t3_tag,
                    fused_27.t1_value AS t3_value
                  FROM
                    (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_28 AS d
                    ) AS fused_27
                ) AS p25
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value,
                    d.t2_tag AS t2_tag,
                    d.t2_value AS t2_value
                  FROM
                    pg_member_31 AS d
                ) AS p26
            ) AS fused_24
          WHERE
            fused_24.t5_tag = 'string'::text
            AND fused_24.t5_value = 'read'::text
            AND fused_24.t3_tag = fused_24.t6_tag
            AND fused_24.t3_value = fused_24.t6_value
            AND fused_24.t4_tag = 'identity:User'
            AND fused_24.t2_tag = 'identity:Folder'
        )
      ) AS fused_20
    WHERE
      fused_20.t0_tag = 'identity:User'
      AND fused_20.t1_tag = 'string'
      AND fused_20.t2_tag = 'identity:Folder'
      AND fused_20.t0_tag = 'identity:User'::text
      AND fused_20.t0_value = $1::text
      AND fused_20.t1_tag = 'string'::text
      AND fused_20.t1_value = $2::text
      AND fused_20.t2_tag = 'identity:Folder'::text
      AND fused_20.t2_value = $3::text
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
                  p14.t2_tag = 'identity:Folder'
              ) AS p13
            WHERE
              p13.t0_tag = 'identity:User'::text
              AND p13.t0_value = $1::text
          ) AS p12
        WHERE
          p12.t1_tag = 'string'::text
          AND p12.t1_value = $2::text
      ) AS p11
    WHERE
      p11.t2_tag = 'identity:Folder'::text
      AND p11.t2_value = $3::text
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
                  p5.t2_tag = 'identity:Folder'
              ) AS p4
            WHERE
              p4.t0_tag = 'identity:User'::text
              AND p4.t0_value = $1::text
          ) AS p3
        WHERE
          p3.t1_tag = 'string'::text
          AND p3.t1_value = $2::text
      ) AS p2
    WHERE
      p2.t2_tag = 'identity:Folder'::text
      AND p2.t2_value = $3::text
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
      AND fused_0.t0_value = $1::text
      AND fused_0.t1_tag = 'string'::text
      AND fused_0.t1_value = $2::text
      AND fused_0.t2_tag = 'identity:Folder'::text
      AND fused_0.t2_value = $3::text
  ) AS result
-- Parameters: ["bob","read","grandchild"]
