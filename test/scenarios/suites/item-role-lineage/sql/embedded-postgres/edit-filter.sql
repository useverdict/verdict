SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY
-- Parameters: []

SAVEPOINT verdict_filter_chunk
-- Parameters: []

WITH RECURSIVE
  pg_def_6 AS (
    SELECT DISTINCT
      'identity:Item'::text AS t0_tag,
      incoming.v0 AS t0_value
    FROM
      unnest($1::uuid[]) AS incoming (v0)
  ),
  pg_def_28 AS (
    SELECT DISTINCT
      'identity:Organization'::text AS t0_tag,
      incoming.v0 AS t0_value
    FROM
      unnest($2::uuid[]) AS incoming (v0)
  ),
  pg_def_29 AS (
    SELECT
      p30.t0_tag AS t0_tag,
      p30.t0_value AS t0_value
    FROM
      (
        SELECT DISTINCT
          'identity:User'::text AS t0_tag,
          s."user_id" AS t0_value
        FROM
          "public"."active_users" AS s
        WHERE
          s."user_id" IS NOT NULL
      ) AS p30
    WHERE
      p30.t0_tag = 'identity:User'::text
      AND p30.t0_value = $3::uuid
  ),
  pg_def_34 AS (
    SELECT
      'identity:Organization'::text AS t0_tag,
      incoming.v0 AS t0_value
    FROM
      unnest($2::uuid[]) AS incoming (v0)
  ),
  pg_def_31 AS (
    SELECT
      p32.t0_tag AS t0_tag,
      p32.t0_value AS t0_value,
      p32.t1_tag AS t1_tag,
      p32.t1_value AS t1_value
    FROM
      (
        SELECT DISTINCT
          'identity:Item'::text AS t0_tag,
          s."id" AS t0_value,
          'identity:Organization'::text AS t1_tag,
          s."organization_id" AS t1_value
        FROM
          "public"."items" AS s
        WHERE
          s."id" IS NOT NULL
          AND s."organization_id" IS NOT NULL
      ) AS p32
    WHERE
      EXISTS (
        SELECT
          p33.t0_tag AS t0_tag,
          p33.t0_value AS t0_value
        FROM
          (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value
            FROM
              pg_def_34 AS d
          ) AS p33
        WHERE
          p33.t0_tag = p32.t1_tag
          AND p33.t0_value = p32.t1_value
      )
  ),
  pg_def_43 AS (
    SELECT DISTINCT
      'identity:Item'::text AS t0_tag,
      s."descendant_id" AS t0_value,
      'identity:Item'::text AS t1_tag,
      s."ancestor_id" AS t1_value
    FROM
      "public"."item_lineage" AS s
    WHERE
      s."descendant_id" IS NOT NULL
      AND s."ancestor_id" IS NOT NULL
  ),
  pg_def_50 AS (
    SELECT
      p51.t0_tag AS t0_tag,
      p51.t0_value AS t0_value,
      p51.t1_tag AS t1_tag,
      p51.t1_value AS t1_value,
      p51.t2_tag AS t2_tag,
      p51.t2_value AS t2_value
    FROM
      (
        SELECT DISTINCT
          'identity:User'::text AS t0_tag,
          s."user_id" AS t0_value,
          'string'::text AS t1_tag,
          s."role"::text COLLATE "C" AS t1_value,
          'identity:Item'::text AS t2_tag,
          s."item_id" AS t2_value
        FROM
          "public"."item_shares" AS s
        WHERE
          s."user_id" IS NOT NULL
          AND s."role" IS NOT NULL
          AND s."item_id" IS NOT NULL
      ) AS p51
    WHERE
      p51.t0_tag = 'identity:User'::text
      AND p51.t0_value = $3::uuid
  ),
  pg_def_52 AS (
    SELECT
      t0_tag,
      t0_value
    FROM
      (
        VALUES
          ('string'::text, 'viewer'::text COLLATE "C"),
          ('string'::text, 'editor'::text)
      ) AS literals (t0_tag, t0_value)
  ),
  pg_def_63 AS (
    SELECT DISTINCT
      'identity:Item'::text AS t0_tag,
      s."item_id" AS t0_value,
      'string'::text AS t1_tag,
      s."role"::text COLLATE "C" AS t1_value,
      'identity:Team'::text AS t2_tag,
      s."team_id" AS t2_value
    FROM
      "public"."team_shares" AS s
    WHERE
      s."item_id" IS NOT NULL
      AND s."role" IS NOT NULL
      AND s."team_id" IS NOT NULL
  ),
  pg_def_64 AS (
    SELECT
      p65.t0_tag AS t0_tag,
      p65.t0_value AS t0_value,
      p65.t1_tag AS t1_tag,
      p65.t1_value AS t1_value,
      p65.t2_tag AS t2_tag,
      p65.t2_value AS t2_value
    FROM
      (
        SELECT DISTINCT
          'identity:User'::text AS t0_tag,
          s."user_id" AS t0_value,
          'string'::text AS t1_tag,
          s."role"::text COLLATE "C" AS t1_value,
          'identity:Team'::text AS t2_tag,
          s."team_id" AS t2_value
        FROM
          "public"."team_roles" AS s
        WHERE
          s."user_id" IS NOT NULL
          AND s."role" IS NOT NULL
          AND s."team_id" IS NOT NULL
      ) AS p65
    WHERE
      p65.t0_tag = 'identity:User'::text
      AND p65.t0_value = $3::uuid
  ),
  pg_def_66 AS (
    SELECT
      t0_tag,
      t0_value
    FROM
      (
        VALUES
          ('string'::text, 'member'::text COLLATE "C"),
          ('string'::text, 'lead'::text)
      ) AS literals (t0_tag, t0_value)
  ),
  pg_def_77 AS (
    SELECT DISTINCT
      'identity:Item'::text AS t0_tag,
      s."item_id" AS t0_value,
      'string'::text AS t1_tag,
      s."role"::text COLLATE "C" AS t1_value,
      'identity:Group'::text AS t2_tag,
      s."group_id" AS t2_value
    FROM
      "public"."group_shares" AS s
    WHERE
      s."item_id" IS NOT NULL
      AND s."role" IS NOT NULL
      AND s."group_id" IS NOT NULL
  ),
  pg_def_78 AS (
    SELECT DISTINCT
      'identity:Profile'::text AS t0_tag,
      s."profile_id" AS t0_value,
      'identity:Group'::text AS t1_tag,
      s."group_id" AS t1_value
    FROM
      "public"."group_profiles" AS s
    WHERE
      s."profile_id" IS NOT NULL
      AND s."group_id" IS NOT NULL
  ),
  pg_def_79 AS (
    SELECT
      p80.t0_tag AS t0_tag,
      p80.t0_value AS t0_value,
      p80.t1_tag AS t1_tag,
      p80.t1_value AS t1_value
    FROM
      (
        SELECT DISTINCT
          'identity:User'::text AS t0_tag,
          s."user_id" AS t0_value,
          'identity:Profile'::text AS t1_tag,
          s."profile_id" AS t1_value
        FROM
          "public"."linked_profiles" AS s
        WHERE
          s."user_id" IS NOT NULL
          AND s."profile_id" IS NOT NULL
      ) AS p80
    WHERE
      p80.t0_tag = 'identity:User'::text
      AND p80.t0_value = $3::uuid
  ),
  pg_def_88 AS (
    SELECT DISTINCT
      'identity:Item'::text AS t0_tag,
      s."item_id" AS t0_value,
      'identity:Team'::text AS t1_tag,
      s."team_id" AS t1_value
    FROM
      "public"."team_root_folders" AS s
    WHERE
      s."item_id" IS NOT NULL
      AND s."team_id" IS NOT NULL
  ),
  pg_def_89 AS (
    SELECT
      t0_tag,
      t0_value
    FROM
      (
        VALUES
          ('string'::text, 'lead'::text COLLATE "C"),
          ('string'::text, 'owner'::text)
      ) AS literals (t0_tag, t0_value)
  ),
  pg_def_98 AS (
    SELECT
      p99.t0_tag AS t0_tag,
      p99.t0_value AS t0_value,
      p99.t1_tag AS t1_tag,
      p99.t1_value AS t1_value
    FROM
      (
        SELECT DISTINCT
          'identity:Item'::text AS t0_tag,
          s."item_id" AS t0_value,
          'identity:User'::text AS t1_tag,
          s."user_id" AS t1_value
        FROM
          "public"."personal_root_folders" AS s
        WHERE
          s."item_id" IS NOT NULL
          AND s."user_id" IS NOT NULL
      ) AS p99
    WHERE
      p99.t1_tag = 'identity:User'::text
      AND p99.t1_value = $3::uuid
  ),
  pg_def_101 AS (
    SELECT
      p102.t0_tag AS t0_tag,
      p102.t0_value AS t0_value,
      p102.t1_tag AS t1_tag,
      p102.t1_value AS t1_value
    FROM
      (
        SELECT DISTINCT
          'identity:Item'::text AS t0_tag,
          s."item_id" AS t0_value,
          'identity:User'::text AS t1_tag,
          s."user_id" AS t1_value
        FROM
          "public"."archive_root_folders" AS s
        WHERE
          s."item_id" IS NOT NULL
          AND s."user_id" IS NOT NULL
      ) AS p102
    WHERE
      p102.t1_tag = 'identity:User'::text
      AND p102.t1_value = $3::uuid
  ),
  pg_def_110 AS (
    SELECT
      p111.t0_tag AS t0_tag,
      p111.t0_value AS t0_value,
      p111.t1_tag AS t1_tag,
      p111.t1_value AS t1_value,
      p111.t2_tag AS t2_tag,
      p111.t2_value AS t2_value
    FROM
      (
        SELECT DISTINCT
          'identity:Item'::text AS t0_tag,
          s."item_id" AS t0_value,
          'string'::text AS t1_tag,
          s."module"::text COLLATE "C" AS t1_value,
          'identity:Organization'::text AS t2_tag,
          s."organization_id" AS t2_value
        FROM
          "public"."module_root_folders" AS s
        WHERE
          s."item_id" IS NOT NULL
          AND s."module" IS NOT NULL
          AND s."organization_id" IS NOT NULL
      ) AS p111
    WHERE
      EXISTS (
        SELECT
          p112.t0_tag AS t0_tag,
          p112.t0_value AS t0_value
        FROM
          (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value
            FROM
              pg_def_34 AS d
          ) AS p112
        WHERE
          p112.t0_tag = p111.t2_tag
          AND p112.t0_value = p111.t2_value
      )
  ),
  pg_def_120 AS (
    SELECT
      p121.t0_tag AS t0_tag,
      p121.t0_value AS t0_value,
      p121.t1_tag AS t1_tag,
      p121.t1_value AS t1_value,
      p121.t2_tag AS t2_tag,
      p121.t2_value AS t2_value
    FROM
      (
        SELECT
          p122.t0_tag AS t0_tag,
          p122.t0_value AS t0_value,
          p122.t1_tag AS t1_tag,
          p122.t1_value AS t1_value,
          p122.t2_tag AS t2_tag,
          p122.t2_value AS t2_value
        FROM
          (
            SELECT DISTINCT
              'identity:User'::text AS t0_tag,
              s."user_id" AS t0_value,
              'string'::text AS t1_tag,
              s."role"::text COLLATE "C" AS t1_value,
              'identity:Organization'::text AS t2_tag,
              s."organization_id" AS t2_value
            FROM
              "public"."organization_roles" AS s
            WHERE
              s."user_id" IS NOT NULL
              AND s."role" IS NOT NULL
              AND s."organization_id" IS NOT NULL
          ) AS p122
        WHERE
          EXISTS (
            SELECT
              p123.t0_tag AS t0_tag,
              p123.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_34 AS d
              ) AS p123
            WHERE
              p123.t0_tag = p122.t2_tag
              AND p123.t0_value = p122.t2_value
          )
      ) AS p121
    WHERE
      p121.t0_tag = 'identity:User'::text
      AND p121.t0_value = $3::uuid
  ),
  pg_def_124 AS (
    SELECT
      t0_tag,
      t0_value
    FROM
      (
        VALUES
          ('string'::text, 'staff'::text COLLATE "C"),
          ('string'::text, 'admin'::text)
      ) AS literals (t0_tag, t0_value)
  ),
  pg_def_113 AS (
    SELECT
      p114.t0_tag AS t0_tag,
      p114.t0_value AS t0_value,
      p114.t1_tag AS t1_tag,
      p114.t1_value AS t1_value
    FROM
      (
        SELECT
          p115.t0_tag AS t0_tag,
          p115.t0_value AS t0_value,
          p115.t1_tag AS t1_tag,
          p115.t1_value AS t1_value
        FROM
          (
            SELECT
              fused_116.t3_tag AS t0_tag,
              fused_116.t3_value AS t0_value,
              fused_116.t5_tag AS t1_tag,
              fused_116.t5_value AS t1_value
            FROM
              (
                SELECT
                  p117.t0_tag AS t0_tag,
                  p117.t0_value AS t0_value,
                  p117.t1_tag AS t1_tag,
                  p117.t1_value AS t1_value,
                  p117.t2_tag AS t2_tag,
                  p117.t2_value AS t2_value,
                  p117.t3_tag AS t3_tag,
                  p117.t3_value AS t3_value,
                  p117.t4_tag AS t4_tag,
                  p117.t4_value AS t4_value,
                  p117.t5_tag AS t5_tag,
                  p117.t5_value AS t5_value,
                  p118.t0_tag AS t6_tag,
                  p118.t0_value AS t6_value
                FROM
                  (
                    SELECT
                      fused_119.t0_tag AS t0_tag,
                      fused_119.t0_value AS t0_value,
                      fused_119.t1_tag AS t1_tag,
                      fused_119.t1_value AS t1_value,
                      fused_119.t2_tag AS t2_tag,
                      fused_119.t2_value AS t2_value,
                      fused_119.t0_tag AS t3_tag,
                      fused_119.t0_value AS t3_value,
                      fused_119.t1_tag AS t4_tag,
                      fused_119.t1_value AS t4_value,
                      fused_119.t2_tag AS t5_tag,
                      fused_119.t2_value AS t5_value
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
                          pg_def_120 AS d
                      ) AS fused_119
                  ) AS p117
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_124 AS d
                  ) AS p118
              ) AS fused_116
            WHERE
              fused_116.t4_tag = fused_116.t6_tag
              AND fused_116.t4_value = fused_116.t6_value
          ) AS p115
        WHERE
          EXISTS (
            SELECT
              p125.t0_tag AS t0_tag,
              p125.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_34 AS d
              ) AS p125
            WHERE
              p125.t0_tag = p115.t1_tag
              AND p125.t0_value = p115.t1_value
          )
      ) AS p114
    WHERE
      p114.t0_tag = 'identity:User'::text
      AND p114.t0_value = $3::uuid
  ),
  pg_def_143 AS (
    SELECT
      t0_tag,
      t0_value
    FROM
      (
        VALUES
          ('string'::text, 'projects'::text COLLATE "C"),
          ('string'::text, 'notes'::text),
          ('string'::text, 'archives'::text)
      ) AS literals (t0_tag, t0_value)
  ),
  pg_def_151 AS (
    SELECT
      p152.t0_tag AS t0_tag,
      p152.t0_value AS t0_value,
      p152.t1_tag AS t1_tag,
      p152.t1_value AS t1_value
    FROM
      (
        SELECT
          p153.t0_tag AS t0_tag,
          p153.t0_value AS t0_value,
          p153.t1_tag AS t1_tag,
          p153.t1_value AS t1_value
        FROM
          (
            SELECT
              fused_154.t0_tag AS t0_tag,
              fused_154.t0_value AS t0_value,
              fused_154.t2_tag AS t1_tag,
              fused_154.t2_value AS t1_value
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
                  pg_def_120 AS d
              ) AS fused_154
          ) AS p153
        WHERE
          EXISTS (
            SELECT
              p155.t0_tag AS t0_tag,
              p155.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_34 AS d
              ) AS p155
            WHERE
              p155.t0_tag = p153.t1_tag
              AND p155.t0_value = p153.t1_value
          )
      ) AS p152
    WHERE
      p152.t0_tag = 'identity:User'::text
      AND p152.t0_value = $3::uuid
  ),
  pg_def_163 AS (
    SELECT
      p164.t0_tag AS t0_tag,
      p164.t0_value AS t0_value,
      p164.t1_tag AS t1_tag,
      p164.t1_value AS t1_value
    FROM
      (
        SELECT DISTINCT
          'identity:Item'::text AS t0_tag,
          s."item_id" AS t0_value,
          'identity:Organization'::text AS t1_tag,
          s."organization_id" AS t1_value
        FROM
          "public"."organization_system_folders" AS s
        WHERE
          s."item_id" IS NOT NULL
          AND s."organization_id" IS NOT NULL
      ) AS p164
    WHERE
      EXISTS (
        SELECT
          p165.t0_tag AS t0_tag,
          p165.t0_value AS t0_value
        FROM
          (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value
            FROM
              pg_def_34 AS d
          ) AS p165
        WHERE
          p165.t0_tag = p164.t1_tag
          AND p165.t0_value = p164.t1_value
      )
  ),
  pg_def_44 AS (
    SELECT
      p45.t0_tag AS t0_tag,
      p45.t0_value AS t0_value,
      p45.t1_tag AS t1_tag,
      p45.t1_value AS t1_value,
      p45.t2_tag AS t2_tag,
      p45.t2_value AS t2_value
    FROM
      (
        (
          SELECT
            fused_46.t3_tag AS t0_tag,
            fused_46.t3_value AS t0_value,
            fused_46.t4_tag AS t1_tag,
            fused_46.t4_value AS t1_value,
            fused_46.t5_tag AS t2_tag,
            fused_46.t5_value AS t2_value
          FROM
            (
              SELECT
                p47.t0_tag AS t0_tag,
                p47.t0_value AS t0_value,
                p47.t1_tag AS t1_tag,
                p47.t1_value AS t1_value,
                p47.t2_tag AS t2_tag,
                p47.t2_value AS t2_value,
                p47.t3_tag AS t3_tag,
                p47.t3_value AS t3_value,
                p47.t4_tag AS t4_tag,
                p47.t4_value AS t4_value,
                p47.t5_tag AS t5_tag,
                p47.t5_value AS t5_value,
                p48.t0_tag AS t6_tag,
                p48.t0_value AS t6_value
              FROM
                (
                  SELECT
                    fused_49.t0_tag AS t0_tag,
                    fused_49.t0_value AS t0_value,
                    fused_49.t1_tag AS t1_tag,
                    fused_49.t1_value AS t1_value,
                    fused_49.t2_tag AS t2_tag,
                    fused_49.t2_value AS t2_value,
                    fused_49.t0_tag AS t3_tag,
                    fused_49.t0_value AS t3_value,
                    fused_49.t1_tag AS t4_tag,
                    fused_49.t1_value AS t4_value,
                    fused_49.t2_tag AS t5_tag,
                    fused_49.t2_value AS t5_value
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
                        pg_def_50 AS d
                    ) AS fused_49
                ) AS p47
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_52 AS d
                ) AS p48
            ) AS fused_46
          WHERE
            fused_46.t4_tag = fused_46.t6_tag
            AND fused_46.t4_value = fused_46.t6_value
        )
        UNION ALL
        (
          SELECT
            fused_53.t10_tag AS t0_tag,
            fused_53.t10_value AS t0_value,
            fused_53.t4_tag AS t1_tag,
            fused_53.t4_value AS t1_value,
            fused_53.t3_tag AS t2_tag,
            fused_53.t3_value AS t2_value
          FROM
            (
              SELECT
                p54.t0_tag AS t0_tag,
                p54.t0_value AS t0_value,
                p54.t1_tag AS t1_tag,
                p54.t1_value AS t1_value,
                p54.t2_tag AS t2_tag,
                p54.t2_value AS t2_value,
                p54.t3_tag AS t3_tag,
                p54.t3_value AS t3_value,
                p54.t4_tag AS t4_tag,
                p54.t4_value AS t4_value,
                p54.t5_tag AS t5_tag,
                p54.t5_value AS t5_value,
                p54.t6_tag AS t6_tag,
                p54.t6_value AS t6_value,
                p54.t7_tag AS t7_tag,
                p54.t7_value AS t7_value,
                p54.t8_tag AS t8_tag,
                p54.t8_value AS t8_value,
                p54.t9_tag AS t9_tag,
                p54.t9_value AS t9_value,
                p54.t10_tag AS t10_tag,
                p54.t10_value AS t10_value,
                p54.t11_tag AS t11_tag,
                p54.t11_value AS t11_value,
                p55.t0_tag AS t12_tag,
                p55.t0_value AS t12_value
              FROM
                (
                  SELECT
                    fused_56.t0_tag AS t0_tag,
                    fused_56.t0_value AS t0_value,
                    fused_56.t1_tag AS t1_tag,
                    fused_56.t1_value AS t1_value,
                    fused_56.t2_tag AS t2_tag,
                    fused_56.t2_value AS t2_value,
                    fused_56.t3_tag AS t3_tag,
                    fused_56.t3_value AS t3_value,
                    fused_56.t4_tag AS t4_tag,
                    fused_56.t4_value AS t4_value,
                    fused_56.t5_tag AS t5_tag,
                    fused_56.t5_value AS t5_value,
                    fused_56.t6_tag AS t6_tag,
                    fused_56.t6_value AS t6_value,
                    fused_56.t7_tag AS t7_tag,
                    fused_56.t7_value AS t7_value,
                    fused_56.t8_tag AS t8_tag,
                    fused_56.t8_value AS t8_value,
                    fused_56.t9_tag AS t9_tag,
                    fused_56.t9_value AS t9_value,
                    fused_56.t7_tag AS t10_tag,
                    fused_56.t7_value AS t10_value,
                    fused_56.t8_tag AS t11_tag,
                    fused_56.t8_value AS t11_value
                  FROM
                    (
                      SELECT
                        p57.t0_tag AS t0_tag,
                        p57.t0_value AS t0_value,
                        p57.t1_tag AS t1_tag,
                        p57.t1_value AS t1_value,
                        p57.t2_tag AS t2_tag,
                        p57.t2_value AS t2_value,
                        p57.t3_tag AS t3_tag,
                        p57.t3_value AS t3_value,
                        p57.t4_tag AS t4_tag,
                        p57.t4_value AS t4_value,
                        p57.t5_tag AS t5_tag,
                        p57.t5_value AS t5_value,
                        p57.t6_tag AS t6_tag,
                        p57.t6_value AS t6_value,
                        p58.t0_tag AS t7_tag,
                        p58.t0_value AS t7_value,
                        p58.t1_tag AS t8_tag,
                        p58.t1_value AS t8_value,
                        p58.t2_tag AS t9_tag,
                        p58.t2_value AS t9_value
                      FROM
                        (
                          SELECT
                            p59.t0_tag AS t0_tag,
                            p59.t0_value AS t0_value,
                            p59.t1_tag AS t1_tag,
                            p59.t1_value AS t1_value,
                            p59.t2_tag AS t2_tag,
                            p59.t2_value AS t2_value,
                            p59.t3_tag AS t3_tag,
                            p59.t3_value AS t3_value,
                            p59.t4_tag AS t4_tag,
                            p59.t4_value AS t4_value,
                            p59.t5_tag AS t5_tag,
                            p59.t5_value AS t5_value,
                            p59.t6_tag AS t6_tag,
                            p59.t6_value AS t6_value
                          FROM
                            (
                              SELECT
                                p60.t0_tag AS t0_tag,
                                p60.t0_value AS t0_value,
                                p60.t1_tag AS t1_tag,
                                p60.t1_value AS t1_value,
                                p60.t2_tag AS t2_tag,
                                p60.t2_value AS t2_value,
                                p60.t3_tag AS t3_tag,
                                p60.t3_value AS t3_value,
                                p60.t4_tag AS t4_tag,
                                p60.t4_value AS t4_value,
                                p60.t5_tag AS t5_tag,
                                p60.t5_value AS t5_value,
                                p61.t0_tag AS t6_tag,
                                p61.t0_value AS t6_value
                              FROM
                                (
                                  SELECT
                                    fused_62.t0_tag AS t0_tag,
                                    fused_62.t0_value AS t0_value,
                                    fused_62.t1_tag AS t1_tag,
                                    fused_62.t1_value AS t1_value,
                                    fused_62.t2_tag AS t2_tag,
                                    fused_62.t2_value AS t2_value,
                                    fused_62.t0_tag AS t3_tag,
                                    fused_62.t0_value AS t3_value,
                                    fused_62.t1_tag AS t4_tag,
                                    fused_62.t1_value AS t4_value,
                                    fused_62.t2_tag AS t5_tag,
                                    fused_62.t2_value AS t5_value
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
                                        pg_def_63 AS d
                                    ) AS fused_62
                                ) AS p60
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_52 AS d
                                ) AS p61
                            ) AS p59
                          WHERE
                            p59.t4_tag = p59.t6_tag
                            AND p59.t4_value = p59.t6_value
                        ) AS p57
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_64 AS d
                        ) AS p58
                    ) AS fused_56
                  WHERE
                    fused_56.t5_tag = fused_56.t9_tag
                    AND fused_56.t5_value = fused_56.t9_value
                ) AS p54
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_66 AS d
                ) AS p55
            ) AS fused_53
          WHERE
            fused_53.t11_tag = fused_53.t12_tag
            AND fused_53.t11_value = fused_53.t12_value
        )
        UNION ALL
        (
          SELECT
            fused_67.t10_tag AS t0_tag,
            fused_67.t10_value AS t0_value,
            fused_67.t4_tag AS t1_tag,
            fused_67.t4_value AS t1_value,
            fused_67.t3_tag AS t2_tag,
            fused_67.t3_value AS t2_value
          FROM
            (
              SELECT
                p68.t0_tag AS t0_tag,
                p68.t0_value AS t0_value,
                p68.t1_tag AS t1_tag,
                p68.t1_value AS t1_value,
                p68.t2_tag AS t2_tag,
                p68.t2_value AS t2_value,
                p68.t3_tag AS t3_tag,
                p68.t3_value AS t3_value,
                p68.t4_tag AS t4_tag,
                p68.t4_value AS t4_value,
                p68.t5_tag AS t5_tag,
                p68.t5_value AS t5_value,
                p68.t6_tag AS t6_tag,
                p68.t6_value AS t6_value,
                p68.t7_tag AS t7_tag,
                p68.t7_value AS t7_value,
                p68.t8_tag AS t8_tag,
                p68.t8_value AS t8_value,
                p68.t9_tag AS t9_tag,
                p68.t9_value AS t9_value,
                p69.t0_tag AS t10_tag,
                p69.t0_value AS t10_value,
                p69.t1_tag AS t11_tag,
                p69.t1_value AS t11_value
              FROM
                (
                  SELECT
                    fused_70.t0_tag AS t0_tag,
                    fused_70.t0_value AS t0_value,
                    fused_70.t1_tag AS t1_tag,
                    fused_70.t1_value AS t1_value,
                    fused_70.t2_tag AS t2_tag,
                    fused_70.t2_value AS t2_value,
                    fused_70.t3_tag AS t3_tag,
                    fused_70.t3_value AS t3_value,
                    fused_70.t4_tag AS t4_tag,
                    fused_70.t4_value AS t4_value,
                    fused_70.t5_tag AS t5_tag,
                    fused_70.t5_value AS t5_value,
                    fused_70.t6_tag AS t6_tag,
                    fused_70.t6_value AS t6_value,
                    fused_70.t7_tag AS t7_tag,
                    fused_70.t7_value AS t7_value,
                    fused_70.t8_tag AS t8_tag,
                    fused_70.t8_value AS t8_value,
                    fused_70.t7_tag AS t9_tag,
                    fused_70.t7_value AS t9_value
                  FROM
                    (
                      SELECT
                        p71.t0_tag AS t0_tag,
                        p71.t0_value AS t0_value,
                        p71.t1_tag AS t1_tag,
                        p71.t1_value AS t1_value,
                        p71.t2_tag AS t2_tag,
                        p71.t2_value AS t2_value,
                        p71.t3_tag AS t3_tag,
                        p71.t3_value AS t3_value,
                        p71.t4_tag AS t4_tag,
                        p71.t4_value AS t4_value,
                        p71.t5_tag AS t5_tag,
                        p71.t5_value AS t5_value,
                        p71.t6_tag AS t6_tag,
                        p71.t6_value AS t6_value,
                        p72.t0_tag AS t7_tag,
                        p72.t0_value AS t7_value,
                        p72.t1_tag AS t8_tag,
                        p72.t1_value AS t8_value
                      FROM
                        (
                          SELECT
                            p73.t0_tag AS t0_tag,
                            p73.t0_value AS t0_value,
                            p73.t1_tag AS t1_tag,
                            p73.t1_value AS t1_value,
                            p73.t2_tag AS t2_tag,
                            p73.t2_value AS t2_value,
                            p73.t3_tag AS t3_tag,
                            p73.t3_value AS t3_value,
                            p73.t4_tag AS t4_tag,
                            p73.t4_value AS t4_value,
                            p73.t5_tag AS t5_tag,
                            p73.t5_value AS t5_value,
                            p73.t6_tag AS t6_tag,
                            p73.t6_value AS t6_value
                          FROM
                            (
                              SELECT
                                p74.t0_tag AS t0_tag,
                                p74.t0_value AS t0_value,
                                p74.t1_tag AS t1_tag,
                                p74.t1_value AS t1_value,
                                p74.t2_tag AS t2_tag,
                                p74.t2_value AS t2_value,
                                p74.t3_tag AS t3_tag,
                                p74.t3_value AS t3_value,
                                p74.t4_tag AS t4_tag,
                                p74.t4_value AS t4_value,
                                p74.t5_tag AS t5_tag,
                                p74.t5_value AS t5_value,
                                p75.t0_tag AS t6_tag,
                                p75.t0_value AS t6_value
                              FROM
                                (
                                  SELECT
                                    fused_76.t0_tag AS t0_tag,
                                    fused_76.t0_value AS t0_value,
                                    fused_76.t1_tag AS t1_tag,
                                    fused_76.t1_value AS t1_value,
                                    fused_76.t2_tag AS t2_tag,
                                    fused_76.t2_value AS t2_value,
                                    fused_76.t0_tag AS t3_tag,
                                    fused_76.t0_value AS t3_value,
                                    fused_76.t1_tag AS t4_tag,
                                    fused_76.t1_value AS t4_value,
                                    fused_76.t2_tag AS t5_tag,
                                    fused_76.t2_value AS t5_value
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
                                        pg_def_77 AS d
                                    ) AS fused_76
                                ) AS p74
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_52 AS d
                                ) AS p75
                            ) AS p73
                          WHERE
                            p73.t4_tag = p73.t6_tag
                            AND p73.t4_value = p73.t6_value
                        ) AS p71
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value
                          FROM
                            pg_def_78 AS d
                        ) AS p72
                    ) AS fused_70
                  WHERE
                    fused_70.t5_tag = fused_70.t8_tag
                    AND fused_70.t5_value = fused_70.t8_value
                ) AS p68
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_79 AS d
                ) AS p69
            ) AS fused_67
          WHERE
            fused_67.t9_tag = fused_67.t11_tag
            AND fused_67.t9_value = fused_67.t11_value
        )
        UNION ALL
        (
          SELECT
            fused_81.t7_tag AS t0_tag,
            fused_81.t7_value AS t0_value,
            'string'::text AS t1_tag,
            'editor'::text COLLATE "C" AS t1_value,
            fused_81.t2_tag AS t2_tag,
            fused_81.t2_value AS t2_value
          FROM
            (
              SELECT
                p82.t0_tag AS t0_tag,
                p82.t0_value AS t0_value,
                p82.t1_tag AS t1_tag,
                p82.t1_value AS t1_value,
                p82.t2_tag AS t2_tag,
                p82.t2_value AS t2_value,
                p82.t3_tag AS t3_tag,
                p82.t3_value AS t3_value,
                p82.t4_tag AS t4_tag,
                p82.t4_value AS t4_value,
                p82.t5_tag AS t5_tag,
                p82.t5_value AS t5_value,
                p82.t6_tag AS t6_tag,
                p82.t6_value AS t6_value,
                p82.t7_tag AS t7_tag,
                p82.t7_value AS t7_value,
                p82.t8_tag AS t8_tag,
                p82.t8_value AS t8_value,
                p83.t0_tag AS t9_tag,
                p83.t0_value AS t9_value
              FROM
                (
                  SELECT
                    fused_84.t0_tag AS t0_tag,
                    fused_84.t0_value AS t0_value,
                    fused_84.t1_tag AS t1_tag,
                    fused_84.t1_value AS t1_value,
                    fused_84.t2_tag AS t2_tag,
                    fused_84.t2_value AS t2_value,
                    fused_84.t3_tag AS t3_tag,
                    fused_84.t3_value AS t3_value,
                    fused_84.t4_tag AS t4_tag,
                    fused_84.t4_value AS t4_value,
                    fused_84.t5_tag AS t5_tag,
                    fused_84.t5_value AS t5_value,
                    fused_84.t6_tag AS t6_tag,
                    fused_84.t6_value AS t6_value,
                    fused_84.t4_tag AS t7_tag,
                    fused_84.t4_value AS t7_value,
                    fused_84.t5_tag AS t8_tag,
                    fused_84.t5_value AS t8_value
                  FROM
                    (
                      SELECT
                        p85.t0_tag AS t0_tag,
                        p85.t0_value AS t0_value,
                        p85.t1_tag AS t1_tag,
                        p85.t1_value AS t1_value,
                        p85.t2_tag AS t2_tag,
                        p85.t2_value AS t2_value,
                        p85.t3_tag AS t3_tag,
                        p85.t3_value AS t3_value,
                        p86.t0_tag AS t4_tag,
                        p86.t0_value AS t4_value,
                        p86.t1_tag AS t5_tag,
                        p86.t1_value AS t5_value,
                        p86.t2_tag AS t6_tag,
                        p86.t2_value AS t6_value
                      FROM
                        (
                          SELECT
                            fused_87.t0_tag AS t0_tag,
                            fused_87.t0_value AS t0_value,
                            fused_87.t1_tag AS t1_tag,
                            fused_87.t1_value AS t1_value,
                            fused_87.t0_tag AS t2_tag,
                            fused_87.t0_value AS t2_value,
                            fused_87.t1_tag AS t3_tag,
                            fused_87.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_88 AS d
                            ) AS fused_87
                        ) AS p85
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_64 AS d
                        ) AS p86
                    ) AS fused_84
                  WHERE
                    fused_84.t3_tag = fused_84.t6_tag
                    AND fused_84.t3_value = fused_84.t6_value
                ) AS p82
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_89 AS d
                ) AS p83
            ) AS fused_81
          WHERE
            fused_81.t8_tag = fused_81.t9_tag
            AND fused_81.t8_value = fused_81.t9_value
        )
        UNION ALL
        (
          SELECT
            fused_90.t7_tag AS t0_tag,
            fused_90.t7_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_90.t2_tag AS t2_tag,
            fused_90.t2_value AS t2_value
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
                p91.t7_value AS t7_value,
                p91.t8_tag AS t8_tag,
                p91.t8_value AS t8_value,
                p92.t0_tag AS t9_tag,
                p92.t0_value AS t9_value
              FROM
                (
                  SELECT
                    fused_93.t0_tag AS t0_tag,
                    fused_93.t0_value AS t0_value,
                    fused_93.t1_tag AS t1_tag,
                    fused_93.t1_value AS t1_value,
                    fused_93.t2_tag AS t2_tag,
                    fused_93.t2_value AS t2_value,
                    fused_93.t3_tag AS t3_tag,
                    fused_93.t3_value AS t3_value,
                    fused_93.t4_tag AS t4_tag,
                    fused_93.t4_value AS t4_value,
                    fused_93.t5_tag AS t5_tag,
                    fused_93.t5_value AS t5_value,
                    fused_93.t6_tag AS t6_tag,
                    fused_93.t6_value AS t6_value,
                    fused_93.t4_tag AS t7_tag,
                    fused_93.t4_value AS t7_value,
                    fused_93.t5_tag AS t8_tag,
                    fused_93.t5_value AS t8_value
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
                        p95.t0_tag AS t4_tag,
                        p95.t0_value AS t4_value,
                        p95.t1_tag AS t5_tag,
                        p95.t1_value AS t5_value,
                        p95.t2_tag AS t6_tag,
                        p95.t2_value AS t6_value
                      FROM
                        (
                          SELECT
                            fused_96.t0_tag AS t0_tag,
                            fused_96.t0_value AS t0_value,
                            fused_96.t1_tag AS t1_tag,
                            fused_96.t1_value AS t1_value,
                            fused_96.t0_tag AS t2_tag,
                            fused_96.t0_value AS t2_value,
                            fused_96.t1_tag AS t3_tag,
                            fused_96.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_88 AS d
                            ) AS fused_96
                        ) AS p94
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_64 AS d
                        ) AS p95
                    ) AS fused_93
                  WHERE
                    fused_93.t3_tag = fused_93.t6_tag
                    AND fused_93.t3_value = fused_93.t6_value
                ) AS p91
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_66 AS d
                ) AS p92
            ) AS fused_90
          WHERE
            fused_90.t8_tag = fused_90.t9_tag
            AND fused_90.t8_value = fused_90.t9_value
        )
        UNION ALL
        (
          SELECT
            fused_97.t1_tag AS t0_tag,
            fused_97.t1_value AS t0_value,
            'string'::text AS t1_tag,
            'editor'::text COLLATE "C" AS t1_value,
            fused_97.t0_tag AS t2_tag,
            fused_97.t0_value AS t2_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value,
                d.t1_tag AS t1_tag,
                d.t1_value AS t1_value
              FROM
                pg_def_98 AS d
            ) AS fused_97
        )
        UNION ALL
        (
          SELECT
            fused_100.t1_tag AS t0_tag,
            fused_100.t1_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_100.t0_tag AS t2_tag,
            fused_100.t0_value AS t2_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value,
                d.t1_tag AS t1_tag,
                d.t1_value AS t1_value
              FROM
                pg_def_101 AS d
            ) AS fused_100
        )
        UNION ALL
        (
          SELECT
            fused_103.t6_tag AS t0_tag,
            fused_103.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'viewer'::text COLLATE "C" AS t1_value,
            fused_103.t5_tag AS t2_tag,
            fused_103.t5_value AS t2_value
          FROM
            (
              SELECT
                p104.t0_tag AS t0_tag,
                p104.t0_value AS t0_value,
                p104.t1_tag AS t1_tag,
                p104.t1_value AS t1_value,
                p104.t2_tag AS t2_tag,
                p104.t2_value AS t2_value,
                p104.t3_tag AS t3_tag,
                p104.t3_value AS t3_value,
                p104.t4_tag AS t4_tag,
                p104.t4_value AS t4_value,
                p104.t5_tag AS t5_tag,
                p104.t5_value AS t5_value,
                p105.t0_tag AS t6_tag,
                p105.t0_value AS t6_value,
                p105.t1_tag AS t7_tag,
                p105.t1_value AS t7_value
              FROM
                (
                  SELECT
                    fused_106.t0_tag AS t0_tag,
                    fused_106.t0_value AS t0_value,
                    fused_106.t1_tag AS t1_tag,
                    fused_106.t1_value AS t1_value,
                    fused_106.t2_tag AS t2_tag,
                    fused_106.t2_value AS t2_value,
                    fused_106.t3_tag AS t3_tag,
                    fused_106.t3_value AS t3_value,
                    fused_106.t4_tag AS t4_tag,
                    fused_106.t4_value AS t4_value,
                    fused_106.t2_tag AS t5_tag,
                    fused_106.t2_value AS t5_value
                  FROM
                    (
                      SELECT
                        p107.t0_tag AS t0_tag,
                        p107.t0_value AS t0_value,
                        p107.t1_tag AS t1_tag,
                        p107.t1_value AS t1_value,
                        p108.t0_tag AS t2_tag,
                        p108.t0_value AS t2_value,
                        p108.t1_tag AS t3_tag,
                        p108.t1_value AS t3_value,
                        p108.t2_tag AS t4_tag,
                        p108.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p109.t0_tag AS t0_tag,
                            p109.t0_value AS t0_value,
                            p109.t0_tag AS t1_tag,
                            p109.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_28 AS d
                            ) AS p109
                        ) AS p107
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_110 AS d
                        ) AS p108
                    ) AS fused_106
                  WHERE
                    fused_106.t3_tag = 'string'::text
                    AND fused_106.t3_value = 'org_files'::text
                    AND fused_106.t1_tag = fused_106.t4_tag
                    AND fused_106.t1_value = fused_106.t4_value
                ) AS p104
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_113 AS d
                ) AS p105
            ) AS fused_103
          WHERE
            fused_103.t1_tag = fused_103.t7_tag
            AND fused_103.t1_value = fused_103.t7_value
            AND fused_103.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_126.t6_tag AS t0_tag,
            fused_126.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'editor'::text COLLATE "C" AS t1_value,
            fused_126.t5_tag AS t2_tag,
            fused_126.t5_value AS t2_value
          FROM
            (
              SELECT
                p127.t0_tag AS t0_tag,
                p127.t0_value AS t0_value,
                p127.t1_tag AS t1_tag,
                p127.t1_value AS t1_value,
                p127.t2_tag AS t2_tag,
                p127.t2_value AS t2_value,
                p127.t3_tag AS t3_tag,
                p127.t3_value AS t3_value,
                p127.t4_tag AS t4_tag,
                p127.t4_value AS t4_value,
                p127.t5_tag AS t5_tag,
                p127.t5_value AS t5_value,
                p128.t0_tag AS t6_tag,
                p128.t0_value AS t6_value,
                p128.t1_tag AS t7_tag,
                p128.t1_value AS t7_value
              FROM
                (
                  SELECT
                    fused_129.t0_tag AS t0_tag,
                    fused_129.t0_value AS t0_value,
                    fused_129.t1_tag AS t1_tag,
                    fused_129.t1_value AS t1_value,
                    fused_129.t2_tag AS t2_tag,
                    fused_129.t2_value AS t2_value,
                    fused_129.t3_tag AS t3_tag,
                    fused_129.t3_value AS t3_value,
                    fused_129.t4_tag AS t4_tag,
                    fused_129.t4_value AS t4_value,
                    fused_129.t2_tag AS t5_tag,
                    fused_129.t2_value AS t5_value
                  FROM
                    (
                      SELECT
                        p130.t0_tag AS t0_tag,
                        p130.t0_value AS t0_value,
                        p130.t1_tag AS t1_tag,
                        p130.t1_value AS t1_value,
                        p131.t0_tag AS t2_tag,
                        p131.t0_value AS t2_value,
                        p131.t1_tag AS t3_tag,
                        p131.t1_value AS t3_value,
                        p131.t2_tag AS t4_tag,
                        p131.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p132.t0_tag AS t0_tag,
                            p132.t0_value AS t0_value,
                            p132.t0_tag AS t1_tag,
                            p132.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_28 AS d
                            ) AS p132
                        ) AS p130
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_110 AS d
                        ) AS p131
                    ) AS fused_129
                  WHERE
                    fused_129.t3_tag = 'string'::text
                    AND fused_129.t3_value = 'shared_templates'::text
                    AND fused_129.t1_tag = fused_129.t4_tag
                    AND fused_129.t1_value = fused_129.t4_value
                ) AS p127
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_113 AS d
                ) AS p128
            ) AS fused_126
          WHERE
            fused_126.t1_tag = fused_126.t7_tag
            AND fused_126.t1_value = fused_126.t7_value
            AND fused_126.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_133.t8_tag AS t0_tag,
            fused_133.t8_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_133.t5_tag AS t2_tag,
            fused_133.t5_value AS t2_value
          FROM
            (
              SELECT
                p134.t0_tag AS t0_tag,
                p134.t0_value AS t0_value,
                p134.t1_tag AS t1_tag,
                p134.t1_value AS t1_value,
                p134.t2_tag AS t2_tag,
                p134.t2_value AS t2_value,
                p134.t3_tag AS t3_tag,
                p134.t3_value AS t3_value,
                p134.t4_tag AS t4_tag,
                p134.t4_value AS t4_value,
                p134.t5_tag AS t5_tag,
                p134.t5_value AS t5_value,
                p134.t6_tag AS t6_tag,
                p134.t6_value AS t6_value,
                p134.t7_tag AS t7_tag,
                p134.t7_value AS t7_value,
                p135.t0_tag AS t8_tag,
                p135.t0_value AS t8_value,
                p135.t1_tag AS t9_tag,
                p135.t1_value AS t9_value
              FROM
                (
                  SELECT
                    p136.t0_tag AS t0_tag,
                    p136.t0_value AS t0_value,
                    p136.t1_tag AS t1_tag,
                    p136.t1_value AS t1_value,
                    p136.t2_tag AS t2_tag,
                    p136.t2_value AS t2_value,
                    p136.t3_tag AS t3_tag,
                    p136.t3_value AS t3_value,
                    p136.t4_tag AS t4_tag,
                    p136.t4_value AS t4_value,
                    p136.t5_tag AS t5_tag,
                    p136.t5_value AS t5_value,
                    p136.t6_tag AS t6_tag,
                    p136.t6_value AS t6_value,
                    p136.t7_tag AS t7_tag,
                    p136.t7_value AS t7_value
                  FROM
                    (
                      SELECT
                        p137.t0_tag AS t0_tag,
                        p137.t0_value AS t0_value,
                        p137.t1_tag AS t1_tag,
                        p137.t1_value AS t1_value,
                        p137.t2_tag AS t2_tag,
                        p137.t2_value AS t2_value,
                        p137.t3_tag AS t3_tag,
                        p137.t3_value AS t3_value,
                        p137.t4_tag AS t4_tag,
                        p137.t4_value AS t4_value,
                        p137.t5_tag AS t5_tag,
                        p137.t5_value AS t5_value,
                        p137.t6_tag AS t6_tag,
                        p137.t6_value AS t6_value,
                        p138.t0_tag AS t7_tag,
                        p138.t0_value AS t7_value
                      FROM
                        (
                          SELECT
                            fused_139.t0_tag AS t0_tag,
                            fused_139.t0_value AS t0_value,
                            fused_139.t1_tag AS t1_tag,
                            fused_139.t1_value AS t1_value,
                            fused_139.t2_tag AS t2_tag,
                            fused_139.t2_value AS t2_value,
                            fused_139.t3_tag AS t3_tag,
                            fused_139.t3_value AS t3_value,
                            fused_139.t4_tag AS t4_tag,
                            fused_139.t4_value AS t4_value,
                            fused_139.t2_tag AS t5_tag,
                            fused_139.t2_value AS t5_value,
                            fused_139.t3_tag AS t6_tag,
                            fused_139.t3_value AS t6_value
                          FROM
                            (
                              SELECT
                                p140.t0_tag AS t0_tag,
                                p140.t0_value AS t0_value,
                                p140.t1_tag AS t1_tag,
                                p140.t1_value AS t1_value,
                                p141.t0_tag AS t2_tag,
                                p141.t0_value AS t2_value,
                                p141.t1_tag AS t3_tag,
                                p141.t1_value AS t3_value,
                                p141.t2_tag AS t4_tag,
                                p141.t2_value AS t4_value
                              FROM
                                (
                                  SELECT
                                    p142.t0_tag AS t0_tag,
                                    p142.t0_value AS t0_value,
                                    p142.t0_tag AS t1_tag,
                                    p142.t0_value AS t1_value
                                  FROM
                                    (
                                      SELECT
                                        d.t0_tag AS t0_tag,
                                        d.t0_value AS t0_value
                                      FROM
                                        pg_def_28 AS d
                                    ) AS p142
                                ) AS p140
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value,
                                    d.t1_tag AS t1_tag,
                                    d.t1_value AS t1_value,
                                    d.t2_tag AS t2_tag,
                                    d.t2_value AS t2_value
                                  FROM
                                    pg_def_110 AS d
                                ) AS p141
                            ) AS fused_139
                          WHERE
                            fused_139.t1_tag = fused_139.t4_tag
                            AND fused_139.t1_value = fused_139.t4_value
                        ) AS p137
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value
                          FROM
                            pg_def_143 AS d
                        ) AS p138
                    ) AS p136
                  WHERE
                    p136.t6_tag = p136.t7_tag
                    AND p136.t6_value = p136.t7_value
                ) AS p134
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_113 AS d
                ) AS p135
            ) AS fused_133
          WHERE
            fused_133.t1_tag = fused_133.t9_tag
            AND fused_133.t1_value = fused_133.t9_value
            AND fused_133.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_144.t6_tag AS t0_tag,
            fused_144.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_144.t5_tag AS t2_tag,
            fused_144.t5_value AS t2_value
          FROM
            (
              SELECT
                p145.t0_tag AS t0_tag,
                p145.t0_value AS t0_value,
                p145.t1_tag AS t1_tag,
                p145.t1_value AS t1_value,
                p145.t2_tag AS t2_tag,
                p145.t2_value AS t2_value,
                p145.t3_tag AS t3_tag,
                p145.t3_value AS t3_value,
                p145.t4_tag AS t4_tag,
                p145.t4_value AS t4_value,
                p145.t5_tag AS t5_tag,
                p145.t5_value AS t5_value,
                p146.t0_tag AS t6_tag,
                p146.t0_value AS t6_value,
                p146.t1_tag AS t7_tag,
                p146.t1_value AS t7_value
              FROM
                (
                  SELECT
                    fused_147.t0_tag AS t0_tag,
                    fused_147.t0_value AS t0_value,
                    fused_147.t1_tag AS t1_tag,
                    fused_147.t1_value AS t1_value,
                    fused_147.t2_tag AS t2_tag,
                    fused_147.t2_value AS t2_value,
                    fused_147.t3_tag AS t3_tag,
                    fused_147.t3_value AS t3_value,
                    fused_147.t4_tag AS t4_tag,
                    fused_147.t4_value AS t4_value,
                    fused_147.t2_tag AS t5_tag,
                    fused_147.t2_value AS t5_value
                  FROM
                    (
                      SELECT
                        p148.t0_tag AS t0_tag,
                        p148.t0_value AS t0_value,
                        p148.t1_tag AS t1_tag,
                        p148.t1_value AS t1_value,
                        p149.t0_tag AS t2_tag,
                        p149.t0_value AS t2_value,
                        p149.t1_tag AS t3_tag,
                        p149.t1_value AS t3_value,
                        p149.t2_tag AS t4_tag,
                        p149.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p150.t0_tag AS t0_tag,
                            p150.t0_value AS t0_value,
                            p150.t0_tag AS t1_tag,
                            p150.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_28 AS d
                            ) AS p150
                        ) AS p148
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_110 AS d
                        ) AS p149
                    ) AS fused_147
                  WHERE
                    fused_147.t3_tag = 'string'::text
                    AND fused_147.t3_value = 'workspaces'::text
                    AND fused_147.t1_tag = fused_147.t4_tag
                    AND fused_147.t1_value = fused_147.t4_value
                ) AS p145
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_151 AS d
                ) AS p146
            ) AS fused_144
          WHERE
            fused_144.t1_tag = fused_144.t7_tag
            AND fused_144.t1_value = fused_144.t7_value
            AND fused_144.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_156.t5_tag AS t0_tag,
            fused_156.t5_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_156.t4_tag AS t2_tag,
            fused_156.t4_value AS t2_value
          FROM
            (
              SELECT
                p157.t0_tag AS t0_tag,
                p157.t0_value AS t0_value,
                p157.t1_tag AS t1_tag,
                p157.t1_value AS t1_value,
                p157.t2_tag AS t2_tag,
                p157.t2_value AS t2_value,
                p157.t3_tag AS t3_tag,
                p157.t3_value AS t3_value,
                p157.t4_tag AS t4_tag,
                p157.t4_value AS t4_value,
                p158.t0_tag AS t5_tag,
                p158.t0_value AS t5_value,
                p158.t1_tag AS t6_tag,
                p158.t1_value AS t6_value
              FROM
                (
                  SELECT
                    fused_159.t0_tag AS t0_tag,
                    fused_159.t0_value AS t0_value,
                    fused_159.t1_tag AS t1_tag,
                    fused_159.t1_value AS t1_value,
                    fused_159.t2_tag AS t2_tag,
                    fused_159.t2_value AS t2_value,
                    fused_159.t3_tag AS t3_tag,
                    fused_159.t3_value AS t3_value,
                    fused_159.t2_tag AS t4_tag,
                    fused_159.t2_value AS t4_value
                  FROM
                    (
                      SELECT
                        p160.t0_tag AS t0_tag,
                        p160.t0_value AS t0_value,
                        p160.t1_tag AS t1_tag,
                        p160.t1_value AS t1_value,
                        p161.t0_tag AS t2_tag,
                        p161.t0_value AS t2_value,
                        p161.t1_tag AS t3_tag,
                        p161.t1_value AS t3_value
                      FROM
                        (
                          SELECT
                            p162.t0_tag AS t0_tag,
                            p162.t0_value AS t0_value,
                            p162.t0_tag AS t1_tag,
                            p162.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_28 AS d
                            ) AS p162
                        ) AS p160
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value
                          FROM
                            pg_def_163 AS d
                        ) AS p161
                    ) AS fused_159
                  WHERE
                    fused_159.t1_tag = fused_159.t3_tag
                    AND fused_159.t1_value = fused_159.t3_value
                ) AS p157
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_113 AS d
                ) AS p158
            ) AS fused_156
          WHERE
            fused_156.t1_tag = fused_156.t6_tag
            AND fused_156.t1_value = fused_156.t6_value
            AND fused_156.t1_tag = 'identity:Organization'
        )
      ) AS p45
    WHERE
      p45.t0_tag = 'identity:User'::text
      AND p45.t0_value = $3::uuid
  ),
  pg_def_166 AS (
    SELECT
      'string'::text AS t0_tag,
      'editor'::text COLLATE "C" AS t0_value,
      'string'::text AS t1_tag,
      'edit'::text COLLATE "C" AS t1_value
    FROM
      (
        SELECT
          1 AS unit
      ) AS fused_167
    WHERE
      'string'::text = 'string'::text
      AND 'edit'::text = $4::text
  ),
  pg_def_35 AS (
    SELECT
      fused_36.t7_tag AS t0_tag,
      fused_36.t7_value AS t0_value,
      fused_36.t10_tag AS t1_tag,
      fused_36.t10_value AS t1_value,
      fused_36.t2_tag AS t2_tag,
      fused_36.t2_value AS t2_value
    FROM
      (
        SELECT
          p37.t0_tag AS t0_tag,
          p37.t0_value AS t0_value,
          p37.t1_tag AS t1_tag,
          p37.t1_value AS t1_value,
          p37.t2_tag AS t2_tag,
          p37.t2_value AS t2_value,
          p37.t3_tag AS t3_tag,
          p37.t3_value AS t3_value,
          p37.t4_tag AS t4_tag,
          p37.t4_value AS t4_value,
          p37.t5_tag AS t5_tag,
          p37.t5_value AS t5_value,
          p37.t6_tag AS t6_tag,
          p37.t6_value AS t6_value,
          p37.t7_tag AS t7_tag,
          p37.t7_value AS t7_value,
          p37.t8_tag AS t8_tag,
          p37.t8_value AS t8_value,
          p38.t0_tag AS t9_tag,
          p38.t0_value AS t9_value,
          p38.t1_tag AS t10_tag,
          p38.t1_value AS t10_value
        FROM
          (
            SELECT
              fused_39.t0_tag AS t0_tag,
              fused_39.t0_value AS t0_value,
              fused_39.t1_tag AS t1_tag,
              fused_39.t1_value AS t1_value,
              fused_39.t2_tag AS t2_tag,
              fused_39.t2_value AS t2_value,
              fused_39.t3_tag AS t3_tag,
              fused_39.t3_value AS t3_value,
              fused_39.t4_tag AS t4_tag,
              fused_39.t4_value AS t4_value,
              fused_39.t5_tag AS t5_tag,
              fused_39.t5_value AS t5_value,
              fused_39.t6_tag AS t6_tag,
              fused_39.t6_value AS t6_value,
              fused_39.t4_tag AS t7_tag,
              fused_39.t4_value AS t7_value,
              fused_39.t5_tag AS t8_tag,
              fused_39.t5_value AS t8_value
            FROM
              (
                SELECT
                  p40.t0_tag AS t0_tag,
                  p40.t0_value AS t0_value,
                  p40.t1_tag AS t1_tag,
                  p40.t1_value AS t1_value,
                  p40.t2_tag AS t2_tag,
                  p40.t2_value AS t2_value,
                  p40.t3_tag AS t3_tag,
                  p40.t3_value AS t3_value,
                  p41.t0_tag AS t4_tag,
                  p41.t0_value AS t4_value,
                  p41.t1_tag AS t5_tag,
                  p41.t1_value AS t5_value,
                  p41.t2_tag AS t6_tag,
                  p41.t2_value AS t6_value
                FROM
                  (
                    SELECT
                      fused_42.t0_tag AS t0_tag,
                      fused_42.t0_value AS t0_value,
                      fused_42.t1_tag AS t1_tag,
                      fused_42.t1_value AS t1_value,
                      fused_42.t0_tag AS t2_tag,
                      fused_42.t0_value AS t2_value,
                      fused_42.t1_tag AS t3_tag,
                      fused_42.t1_value AS t3_value
                    FROM
                      (
                        SELECT
                          d.t0_tag AS t0_tag,
                          d.t0_value AS t0_value,
                          d.t1_tag AS t1_tag,
                          d.t1_value AS t1_value
                        FROM
                          pg_def_43 AS d
                      ) AS fused_42
                  ) AS p40
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value,
                      d.t2_tag AS t2_tag,
                      d.t2_value AS t2_value
                    FROM
                      pg_def_44 AS d
                  ) AS p41
              ) AS fused_39
            WHERE
              fused_39.t3_tag = fused_39.t6_tag
              AND fused_39.t3_value = fused_39.t6_value
          ) AS p37
          CROSS JOIN LATERAL (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value,
              d.t1_tag AS t1_tag,
              d.t1_value AS t1_value
            FROM
              pg_def_166 AS d
          ) AS p38
      ) AS fused_36
    WHERE
      fused_36.t8_tag = fused_36.t9_tag
      AND fused_36.t8_value = fused_36.t9_value
      AND fused_36.t7_tag = 'identity:User'
      AND fused_36.t10_tag = 'string'
      AND fused_36.t2_tag = 'identity:Item'
      AND fused_36.t7_tag = 'identity:User'::text
      AND fused_36.t7_value = $3::uuid
      AND fused_36.t10_tag = 'string'::text
      AND fused_36.t10_value = $4::text
  ),
  pg_def_14 AS (
    SELECT
      fused_15.t5_tag AS t0_tag,
      fused_15.t5_value AS t0_value,
      fused_15.t9_tag AS t1_tag,
      fused_15.t9_value AS t1_value,
      fused_15.t3_tag AS t2_tag,
      fused_15.t3_value AS t2_value
    FROM
      (
        SELECT
          p16.t0_tag AS t0_tag,
          p16.t0_value AS t0_value,
          p16.t1_tag AS t1_tag,
          p16.t1_value AS t1_value,
          p16.t2_tag AS t2_tag,
          p16.t2_value AS t2_value,
          p16.t3_tag AS t3_tag,
          p16.t3_value AS t3_value,
          p16.t4_tag AS t4_tag,
          p16.t4_value AS t4_value,
          p16.t5_tag AS t5_tag,
          p16.t5_value AS t5_value,
          p16.t6_tag AS t6_tag,
          p16.t6_value AS t6_value,
          p16.t7_tag AS t7_tag,
          p16.t7_value AS t7_value,
          p17.t0_tag AS t8_tag,
          p17.t0_value AS t8_value,
          p17.t1_tag AS t9_tag,
          p17.t1_value AS t9_value,
          p17.t2_tag AS t10_tag,
          p17.t2_value AS t10_value
        FROM
          (
            SELECT
              fused_18.t0_tag AS t0_tag,
              fused_18.t0_value AS t0_value,
              fused_18.t1_tag AS t1_tag,
              fused_18.t1_value AS t1_value,
              fused_18.t2_tag AS t2_tag,
              fused_18.t2_value AS t2_value,
              fused_18.t3_tag AS t3_tag,
              fused_18.t3_value AS t3_value,
              fused_18.t4_tag AS t4_tag,
              fused_18.t4_value AS t4_value,
              fused_18.t5_tag AS t5_tag,
              fused_18.t5_value AS t5_value,
              fused_18.t6_tag AS t6_tag,
              fused_18.t6_value AS t6_value,
              fused_18.t7_tag AS t7_tag,
              fused_18.t7_value AS t7_value
            FROM
              (
                SELECT
                  p19.t0_tag AS t0_tag,
                  p19.t0_value AS t0_value,
                  p19.t1_tag AS t1_tag,
                  p19.t1_value AS t1_value,
                  p19.t2_tag AS t2_tag,
                  p19.t2_value AS t2_value,
                  p19.t3_tag AS t3_tag,
                  p19.t3_value AS t3_value,
                  p19.t4_tag AS t4_tag,
                  p19.t4_value AS t4_value,
                  p19.t5_tag AS t5_tag,
                  p19.t5_value AS t5_value,
                  p20.t0_tag AS t6_tag,
                  p20.t0_value AS t6_value,
                  p20.t1_tag AS t7_tag,
                  p20.t1_value AS t7_value
                FROM
                  (
                    SELECT
                      p21.t0_tag AS t0_tag,
                      p21.t0_value AS t0_value,
                      p21.t1_tag AS t1_tag,
                      p21.t1_value AS t1_value,
                      p21.t2_tag AS t2_tag,
                      p21.t2_value AS t2_value,
                      p21.t3_tag AS t3_tag,
                      p21.t3_value AS t3_value,
                      p21.t4_tag AS t4_tag,
                      p21.t4_value AS t4_value,
                      p21.t4_tag AS t5_tag,
                      p21.t4_value AS t5_value
                    FROM
                      (
                        SELECT
                          p22.t0_tag AS t0_tag,
                          p22.t0_value AS t0_value,
                          p22.t1_tag AS t1_tag,
                          p22.t1_value AS t1_value,
                          p22.t2_tag AS t2_tag,
                          p22.t2_value AS t2_value,
                          p22.t3_tag AS t3_tag,
                          p22.t3_value AS t3_value,
                          p23.t0_tag AS t4_tag,
                          p23.t0_value AS t4_value
                        FROM
                          (
                            SELECT
                              p24.t0_tag AS t0_tag,
                              p24.t0_value AS t0_value,
                              p24.t1_tag AS t1_tag,
                              p24.t1_value AS t1_value,
                              p24.t2_tag AS t2_tag,
                              p24.t2_value AS t2_value,
                              p24.t2_tag AS t3_tag,
                              p24.t2_value AS t3_value
                            FROM
                              (
                                SELECT
                                  p25.t0_tag AS t0_tag,
                                  p25.t0_value AS t0_value,
                                  p25.t1_tag AS t1_tag,
                                  p25.t1_value AS t1_value,
                                  p26.t0_tag AS t2_tag,
                                  p26.t0_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      p27.t0_tag AS t0_tag,
                                      p27.t0_value AS t0_value,
                                      p27.t0_tag AS t1_tag,
                                      p27.t0_value AS t1_value
                                    FROM
                                      (
                                        SELECT
                                          d.t0_tag AS t0_tag,
                                          d.t0_value AS t0_value
                                        FROM
                                          pg_def_28 AS d
                                      ) AS p27
                                  ) AS p25
                                  CROSS JOIN LATERAL (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value
                                    FROM
                                      pg_def_6 AS d
                                  ) AS p26
                              ) AS p24
                          ) AS p22
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value
                            FROM
                              pg_def_29 AS d
                          ) AS p23
                      ) AS p21
                  ) AS p19
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_31 AS d
                  ) AS p20
              ) AS fused_18
            WHERE
              fused_18.t3_tag = fused_18.t6_tag
              AND fused_18.t3_value = fused_18.t6_value
              AND fused_18.t1_tag = fused_18.t7_tag
              AND fused_18.t1_value = fused_18.t7_value
          ) AS p16
          CROSS JOIN LATERAL (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value,
              d.t1_tag AS t1_tag,
              d.t1_value AS t1_value,
              d.t2_tag AS t2_tag,
              d.t2_value AS t2_value
            FROM
              pg_def_35 AS d
          ) AS p17
      ) AS fused_15
    WHERE
      fused_15.t5_tag = fused_15.t8_tag
      AND fused_15.t5_value = fused_15.t8_value
      AND fused_15.t3_tag = fused_15.t10_tag
      AND fused_15.t3_value = fused_15.t10_value
      AND fused_15.t1_tag = 'identity:Organization'
      AND fused_15.t5_tag = 'identity:User'::text
      AND fused_15.t5_value = $3::uuid
      AND fused_15.t9_tag = 'string'::text
      AND fused_15.t9_value = $4::text
  ),
  pg_def_179 AS (
    SELECT
      'identity:Item'::text AS t0_tag,
      incoming.v0 AS t0_value
    FROM
      unnest($1::uuid[]) AS incoming (v0)
  ),
  pg_def_180 AS (
    SELECT
      p181.t0_tag AS t0_tag,
      p181.t0_value AS t0_value
    FROM
      (
        SELECT
          'identity:User'::text AS t0_tag,
          s."user_id" AS t0_value
        FROM
          "public"."suspended_users" AS s
        WHERE
          s."user_id" IS NOT NULL
      ) AS p181
    WHERE
      p181.t0_tag = 'identity:User'::text
      AND p181.t0_value = $3::uuid
  ),
  pg_def_174 AS (
    SELECT
      fused_175.t2_tag AS t0_tag,
      fused_175.t2_value AS t0_value,
      'string'::text AS t1_tag,
      $4::text COLLATE "C" AS t1_value,
      fused_175.t1_tag AS t2_tag,
      fused_175.t1_value AS t2_value
    FROM
      (
        SELECT
          p176.t0_tag AS t0_tag,
          p176.t0_value AS t0_value,
          p176.t1_tag AS t1_tag,
          p176.t1_value AS t1_value,
          p177.t0_tag AS t2_tag,
          p177.t0_value AS t2_value
        FROM
          (
            SELECT
              p178.t0_tag AS t0_tag,
              p178.t0_value AS t0_value,
              p178.t0_tag AS t1_tag,
              p178.t0_value AS t1_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_179 AS d
              ) AS p178
          ) AS p176
          CROSS JOIN LATERAL (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value
            FROM
              pg_def_180 AS d
          ) AS p177
      ) AS fused_175
    WHERE
      fused_175.t2_tag = 'identity:User'
      AND fused_175.t2_tag = 'identity:User'::text
      AND fused_175.t2_value = $3::uuid
      AND 'string'::text = 'string'::text
      AND $4::text = $4::text
  ),
  pg_def_7 AS (
    SELECT
      fused_8.t5_tag AS t0_tag,
      fused_8.t5_value AS t0_value,
      fused_8.t6_tag AS t1_tag,
      fused_8.t6_value AS t1_value,
      fused_8.t1_tag AS t2_tag,
      fused_8.t1_value AS t2_value
    FROM
      (
        SELECT
          p9.t0_tag AS t0_tag,
          p9.t0_value AS t0_value,
          p9.t1_tag AS t1_tag,
          p9.t1_value AS t1_value,
          p9.t2_tag AS t2_tag,
          p9.t2_value AS t2_value,
          p9.t3_tag AS t3_tag,
          p9.t3_value AS t3_value,
          p9.t4_tag AS t4_tag,
          p9.t4_value AS t4_value,
          p9.t5_tag AS t5_tag,
          p9.t5_value AS t5_value,
          p9.t6_tag AS t6_tag,
          p9.t6_value AS t6_value
        FROM
          (
            SELECT
              fused_10.t0_tag AS t0_tag,
              fused_10.t0_value AS t0_value,
              fused_10.t1_tag AS t1_tag,
              fused_10.t1_value AS t1_value,
              fused_10.t2_tag AS t2_tag,
              fused_10.t2_value AS t2_value,
              fused_10.t3_tag AS t3_tag,
              fused_10.t3_value AS t3_value,
              fused_10.t4_tag AS t4_tag,
              fused_10.t4_value AS t4_value,
              fused_10.t2_tag AS t5_tag,
              fused_10.t2_value AS t5_value,
              fused_10.t3_tag AS t6_tag,
              fused_10.t3_value AS t6_value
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
                  p12.t1_value AS t3_value,
                  p12.t2_tag AS t4_tag,
                  p12.t2_value AS t4_value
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
                          pg_def_6 AS d
                      ) AS p13
                  ) AS p11
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value,
                      d.t2_tag AS t2_tag,
                      d.t2_value AS t2_value
                    FROM
                      pg_def_14 AS d
                  ) AS p12
              ) AS fused_10
            WHERE
              fused_10.t1_tag = fused_10.t4_tag
              AND fused_10.t1_value = fused_10.t4_value
          ) AS p9
        WHERE
          NOT EXISTS (
            SELECT
              p168.t0_tag AS t0_tag,
              p168.t0_value AS t0_value,
              p168.t1_tag AS t1_tag,
              p168.t1_value AS t1_value,
              p168.t2_tag AS t2_tag,
              p168.t2_value AS t2_value,
              p168.t3_tag AS t3_tag,
              p168.t3_value AS t3_value,
              p168.t4_tag AS t4_tag,
              p168.t4_value AS t4_value,
              p168.t5_tag AS t5_tag,
              p168.t5_value AS t5_value
            FROM
              (
                SELECT
                  p169.t0_tag AS t0_tag,
                  p169.t0_value AS t0_value,
                  p169.t1_tag AS t1_tag,
                  p169.t1_value AS t1_value,
                  p169.t2_tag AS t2_tag,
                  p169.t2_value AS t2_value,
                  p169.t3_tag AS t3_tag,
                  p169.t3_value AS t3_value,
                  p169.t4_tag AS t4_tag,
                  p169.t4_value AS t4_value,
                  p169.t5_tag AS t5_tag,
                  p169.t5_value AS t5_value
                FROM
                  (
                    SELECT
                      p170.t0_tag AS t0_tag,
                      p170.t0_value AS t0_value,
                      p170.t1_tag AS t1_tag,
                      p170.t1_value AS t1_value,
                      p170.t2_tag AS t2_tag,
                      p170.t2_value AS t2_value,
                      p170.t3_tag AS t3_tag,
                      p170.t3_value AS t3_value,
                      p170.t4_tag AS t4_tag,
                      p170.t4_value AS t4_value,
                      p170.t5_tag AS t5_tag,
                      p170.t5_value AS t5_value
                    FROM
                      (
                        SELECT
                          p171.t0_tag AS t0_tag,
                          p171.t0_value AS t0_value,
                          p171.t1_tag AS t1_tag,
                          p171.t1_value AS t1_value,
                          p171.t2_tag AS t2_tag,
                          p171.t2_value AS t2_value,
                          p172.t0_tag AS t3_tag,
                          p172.t0_value AS t3_value,
                          p172.t1_tag AS t4_tag,
                          p172.t1_value AS t4_value,
                          p172.t2_tag AS t5_tag,
                          p172.t2_value AS t5_value
                        FROM
                          (
                            SELECT
                              p9.t5_tag AS t0_tag,
                              p9.t5_value AS t0_value,
                              p9.t6_tag AS t1_tag,
                              p9.t6_value AS t1_value,
                              p9.t1_tag AS t2_tag,
                              p9.t1_value AS t2_value
                            FROM
                              (
                                SELECT
                                  1 AS unit
                              ) AS p173
                          ) AS p171
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value,
                              d.t2_tag AS t2_tag,
                              d.t2_value AS t2_value
                            FROM
                              pg_def_174 AS d
                          ) AS p172
                      ) AS p170
                    WHERE
                      p170.t0_tag = p170.t3_tag
                      AND p170.t0_value = p170.t3_value
                  ) AS p169
                WHERE
                  p169.t1_tag = p169.t4_tag
                  AND p169.t1_value = p169.t4_value
              ) AS p168
            WHERE
              p168.t2_tag = p168.t5_tag
              AND p168.t2_value = p168.t5_value
          )
      ) AS fused_8
    WHERE
      fused_8.t5_tag = 'identity:User'::text
      AND fused_8.t5_value = $3::uuid
      AND fused_8.t6_tag = 'string'::text
      AND fused_8.t6_value = $4::text
  ),
  pg_def_1 AS (
    SELECT
      fused_2.t2_tag AS t0_tag,
      fused_2.t2_value AS t0_value,
      fused_2.t3_tag AS t1_tag,
      fused_2.t3_value AS t1_value,
      fused_2.t1_tag AS t2_tag,
      fused_2.t1_value AS t2_value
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
              p5.t0_tag AS t0_tag,
              p5.t0_value AS t0_value,
              p5.t0_tag AS t1_tag,
              p5.t0_value AS t1_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_6 AS d
              ) AS p5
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
      fused_2.t1_tag = fused_2.t4_tag
      AND fused_2.t1_value = fused_2.t4_value
      AND fused_2.t2_tag = 'identity:User'::text
      AND fused_2.t2_value = $3::uuid
      AND fused_2.t3_tag = 'string'::text
      AND fused_2.t3_value = $4::text
  )
SELECT
  result.t0_tag AS t0_tag,
  result.t0_value::text AS t0_value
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
      AND fused_0.t0_value = $3::uuid
      AND fused_0.t1_tag = 'string'::text
      AND fused_0.t1_value = $4::text
      AND fused_0.t2_tag = 'identity:Item'
  ) AS result
-- Parameters: ["{\"00000000-0000-0000-0000-000000000001\",\"00000000-0000-0000-0000-000000000002\",\"00000000-0000-0000-0000-000000000003\",\"00000000-0000-0000-0000-000000000004\",\"00000000-0000-0000-0000-000000000005\",\"00000000-0000-0000-0000-000000000006\",\"00000000-0000-0000-0000-000000000007\"}","{\"00000000-0000-0000-0000-000000000098\"}","00000000-0000-0000-0000-000000000091","edit"]

RELEASE SAVEPOINT verdict_filter_chunk
-- Parameters: []
