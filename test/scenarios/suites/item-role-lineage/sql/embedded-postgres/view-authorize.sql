WITH RECURSIVE
  pg_def_30 AS (
    SELECT
      p31.t0_tag AS t0_tag,
      p31.t0_value AS t0_value
    FROM
      (
        SELECT
          'identity:Organization'::text AS t0_tag,
          incoming.v0 AS t0_value
        FROM
          unnest($1::uuid[]) AS incoming (v0)
      ) AS p31
    WHERE
      p31.t0_tag = 'identity:Organization'
  ),
  pg_def_32 AS (
    SELECT
      fused_33.t0_tag AS t0_tag,
      fused_33.t0_value AS t0_value
    FROM
      (
        SELECT
          'identity:User'::text AS t0_tag,
          s."user_id" AS t0_value
        FROM
          "public"."active_users" AS s
        WHERE
          s."user_id" IS NOT NULL
      ) AS fused_33
    WHERE
      fused_33.t0_tag = 'identity:User'
      AND fused_33.t0_tag = 'identity:User'::text
      AND fused_33.t0_value = $2::uuid
  ),
  pg_def_34 AS (
    SELECT
      p35.t0_tag AS t0_tag,
      p35.t0_value AS t0_value,
      p35.t1_tag AS t1_tag,
      p35.t1_value AS t1_value
    FROM
      (
        SELECT
          p36.t0_tag AS t0_tag,
          p36.t0_value AS t0_value,
          p36.t1_tag AS t1_tag,
          p36.t1_value AS t1_value
        FROM
          (
            SELECT
              fused_37.t0_tag AS t0_tag,
              fused_37.t0_value AS t0_value,
              fused_37.t1_tag AS t1_tag,
              fused_37.t1_value AS t1_value
            FROM
              (
                SELECT
                  'identity:Item'::text AS t0_tag,
                  s."id" AS t0_value,
                  'identity:Organization'::text AS t1_tag,
                  s."organization_id" AS t1_value
                FROM
                  "public"."items" AS s
                WHERE
                  s."id" IS NOT NULL
                  AND s."organization_id" IS NOT NULL
              ) AS fused_37
            WHERE
              fused_37.t0_tag = 'identity:Item'
              AND fused_37.t1_tag = 'identity:Organization'
          ) AS p36
        WHERE
          EXISTS (
            SELECT
              p38.t0_tag AS t0_tag,
              p38.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_30 AS d
              ) AS p38
            WHERE
              p38.t0_tag = p36.t1_tag
              AND p38.t0_value = p36.t1_value
          )
      ) AS p35
    WHERE
      p35.t0_tag = 'identity:Item'::text
      AND p35.t0_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
  ),
  pg_def_48 AS (
    SELECT
      fused_49.t0_tag AS t0_tag,
      fused_49.t0_value AS t0_value,
      fused_49.t1_tag AS t1_tag,
      fused_49.t1_value AS t1_value
    FROM
      (
        SELECT
          'identity:Item'::text AS t0_tag,
          s."descendant_id" AS t0_value,
          'identity:Item'::text AS t1_tag,
          s."ancestor_id" AS t1_value
        FROM
          "public"."item_lineage" AS s
        WHERE
          s."descendant_id" IS NOT NULL
          AND s."ancestor_id" IS NOT NULL
      ) AS fused_49
    WHERE
      fused_49.t0_tag = 'identity:Item'
      AND fused_49.t0_tag = 'identity:Item'::text
      AND fused_49.t0_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
  ),
  pg_def_56 AS (
    SELECT
      fused_57.t0_tag AS t0_tag,
      fused_57.t0_value AS t0_value,
      fused_57.t1_tag AS t1_tag,
      fused_57.t1_value AS t1_value,
      fused_57.t2_tag AS t2_tag,
      fused_57.t2_value AS t2_value
    FROM
      (
        SELECT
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
      ) AS fused_57
    WHERE
      fused_57.t0_tag = 'identity:User'
      AND fused_57.t0_tag = 'identity:User'::text
      AND fused_57.t0_value = $2::uuid
  ),
  pg_def_58 AS (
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
  pg_def_69 AS (
    SELECT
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
  pg_def_70 AS (
    SELECT
      fused_71.t0_tag AS t0_tag,
      fused_71.t0_value AS t0_value,
      fused_71.t1_tag AS t1_tag,
      fused_71.t1_value AS t1_value,
      fused_71.t2_tag AS t2_tag,
      fused_71.t2_value AS t2_value
    FROM
      (
        SELECT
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
      ) AS fused_71
    WHERE
      fused_71.t0_tag = 'identity:User'
      AND fused_71.t0_tag = 'identity:User'::text
      AND fused_71.t0_value = $2::uuid
  ),
  pg_def_72 AS (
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
  pg_def_83 AS (
    SELECT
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
  pg_def_84 AS (
    SELECT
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
  pg_def_85 AS (
    SELECT
      fused_86.t0_tag AS t0_tag,
      fused_86.t0_value AS t0_value,
      fused_86.t1_tag AS t1_tag,
      fused_86.t1_value AS t1_value
    FROM
      (
        SELECT
          'identity:User'::text AS t0_tag,
          s."user_id" AS t0_value,
          'identity:Profile'::text AS t1_tag,
          s."profile_id" AS t1_value
        FROM
          "public"."linked_profiles" AS s
        WHERE
          s."user_id" IS NOT NULL
          AND s."profile_id" IS NOT NULL
      ) AS fused_86
    WHERE
      fused_86.t0_tag = 'identity:User'
      AND fused_86.t0_tag = 'identity:User'::text
      AND fused_86.t0_value = $2::uuid
  ),
  pg_def_94 AS (
    SELECT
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
  pg_def_95 AS (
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
  pg_def_104 AS (
    SELECT
      fused_105.t0_tag AS t0_tag,
      fused_105.t0_value AS t0_value,
      fused_105.t1_tag AS t1_tag,
      fused_105.t1_value AS t1_value
    FROM
      (
        SELECT
          'identity:Item'::text AS t0_tag,
          s."item_id" AS t0_value,
          'identity:User'::text AS t1_tag,
          s."user_id" AS t1_value
        FROM
          "public"."personal_root_folders" AS s
        WHERE
          s."item_id" IS NOT NULL
          AND s."user_id" IS NOT NULL
      ) AS fused_105
    WHERE
      fused_105.t1_tag = 'identity:User'
      AND fused_105.t1_tag = 'identity:User'::text
      AND fused_105.t1_value = $2::uuid
  ),
  pg_def_107 AS (
    SELECT
      fused_108.t0_tag AS t0_tag,
      fused_108.t0_value AS t0_value,
      fused_108.t1_tag AS t1_tag,
      fused_108.t1_value AS t1_value
    FROM
      (
        SELECT
          'identity:Item'::text AS t0_tag,
          s."item_id" AS t0_value,
          'identity:User'::text AS t1_tag,
          s."user_id" AS t1_value
        FROM
          "public"."archive_root_folders" AS s
        WHERE
          s."item_id" IS NOT NULL
          AND s."user_id" IS NOT NULL
      ) AS fused_108
    WHERE
      fused_108.t1_tag = 'identity:User'
      AND fused_108.t1_tag = 'identity:User'::text
      AND fused_108.t1_value = $2::uuid
  ),
  pg_def_116 AS (
    SELECT
      p117.t0_tag AS t0_tag,
      p117.t0_value AS t0_value,
      p117.t1_tag AS t1_tag,
      p117.t1_value AS t1_value,
      p117.t2_tag AS t2_tag,
      p117.t2_value AS t2_value
    FROM
      (
        SELECT
          p118.t0_tag AS t0_tag,
          p118.t0_value AS t0_value,
          p118.t1_tag AS t1_tag,
          p118.t1_value AS t1_value,
          p118.t2_tag AS t2_tag,
          p118.t2_value AS t2_value
        FROM
          (
            SELECT
              fused_119.t0_tag AS t0_tag,
              fused_119.t0_value AS t0_value,
              fused_119.t1_tag AS t1_tag,
              fused_119.t1_value AS t1_value,
              fused_119.t2_tag AS t2_tag,
              fused_119.t2_value AS t2_value
            FROM
              (
                SELECT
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
              ) AS fused_119
            WHERE
              fused_119.t1_tag = 'string'
              AND fused_119.t2_tag = 'identity:Organization'
              AND fused_119.t1_tag = 'string'::text
              AND fused_119.t1_value = 'org_files'::text
          ) AS p118
        WHERE
          EXISTS (
            SELECT
              p120.t0_tag AS t0_tag,
              p120.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_30 AS d
              ) AS p120
            WHERE
              p120.t0_tag = p118.t2_tag
              AND p120.t0_value = p118.t2_value
          )
      ) AS p117
    WHERE
      p117.t1_tag = 'string'::text
      AND p117.t1_value = 'org_files'::text
  ),
  pg_def_131 AS (
    SELECT
      p132.t0_tag AS t0_tag,
      p132.t0_value AS t0_value,
      p132.t1_tag AS t1_tag,
      p132.t1_value AS t1_value,
      p132.t2_tag AS t2_tag,
      p132.t2_value AS t2_value
    FROM
      (
        SELECT
          p133.t0_tag AS t0_tag,
          p133.t0_value AS t0_value,
          p133.t1_tag AS t1_tag,
          p133.t1_value AS t1_value,
          p133.t2_tag AS t2_tag,
          p133.t2_value AS t2_value
        FROM
          (
            SELECT
              fused_134.t0_tag AS t0_tag,
              fused_134.t0_value AS t0_value,
              fused_134.t1_tag AS t1_tag,
              fused_134.t1_value AS t1_value,
              fused_134.t2_tag AS t2_tag,
              fused_134.t2_value AS t2_value
            FROM
              (
                SELECT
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
              ) AS fused_134
            WHERE
              fused_134.t0_tag = 'identity:User'
              AND fused_134.t2_tag = 'identity:Organization'
          ) AS p133
        WHERE
          EXISTS (
            SELECT
              p135.t0_tag AS t0_tag,
              p135.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_30 AS d
              ) AS p135
            WHERE
              p135.t0_tag = p133.t2_tag
              AND p135.t0_value = p133.t2_value
          )
      ) AS p132
    WHERE
      p132.t0_tag = 'identity:User'::text
      AND p132.t0_value = $2::uuid
  ),
  pg_def_136 AS (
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
  pg_def_121 AS (
    SELECT
      p122.t0_tag AS t0_tag,
      p122.t0_value AS t0_value,
      p122.t1_tag AS t1_tag,
      p122.t1_value AS t1_value
    FROM
      (
        SELECT
          p123.t0_tag AS t0_tag,
          p123.t0_value AS t0_value,
          p123.t1_tag AS t1_tag,
          p123.t1_value AS t1_value
        FROM
          (
            SELECT
              p124.t0_tag AS t0_tag,
              p124.t0_value AS t0_value,
              p124.t1_tag AS t1_tag,
              p124.t1_value AS t1_value
            FROM
              (
                SELECT
                  p125.t0_tag AS t0_tag,
                  p125.t0_value AS t0_value,
                  p125.t1_tag AS t1_tag,
                  p125.t1_value AS t1_value
                FROM
                  (
                    SELECT
                      p126.t0_tag AS t0_tag,
                      p126.t0_value AS t0_value,
                      p126.t1_tag AS t1_tag,
                      p126.t1_value AS t1_value
                    FROM
                      (
                        SELECT
                          fused_127.t3_tag AS t0_tag,
                          fused_127.t3_value AS t0_value,
                          fused_127.t5_tag AS t1_tag,
                          fused_127.t5_value AS t1_value
                        FROM
                          (
                            SELECT
                              p128.t0_tag AS t0_tag,
                              p128.t0_value AS t0_value,
                              p128.t1_tag AS t1_tag,
                              p128.t1_value AS t1_value,
                              p128.t2_tag AS t2_tag,
                              p128.t2_value AS t2_value,
                              p128.t3_tag AS t3_tag,
                              p128.t3_value AS t3_value,
                              p128.t4_tag AS t4_tag,
                              p128.t4_value AS t4_value,
                              p128.t5_tag AS t5_tag,
                              p128.t5_value AS t5_value,
                              p129.t0_tag AS t6_tag,
                              p129.t0_value AS t6_value
                            FROM
                              (
                                SELECT
                                  fused_130.t0_tag AS t0_tag,
                                  fused_130.t0_value AS t0_value,
                                  fused_130.t1_tag AS t1_tag,
                                  fused_130.t1_value AS t1_value,
                                  fused_130.t2_tag AS t2_tag,
                                  fused_130.t2_value AS t2_value,
                                  fused_130.t0_tag AS t3_tag,
                                  fused_130.t0_value AS t3_value,
                                  fused_130.t1_tag AS t4_tag,
                                  fused_130.t1_value AS t4_value,
                                  fused_130.t2_tag AS t5_tag,
                                  fused_130.t2_value AS t5_value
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
                                      pg_def_131 AS d
                                  ) AS fused_130
                              ) AS p128
                              CROSS JOIN LATERAL (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value
                                FROM
                                  pg_def_136 AS d
                              ) AS p129
                          ) AS fused_127
                        WHERE
                          fused_127.t4_tag = fused_127.t6_tag
                          AND fused_127.t4_value = fused_127.t6_value
                      ) AS p126
                  ) AS p125
                WHERE
                  p125.t0_tag = 'identity:User'
              ) AS p124
            WHERE
              p124.t1_tag = 'identity:Organization'
          ) AS p123
        WHERE
          EXISTS (
            SELECT
              p137.t0_tag AS t0_tag,
              p137.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_30 AS d
              ) AS p137
            WHERE
              p137.t0_tag = p123.t1_tag
              AND p137.t0_value = p123.t1_value
          )
      ) AS p122
    WHERE
      p122.t0_tag = 'identity:User'::text
      AND p122.t0_value = $2::uuid
  ),
  pg_def_145 AS (
    SELECT
      p146.t0_tag AS t0_tag,
      p146.t0_value AS t0_value,
      p146.t1_tag AS t1_tag,
      p146.t1_value AS t1_value,
      p146.t2_tag AS t2_tag,
      p146.t2_value AS t2_value
    FROM
      (
        SELECT
          p147.t0_tag AS t0_tag,
          p147.t0_value AS t0_value,
          p147.t1_tag AS t1_tag,
          p147.t1_value AS t1_value,
          p147.t2_tag AS t2_tag,
          p147.t2_value AS t2_value
        FROM
          (
            SELECT
              fused_148.t0_tag AS t0_tag,
              fused_148.t0_value AS t0_value,
              fused_148.t1_tag AS t1_tag,
              fused_148.t1_value AS t1_value,
              fused_148.t2_tag AS t2_tag,
              fused_148.t2_value AS t2_value
            FROM
              (
                SELECT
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
              ) AS fused_148
            WHERE
              fused_148.t1_tag = 'string'
              AND fused_148.t2_tag = 'identity:Organization'
              AND fused_148.t1_tag = 'string'::text
              AND fused_148.t1_value = 'shared_templates'::text
          ) AS p147
        WHERE
          EXISTS (
            SELECT
              p149.t0_tag AS t0_tag,
              p149.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_30 AS d
              ) AS p149
            WHERE
              p149.t0_tag = p147.t2_tag
              AND p149.t0_value = p147.t2_value
          )
      ) AS p146
    WHERE
      p146.t1_tag = 'string'::text
      AND p146.t1_value = 'shared_templates'::text
  ),
  pg_def_160 AS (
    SELECT
      p161.t0_tag AS t0_tag,
      p161.t0_value AS t0_value,
      p161.t1_tag AS t1_tag,
      p161.t1_value AS t1_value,
      p161.t2_tag AS t2_tag,
      p161.t2_value AS t2_value
    FROM
      (
        SELECT
          p162.t0_tag AS t0_tag,
          p162.t0_value AS t0_value,
          p162.t1_tag AS t1_tag,
          p162.t1_value AS t1_value,
          p162.t2_tag AS t2_tag,
          p162.t2_value AS t2_value
        FROM
          (
            SELECT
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
          ) AS p162
        WHERE
          p162.t2_tag = 'identity:Organization'
      ) AS p161
    WHERE
      EXISTS (
        SELECT
          p163.t0_tag AS t0_tag,
          p163.t0_value AS t0_value
        FROM
          (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value
            FROM
              pg_def_30 AS d
          ) AS p163
        WHERE
          p163.t0_tag = p161.t2_tag
          AND p163.t0_value = p161.t2_value
      )
  ),
  pg_def_164 AS (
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
  pg_def_172 AS (
    SELECT
      p173.t0_tag AS t0_tag,
      p173.t0_value AS t0_value,
      p173.t1_tag AS t1_tag,
      p173.t1_value AS t1_value,
      p173.t2_tag AS t2_tag,
      p173.t2_value AS t2_value
    FROM
      (
        SELECT
          p174.t0_tag AS t0_tag,
          p174.t0_value AS t0_value,
          p174.t1_tag AS t1_tag,
          p174.t1_value AS t1_value,
          p174.t2_tag AS t2_tag,
          p174.t2_value AS t2_value
        FROM
          (
            SELECT
              fused_175.t0_tag AS t0_tag,
              fused_175.t0_value AS t0_value,
              fused_175.t1_tag AS t1_tag,
              fused_175.t1_value AS t1_value,
              fused_175.t2_tag AS t2_tag,
              fused_175.t2_value AS t2_value
            FROM
              (
                SELECT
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
              ) AS fused_175
            WHERE
              fused_175.t1_tag = 'string'
              AND fused_175.t2_tag = 'identity:Organization'
              AND fused_175.t1_tag = 'string'::text
              AND fused_175.t1_value = 'workspaces'::text
          ) AS p174
        WHERE
          EXISTS (
            SELECT
              p176.t0_tag AS t0_tag,
              p176.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_30 AS d
              ) AS p176
            WHERE
              p176.t0_tag = p174.t2_tag
              AND p176.t0_value = p174.t2_value
          )
      ) AS p173
    WHERE
      p173.t1_tag = 'string'::text
      AND p173.t1_value = 'workspaces'::text
  ),
  pg_def_177 AS (
    SELECT
      p178.t0_tag AS t0_tag,
      p178.t0_value AS t0_value,
      p178.t1_tag AS t1_tag,
      p178.t1_value AS t1_value
    FROM
      (
        SELECT
          p179.t0_tag AS t0_tag,
          p179.t0_value AS t0_value,
          p179.t1_tag AS t1_tag,
          p179.t1_value AS t1_value
        FROM
          (
            SELECT
              p180.t0_tag AS t0_tag,
              p180.t0_value AS t0_value,
              p180.t1_tag AS t1_tag,
              p180.t1_value AS t1_value
            FROM
              (
                SELECT
                  p181.t0_tag AS t0_tag,
                  p181.t0_value AS t0_value,
                  p181.t1_tag AS t1_tag,
                  p181.t1_value AS t1_value
                FROM
                  (
                    SELECT
                      p182.t0_tag AS t0_tag,
                      p182.t0_value AS t0_value,
                      p182.t1_tag AS t1_tag,
                      p182.t1_value AS t1_value
                    FROM
                      (
                        SELECT
                          fused_183.t0_tag AS t0_tag,
                          fused_183.t0_value AS t0_value,
                          fused_183.t2_tag AS t1_tag,
                          fused_183.t2_value AS t1_value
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
                              pg_def_131 AS d
                          ) AS fused_183
                      ) AS p182
                  ) AS p181
                WHERE
                  p181.t0_tag = 'identity:User'
              ) AS p180
            WHERE
              p180.t1_tag = 'identity:Organization'
          ) AS p179
        WHERE
          EXISTS (
            SELECT
              p184.t0_tag AS t0_tag,
              p184.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_30 AS d
              ) AS p184
            WHERE
              p184.t0_tag = p179.t1_tag
              AND p184.t0_value = p179.t1_value
          )
      ) AS p178
    WHERE
      p178.t0_tag = 'identity:User'::text
      AND p178.t0_value = $2::uuid
  ),
  pg_def_192 AS (
    SELECT
      p193.t0_tag AS t0_tag,
      p193.t0_value AS t0_value,
      p193.t1_tag AS t1_tag,
      p193.t1_value AS t1_value
    FROM
      (
        SELECT
          p194.t0_tag AS t0_tag,
          p194.t0_value AS t0_value,
          p194.t1_tag AS t1_tag,
          p194.t1_value AS t1_value
        FROM
          (
            SELECT
              'identity:Item'::text AS t0_tag,
              s."item_id" AS t0_value,
              'identity:Organization'::text AS t1_tag,
              s."organization_id" AS t1_value
            FROM
              "public"."organization_system_folders" AS s
            WHERE
              s."item_id" IS NOT NULL
              AND s."organization_id" IS NOT NULL
          ) AS p194
        WHERE
          p194.t1_tag = 'identity:Organization'
      ) AS p193
    WHERE
      EXISTS (
        SELECT
          p195.t0_tag AS t0_tag,
          p195.t0_value AS t0_value
        FROM
          (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value
            FROM
              pg_def_30 AS d
          ) AS p195
        WHERE
          p195.t0_tag = p193.t1_tag
          AND p195.t0_value = p193.t1_value
      )
  ),
  pg_def_50 AS (
    SELECT
      fused_51.t0_tag AS t0_tag,
      fused_51.t0_value AS t0_value,
      fused_51.t1_tag AS t1_tag,
      fused_51.t1_value AS t1_value,
      fused_51.t2_tag AS t2_tag,
      fused_51.t2_value AS t2_value
    FROM
      (
        (
          SELECT
            fused_52.t3_tag AS t0_tag,
            fused_52.t3_value AS t0_value,
            fused_52.t4_tag AS t1_tag,
            fused_52.t4_value AS t1_value,
            fused_52.t5_tag AS t2_tag,
            fused_52.t5_value AS t2_value
          FROM
            (
              SELECT
                p53.t0_tag AS t0_tag,
                p53.t0_value AS t0_value,
                p53.t1_tag AS t1_tag,
                p53.t1_value AS t1_value,
                p53.t2_tag AS t2_tag,
                p53.t2_value AS t2_value,
                p53.t3_tag AS t3_tag,
                p53.t3_value AS t3_value,
                p53.t4_tag AS t4_tag,
                p53.t4_value AS t4_value,
                p53.t5_tag AS t5_tag,
                p53.t5_value AS t5_value,
                p54.t0_tag AS t6_tag,
                p54.t0_value AS t6_value
              FROM
                (
                  SELECT
                    fused_55.t0_tag AS t0_tag,
                    fused_55.t0_value AS t0_value,
                    fused_55.t1_tag AS t1_tag,
                    fused_55.t1_value AS t1_value,
                    fused_55.t2_tag AS t2_tag,
                    fused_55.t2_value AS t2_value,
                    fused_55.t0_tag AS t3_tag,
                    fused_55.t0_value AS t3_value,
                    fused_55.t1_tag AS t4_tag,
                    fused_55.t1_value AS t4_value,
                    fused_55.t2_tag AS t5_tag,
                    fused_55.t2_value AS t5_value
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
                        pg_def_56 AS d
                    ) AS fused_55
                ) AS p53
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_58 AS d
                ) AS p54
            ) AS fused_52
          WHERE
            fused_52.t4_tag = fused_52.t6_tag
            AND fused_52.t4_value = fused_52.t6_value
        )
        UNION ALL
        (
          SELECT
            fused_59.t10_tag AS t0_tag,
            fused_59.t10_value AS t0_value,
            fused_59.t4_tag AS t1_tag,
            fused_59.t4_value AS t1_value,
            fused_59.t3_tag AS t2_tag,
            fused_59.t3_value AS t2_value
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
                p60.t6_tag AS t6_tag,
                p60.t6_value AS t6_value,
                p60.t7_tag AS t7_tag,
                p60.t7_value AS t7_value,
                p60.t8_tag AS t8_tag,
                p60.t8_value AS t8_value,
                p60.t9_tag AS t9_tag,
                p60.t9_value AS t9_value,
                p60.t10_tag AS t10_tag,
                p60.t10_value AS t10_value,
                p60.t11_tag AS t11_tag,
                p60.t11_value AS t11_value,
                p61.t0_tag AS t12_tag,
                p61.t0_value AS t12_value
              FROM
                (
                  SELECT
                    fused_62.t0_tag AS t0_tag,
                    fused_62.t0_value AS t0_value,
                    fused_62.t1_tag AS t1_tag,
                    fused_62.t1_value AS t1_value,
                    fused_62.t2_tag AS t2_tag,
                    fused_62.t2_value AS t2_value,
                    fused_62.t3_tag AS t3_tag,
                    fused_62.t3_value AS t3_value,
                    fused_62.t4_tag AS t4_tag,
                    fused_62.t4_value AS t4_value,
                    fused_62.t5_tag AS t5_tag,
                    fused_62.t5_value AS t5_value,
                    fused_62.t6_tag AS t6_tag,
                    fused_62.t6_value AS t6_value,
                    fused_62.t7_tag AS t7_tag,
                    fused_62.t7_value AS t7_value,
                    fused_62.t8_tag AS t8_tag,
                    fused_62.t8_value AS t8_value,
                    fused_62.t9_tag AS t9_tag,
                    fused_62.t9_value AS t9_value,
                    fused_62.t7_tag AS t10_tag,
                    fused_62.t7_value AS t10_value,
                    fused_62.t8_tag AS t11_tag,
                    fused_62.t8_value AS t11_value
                  FROM
                    (
                      SELECT
                        p63.t0_tag AS t0_tag,
                        p63.t0_value AS t0_value,
                        p63.t1_tag AS t1_tag,
                        p63.t1_value AS t1_value,
                        p63.t2_tag AS t2_tag,
                        p63.t2_value AS t2_value,
                        p63.t3_tag AS t3_tag,
                        p63.t3_value AS t3_value,
                        p63.t4_tag AS t4_tag,
                        p63.t4_value AS t4_value,
                        p63.t5_tag AS t5_tag,
                        p63.t5_value AS t5_value,
                        p63.t6_tag AS t6_tag,
                        p63.t6_value AS t6_value,
                        p64.t0_tag AS t7_tag,
                        p64.t0_value AS t7_value,
                        p64.t1_tag AS t8_tag,
                        p64.t1_value AS t8_value,
                        p64.t2_tag AS t9_tag,
                        p64.t2_value AS t9_value
                      FROM
                        (
                          SELECT
                            p65.t0_tag AS t0_tag,
                            p65.t0_value AS t0_value,
                            p65.t1_tag AS t1_tag,
                            p65.t1_value AS t1_value,
                            p65.t2_tag AS t2_tag,
                            p65.t2_value AS t2_value,
                            p65.t3_tag AS t3_tag,
                            p65.t3_value AS t3_value,
                            p65.t4_tag AS t4_tag,
                            p65.t4_value AS t4_value,
                            p65.t5_tag AS t5_tag,
                            p65.t5_value AS t5_value,
                            p65.t6_tag AS t6_tag,
                            p65.t6_value AS t6_value
                          FROM
                            (
                              SELECT
                                p66.t0_tag AS t0_tag,
                                p66.t0_value AS t0_value,
                                p66.t1_tag AS t1_tag,
                                p66.t1_value AS t1_value,
                                p66.t2_tag AS t2_tag,
                                p66.t2_value AS t2_value,
                                p66.t3_tag AS t3_tag,
                                p66.t3_value AS t3_value,
                                p66.t4_tag AS t4_tag,
                                p66.t4_value AS t4_value,
                                p66.t5_tag AS t5_tag,
                                p66.t5_value AS t5_value,
                                p67.t0_tag AS t6_tag,
                                p67.t0_value AS t6_value
                              FROM
                                (
                                  SELECT
                                    fused_68.t0_tag AS t0_tag,
                                    fused_68.t0_value AS t0_value,
                                    fused_68.t1_tag AS t1_tag,
                                    fused_68.t1_value AS t1_value,
                                    fused_68.t2_tag AS t2_tag,
                                    fused_68.t2_value AS t2_value,
                                    fused_68.t0_tag AS t3_tag,
                                    fused_68.t0_value AS t3_value,
                                    fused_68.t1_tag AS t4_tag,
                                    fused_68.t1_value AS t4_value,
                                    fused_68.t2_tag AS t5_tag,
                                    fused_68.t2_value AS t5_value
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
                                        pg_def_69 AS d
                                    ) AS fused_68
                                ) AS p66
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_58 AS d
                                ) AS p67
                            ) AS p65
                          WHERE
                            p65.t4_tag = p65.t6_tag
                            AND p65.t4_value = p65.t6_value
                        ) AS p63
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_70 AS d
                        ) AS p64
                    ) AS fused_62
                  WHERE
                    fused_62.t5_tag = fused_62.t9_tag
                    AND fused_62.t5_value = fused_62.t9_value
                ) AS p60
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_72 AS d
                ) AS p61
            ) AS fused_59
          WHERE
            fused_59.t11_tag = fused_59.t12_tag
            AND fused_59.t11_value = fused_59.t12_value
        )
        UNION ALL
        (
          SELECT
            fused_73.t10_tag AS t0_tag,
            fused_73.t10_value AS t0_value,
            fused_73.t4_tag AS t1_tag,
            fused_73.t4_value AS t1_value,
            fused_73.t3_tag AS t2_tag,
            fused_73.t3_value AS t2_value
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
                p74.t6_tag AS t6_tag,
                p74.t6_value AS t6_value,
                p74.t7_tag AS t7_tag,
                p74.t7_value AS t7_value,
                p74.t8_tag AS t8_tag,
                p74.t8_value AS t8_value,
                p74.t9_tag AS t9_tag,
                p74.t9_value AS t9_value,
                p75.t0_tag AS t10_tag,
                p75.t0_value AS t10_value,
                p75.t1_tag AS t11_tag,
                p75.t1_value AS t11_value
              FROM
                (
                  SELECT
                    fused_76.t0_tag AS t0_tag,
                    fused_76.t0_value AS t0_value,
                    fused_76.t1_tag AS t1_tag,
                    fused_76.t1_value AS t1_value,
                    fused_76.t2_tag AS t2_tag,
                    fused_76.t2_value AS t2_value,
                    fused_76.t3_tag AS t3_tag,
                    fused_76.t3_value AS t3_value,
                    fused_76.t4_tag AS t4_tag,
                    fused_76.t4_value AS t4_value,
                    fused_76.t5_tag AS t5_tag,
                    fused_76.t5_value AS t5_value,
                    fused_76.t6_tag AS t6_tag,
                    fused_76.t6_value AS t6_value,
                    fused_76.t7_tag AS t7_tag,
                    fused_76.t7_value AS t7_value,
                    fused_76.t8_tag AS t8_tag,
                    fused_76.t8_value AS t8_value,
                    fused_76.t7_tag AS t9_tag,
                    fused_76.t7_value AS t9_value
                  FROM
                    (
                      SELECT
                        p77.t0_tag AS t0_tag,
                        p77.t0_value AS t0_value,
                        p77.t1_tag AS t1_tag,
                        p77.t1_value AS t1_value,
                        p77.t2_tag AS t2_tag,
                        p77.t2_value AS t2_value,
                        p77.t3_tag AS t3_tag,
                        p77.t3_value AS t3_value,
                        p77.t4_tag AS t4_tag,
                        p77.t4_value AS t4_value,
                        p77.t5_tag AS t5_tag,
                        p77.t5_value AS t5_value,
                        p77.t6_tag AS t6_tag,
                        p77.t6_value AS t6_value,
                        p78.t0_tag AS t7_tag,
                        p78.t0_value AS t7_value,
                        p78.t1_tag AS t8_tag,
                        p78.t1_value AS t8_value
                      FROM
                        (
                          SELECT
                            p79.t0_tag AS t0_tag,
                            p79.t0_value AS t0_value,
                            p79.t1_tag AS t1_tag,
                            p79.t1_value AS t1_value,
                            p79.t2_tag AS t2_tag,
                            p79.t2_value AS t2_value,
                            p79.t3_tag AS t3_tag,
                            p79.t3_value AS t3_value,
                            p79.t4_tag AS t4_tag,
                            p79.t4_value AS t4_value,
                            p79.t5_tag AS t5_tag,
                            p79.t5_value AS t5_value,
                            p79.t6_tag AS t6_tag,
                            p79.t6_value AS t6_value
                          FROM
                            (
                              SELECT
                                p80.t0_tag AS t0_tag,
                                p80.t0_value AS t0_value,
                                p80.t1_tag AS t1_tag,
                                p80.t1_value AS t1_value,
                                p80.t2_tag AS t2_tag,
                                p80.t2_value AS t2_value,
                                p80.t3_tag AS t3_tag,
                                p80.t3_value AS t3_value,
                                p80.t4_tag AS t4_tag,
                                p80.t4_value AS t4_value,
                                p80.t5_tag AS t5_tag,
                                p80.t5_value AS t5_value,
                                p81.t0_tag AS t6_tag,
                                p81.t0_value AS t6_value
                              FROM
                                (
                                  SELECT
                                    fused_82.t0_tag AS t0_tag,
                                    fused_82.t0_value AS t0_value,
                                    fused_82.t1_tag AS t1_tag,
                                    fused_82.t1_value AS t1_value,
                                    fused_82.t2_tag AS t2_tag,
                                    fused_82.t2_value AS t2_value,
                                    fused_82.t0_tag AS t3_tag,
                                    fused_82.t0_value AS t3_value,
                                    fused_82.t1_tag AS t4_tag,
                                    fused_82.t1_value AS t4_value,
                                    fused_82.t2_tag AS t5_tag,
                                    fused_82.t2_value AS t5_value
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
                                        pg_def_83 AS d
                                    ) AS fused_82
                                ) AS p80
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_58 AS d
                                ) AS p81
                            ) AS p79
                          WHERE
                            p79.t4_tag = p79.t6_tag
                            AND p79.t4_value = p79.t6_value
                        ) AS p77
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value
                          FROM
                            pg_def_84 AS d
                        ) AS p78
                    ) AS fused_76
                  WHERE
                    fused_76.t5_tag = fused_76.t8_tag
                    AND fused_76.t5_value = fused_76.t8_value
                ) AS p74
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_85 AS d
                ) AS p75
            ) AS fused_73
          WHERE
            fused_73.t9_tag = fused_73.t11_tag
            AND fused_73.t9_value = fused_73.t11_value
        )
        UNION ALL
        (
          SELECT
            fused_87.t7_tag AS t0_tag,
            fused_87.t7_value AS t0_value,
            'string'::text AS t1_tag,
            'editor'::text COLLATE "C" AS t1_value,
            fused_87.t2_tag AS t2_tag,
            fused_87.t2_value AS t2_value
          FROM
            (
              SELECT
                p88.t0_tag AS t0_tag,
                p88.t0_value AS t0_value,
                p88.t1_tag AS t1_tag,
                p88.t1_value AS t1_value,
                p88.t2_tag AS t2_tag,
                p88.t2_value AS t2_value,
                p88.t3_tag AS t3_tag,
                p88.t3_value AS t3_value,
                p88.t4_tag AS t4_tag,
                p88.t4_value AS t4_value,
                p88.t5_tag AS t5_tag,
                p88.t5_value AS t5_value,
                p88.t6_tag AS t6_tag,
                p88.t6_value AS t6_value,
                p88.t7_tag AS t7_tag,
                p88.t7_value AS t7_value,
                p88.t8_tag AS t8_tag,
                p88.t8_value AS t8_value,
                p89.t0_tag AS t9_tag,
                p89.t0_value AS t9_value
              FROM
                (
                  SELECT
                    fused_90.t0_tag AS t0_tag,
                    fused_90.t0_value AS t0_value,
                    fused_90.t1_tag AS t1_tag,
                    fused_90.t1_value AS t1_value,
                    fused_90.t2_tag AS t2_tag,
                    fused_90.t2_value AS t2_value,
                    fused_90.t3_tag AS t3_tag,
                    fused_90.t3_value AS t3_value,
                    fused_90.t4_tag AS t4_tag,
                    fused_90.t4_value AS t4_value,
                    fused_90.t5_tag AS t5_tag,
                    fused_90.t5_value AS t5_value,
                    fused_90.t6_tag AS t6_tag,
                    fused_90.t6_value AS t6_value,
                    fused_90.t4_tag AS t7_tag,
                    fused_90.t4_value AS t7_value,
                    fused_90.t5_tag AS t8_tag,
                    fused_90.t5_value AS t8_value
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
                        p92.t0_tag AS t4_tag,
                        p92.t0_value AS t4_value,
                        p92.t1_tag AS t5_tag,
                        p92.t1_value AS t5_value,
                        p92.t2_tag AS t6_tag,
                        p92.t2_value AS t6_value
                      FROM
                        (
                          SELECT
                            fused_93.t0_tag AS t0_tag,
                            fused_93.t0_value AS t0_value,
                            fused_93.t1_tag AS t1_tag,
                            fused_93.t1_value AS t1_value,
                            fused_93.t0_tag AS t2_tag,
                            fused_93.t0_value AS t2_value,
                            fused_93.t1_tag AS t3_tag,
                            fused_93.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_94 AS d
                            ) AS fused_93
                        ) AS p91
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_70 AS d
                        ) AS p92
                    ) AS fused_90
                  WHERE
                    fused_90.t3_tag = fused_90.t6_tag
                    AND fused_90.t3_value = fused_90.t6_value
                ) AS p88
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_95 AS d
                ) AS p89
            ) AS fused_87
          WHERE
            fused_87.t8_tag = fused_87.t9_tag
            AND fused_87.t8_value = fused_87.t9_value
        )
        UNION ALL
        (
          SELECT
            fused_96.t7_tag AS t0_tag,
            fused_96.t7_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_96.t2_tag AS t2_tag,
            fused_96.t2_value AS t2_value
          FROM
            (
              SELECT
                p97.t0_tag AS t0_tag,
                p97.t0_value AS t0_value,
                p97.t1_tag AS t1_tag,
                p97.t1_value AS t1_value,
                p97.t2_tag AS t2_tag,
                p97.t2_value AS t2_value,
                p97.t3_tag AS t3_tag,
                p97.t3_value AS t3_value,
                p97.t4_tag AS t4_tag,
                p97.t4_value AS t4_value,
                p97.t5_tag AS t5_tag,
                p97.t5_value AS t5_value,
                p97.t6_tag AS t6_tag,
                p97.t6_value AS t6_value,
                p97.t7_tag AS t7_tag,
                p97.t7_value AS t7_value,
                p97.t8_tag AS t8_tag,
                p97.t8_value AS t8_value,
                p98.t0_tag AS t9_tag,
                p98.t0_value AS t9_value
              FROM
                (
                  SELECT
                    fused_99.t0_tag AS t0_tag,
                    fused_99.t0_value AS t0_value,
                    fused_99.t1_tag AS t1_tag,
                    fused_99.t1_value AS t1_value,
                    fused_99.t2_tag AS t2_tag,
                    fused_99.t2_value AS t2_value,
                    fused_99.t3_tag AS t3_tag,
                    fused_99.t3_value AS t3_value,
                    fused_99.t4_tag AS t4_tag,
                    fused_99.t4_value AS t4_value,
                    fused_99.t5_tag AS t5_tag,
                    fused_99.t5_value AS t5_value,
                    fused_99.t6_tag AS t6_tag,
                    fused_99.t6_value AS t6_value,
                    fused_99.t4_tag AS t7_tag,
                    fused_99.t4_value AS t7_value,
                    fused_99.t5_tag AS t8_tag,
                    fused_99.t5_value AS t8_value
                  FROM
                    (
                      SELECT
                        p100.t0_tag AS t0_tag,
                        p100.t0_value AS t0_value,
                        p100.t1_tag AS t1_tag,
                        p100.t1_value AS t1_value,
                        p100.t2_tag AS t2_tag,
                        p100.t2_value AS t2_value,
                        p100.t3_tag AS t3_tag,
                        p100.t3_value AS t3_value,
                        p101.t0_tag AS t4_tag,
                        p101.t0_value AS t4_value,
                        p101.t1_tag AS t5_tag,
                        p101.t1_value AS t5_value,
                        p101.t2_tag AS t6_tag,
                        p101.t2_value AS t6_value
                      FROM
                        (
                          SELECT
                            fused_102.t0_tag AS t0_tag,
                            fused_102.t0_value AS t0_value,
                            fused_102.t1_tag AS t1_tag,
                            fused_102.t1_value AS t1_value,
                            fused_102.t0_tag AS t2_tag,
                            fused_102.t0_value AS t2_value,
                            fused_102.t1_tag AS t3_tag,
                            fused_102.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_94 AS d
                            ) AS fused_102
                        ) AS p100
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_70 AS d
                        ) AS p101
                    ) AS fused_99
                  WHERE
                    fused_99.t3_tag = fused_99.t6_tag
                    AND fused_99.t3_value = fused_99.t6_value
                ) AS p97
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_72 AS d
                ) AS p98
            ) AS fused_96
          WHERE
            fused_96.t8_tag = fused_96.t9_tag
            AND fused_96.t8_value = fused_96.t9_value
        )
        UNION ALL
        (
          SELECT
            fused_103.t1_tag AS t0_tag,
            fused_103.t1_value AS t0_value,
            'string'::text AS t1_tag,
            'editor'::text COLLATE "C" AS t1_value,
            fused_103.t0_tag AS t2_tag,
            fused_103.t0_value AS t2_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value,
                d.t1_tag AS t1_tag,
                d.t1_value AS t1_value
              FROM
                pg_def_104 AS d
            ) AS fused_103
        )
        UNION ALL
        (
          SELECT
            fused_106.t1_tag AS t0_tag,
            fused_106.t1_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_106.t0_tag AS t2_tag,
            fused_106.t0_value AS t2_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value,
                d.t1_tag AS t1_tag,
                d.t1_value AS t1_value
              FROM
                pg_def_107 AS d
            ) AS fused_106
        )
        UNION ALL
        (
          SELECT
            fused_109.t6_tag AS t0_tag,
            fused_109.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'viewer'::text COLLATE "C" AS t1_value,
            fused_109.t5_tag AS t2_tag,
            fused_109.t5_value AS t2_value
          FROM
            (
              SELECT
                p110.t0_tag AS t0_tag,
                p110.t0_value AS t0_value,
                p110.t1_tag AS t1_tag,
                p110.t1_value AS t1_value,
                p110.t2_tag AS t2_tag,
                p110.t2_value AS t2_value,
                p110.t3_tag AS t3_tag,
                p110.t3_value AS t3_value,
                p110.t4_tag AS t4_tag,
                p110.t4_value AS t4_value,
                p110.t5_tag AS t5_tag,
                p110.t5_value AS t5_value,
                p111.t0_tag AS t6_tag,
                p111.t0_value AS t6_value,
                p111.t1_tag AS t7_tag,
                p111.t1_value AS t7_value
              FROM
                (
                  SELECT
                    fused_112.t0_tag AS t0_tag,
                    fused_112.t0_value AS t0_value,
                    fused_112.t1_tag AS t1_tag,
                    fused_112.t1_value AS t1_value,
                    fused_112.t2_tag AS t2_tag,
                    fused_112.t2_value AS t2_value,
                    fused_112.t3_tag AS t3_tag,
                    fused_112.t3_value AS t3_value,
                    fused_112.t4_tag AS t4_tag,
                    fused_112.t4_value AS t4_value,
                    fused_112.t2_tag AS t5_tag,
                    fused_112.t2_value AS t5_value
                  FROM
                    (
                      SELECT
                        p113.t0_tag AS t0_tag,
                        p113.t0_value AS t0_value,
                        p113.t1_tag AS t1_tag,
                        p113.t1_value AS t1_value,
                        p114.t0_tag AS t2_tag,
                        p114.t0_value AS t2_value,
                        p114.t1_tag AS t3_tag,
                        p114.t1_value AS t3_value,
                        p114.t2_tag AS t4_tag,
                        p114.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p115.t0_tag AS t0_tag,
                            p115.t0_value AS t0_value,
                            p115.t0_tag AS t1_tag,
                            p115.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_30 AS d
                            ) AS p115
                        ) AS p113
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_116 AS d
                        ) AS p114
                    ) AS fused_112
                  WHERE
                    fused_112.t3_tag = 'string'::text
                    AND fused_112.t3_value = 'org_files'::text
                    AND fused_112.t1_tag = fused_112.t4_tag
                    AND fused_112.t1_value = fused_112.t4_value
                ) AS p110
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_121 AS d
                ) AS p111
            ) AS fused_109
          WHERE
            fused_109.t1_tag = fused_109.t7_tag
            AND fused_109.t1_value = fused_109.t7_value
            AND fused_109.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_138.t6_tag AS t0_tag,
            fused_138.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'editor'::text COLLATE "C" AS t1_value,
            fused_138.t5_tag AS t2_tag,
            fused_138.t5_value AS t2_value
          FROM
            (
              SELECT
                p139.t0_tag AS t0_tag,
                p139.t0_value AS t0_value,
                p139.t1_tag AS t1_tag,
                p139.t1_value AS t1_value,
                p139.t2_tag AS t2_tag,
                p139.t2_value AS t2_value,
                p139.t3_tag AS t3_tag,
                p139.t3_value AS t3_value,
                p139.t4_tag AS t4_tag,
                p139.t4_value AS t4_value,
                p139.t5_tag AS t5_tag,
                p139.t5_value AS t5_value,
                p140.t0_tag AS t6_tag,
                p140.t0_value AS t6_value,
                p140.t1_tag AS t7_tag,
                p140.t1_value AS t7_value
              FROM
                (
                  SELECT
                    fused_141.t0_tag AS t0_tag,
                    fused_141.t0_value AS t0_value,
                    fused_141.t1_tag AS t1_tag,
                    fused_141.t1_value AS t1_value,
                    fused_141.t2_tag AS t2_tag,
                    fused_141.t2_value AS t2_value,
                    fused_141.t3_tag AS t3_tag,
                    fused_141.t3_value AS t3_value,
                    fused_141.t4_tag AS t4_tag,
                    fused_141.t4_value AS t4_value,
                    fused_141.t2_tag AS t5_tag,
                    fused_141.t2_value AS t5_value
                  FROM
                    (
                      SELECT
                        p142.t0_tag AS t0_tag,
                        p142.t0_value AS t0_value,
                        p142.t1_tag AS t1_tag,
                        p142.t1_value AS t1_value,
                        p143.t0_tag AS t2_tag,
                        p143.t0_value AS t2_value,
                        p143.t1_tag AS t3_tag,
                        p143.t1_value AS t3_value,
                        p143.t2_tag AS t4_tag,
                        p143.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p144.t0_tag AS t0_tag,
                            p144.t0_value AS t0_value,
                            p144.t0_tag AS t1_tag,
                            p144.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_30 AS d
                            ) AS p144
                        ) AS p142
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_145 AS d
                        ) AS p143
                    ) AS fused_141
                  WHERE
                    fused_141.t3_tag = 'string'::text
                    AND fused_141.t3_value = 'shared_templates'::text
                    AND fused_141.t1_tag = fused_141.t4_tag
                    AND fused_141.t1_value = fused_141.t4_value
                ) AS p139
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_121 AS d
                ) AS p140
            ) AS fused_138
          WHERE
            fused_138.t1_tag = fused_138.t7_tag
            AND fused_138.t1_value = fused_138.t7_value
            AND fused_138.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_150.t8_tag AS t0_tag,
            fused_150.t8_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_150.t5_tag AS t2_tag,
            fused_150.t5_value AS t2_value
          FROM
            (
              SELECT
                p151.t0_tag AS t0_tag,
                p151.t0_value AS t0_value,
                p151.t1_tag AS t1_tag,
                p151.t1_value AS t1_value,
                p151.t2_tag AS t2_tag,
                p151.t2_value AS t2_value,
                p151.t3_tag AS t3_tag,
                p151.t3_value AS t3_value,
                p151.t4_tag AS t4_tag,
                p151.t4_value AS t4_value,
                p151.t5_tag AS t5_tag,
                p151.t5_value AS t5_value,
                p151.t6_tag AS t6_tag,
                p151.t6_value AS t6_value,
                p151.t7_tag AS t7_tag,
                p151.t7_value AS t7_value,
                p152.t0_tag AS t8_tag,
                p152.t0_value AS t8_value,
                p152.t1_tag AS t9_tag,
                p152.t1_value AS t9_value
              FROM
                (
                  SELECT
                    p153.t0_tag AS t0_tag,
                    p153.t0_value AS t0_value,
                    p153.t1_tag AS t1_tag,
                    p153.t1_value AS t1_value,
                    p153.t2_tag AS t2_tag,
                    p153.t2_value AS t2_value,
                    p153.t3_tag AS t3_tag,
                    p153.t3_value AS t3_value,
                    p153.t4_tag AS t4_tag,
                    p153.t4_value AS t4_value,
                    p153.t5_tag AS t5_tag,
                    p153.t5_value AS t5_value,
                    p153.t6_tag AS t6_tag,
                    p153.t6_value AS t6_value,
                    p153.t7_tag AS t7_tag,
                    p153.t7_value AS t7_value
                  FROM
                    (
                      SELECT
                        p154.t0_tag AS t0_tag,
                        p154.t0_value AS t0_value,
                        p154.t1_tag AS t1_tag,
                        p154.t1_value AS t1_value,
                        p154.t2_tag AS t2_tag,
                        p154.t2_value AS t2_value,
                        p154.t3_tag AS t3_tag,
                        p154.t3_value AS t3_value,
                        p154.t4_tag AS t4_tag,
                        p154.t4_value AS t4_value,
                        p154.t5_tag AS t5_tag,
                        p154.t5_value AS t5_value,
                        p154.t6_tag AS t6_tag,
                        p154.t6_value AS t6_value,
                        p155.t0_tag AS t7_tag,
                        p155.t0_value AS t7_value
                      FROM
                        (
                          SELECT
                            fused_156.t0_tag AS t0_tag,
                            fused_156.t0_value AS t0_value,
                            fused_156.t1_tag AS t1_tag,
                            fused_156.t1_value AS t1_value,
                            fused_156.t2_tag AS t2_tag,
                            fused_156.t2_value AS t2_value,
                            fused_156.t3_tag AS t3_tag,
                            fused_156.t3_value AS t3_value,
                            fused_156.t4_tag AS t4_tag,
                            fused_156.t4_value AS t4_value,
                            fused_156.t2_tag AS t5_tag,
                            fused_156.t2_value AS t5_value,
                            fused_156.t3_tag AS t6_tag,
                            fused_156.t3_value AS t6_value
                          FROM
                            (
                              SELECT
                                p157.t0_tag AS t0_tag,
                                p157.t0_value AS t0_value,
                                p157.t1_tag AS t1_tag,
                                p157.t1_value AS t1_value,
                                p158.t0_tag AS t2_tag,
                                p158.t0_value AS t2_value,
                                p158.t1_tag AS t3_tag,
                                p158.t1_value AS t3_value,
                                p158.t2_tag AS t4_tag,
                                p158.t2_value AS t4_value
                              FROM
                                (
                                  SELECT
                                    p159.t0_tag AS t0_tag,
                                    p159.t0_value AS t0_value,
                                    p159.t0_tag AS t1_tag,
                                    p159.t0_value AS t1_value
                                  FROM
                                    (
                                      SELECT
                                        d.t0_tag AS t0_tag,
                                        d.t0_value AS t0_value
                                      FROM
                                        pg_def_30 AS d
                                    ) AS p159
                                ) AS p157
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value,
                                    d.t1_tag AS t1_tag,
                                    d.t1_value AS t1_value,
                                    d.t2_tag AS t2_tag,
                                    d.t2_value AS t2_value
                                  FROM
                                    pg_def_160 AS d
                                ) AS p158
                            ) AS fused_156
                          WHERE
                            fused_156.t1_tag = fused_156.t4_tag
                            AND fused_156.t1_value = fused_156.t4_value
                        ) AS p154
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value
                          FROM
                            pg_def_164 AS d
                        ) AS p155
                    ) AS p153
                  WHERE
                    p153.t6_tag = p153.t7_tag
                    AND p153.t6_value = p153.t7_value
                ) AS p151
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_121 AS d
                ) AS p152
            ) AS fused_150
          WHERE
            fused_150.t1_tag = fused_150.t9_tag
            AND fused_150.t1_value = fused_150.t9_value
            AND fused_150.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_165.t6_tag AS t0_tag,
            fused_165.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_165.t5_tag AS t2_tag,
            fused_165.t5_value AS t2_value
          FROM
            (
              SELECT
                p166.t0_tag AS t0_tag,
                p166.t0_value AS t0_value,
                p166.t1_tag AS t1_tag,
                p166.t1_value AS t1_value,
                p166.t2_tag AS t2_tag,
                p166.t2_value AS t2_value,
                p166.t3_tag AS t3_tag,
                p166.t3_value AS t3_value,
                p166.t4_tag AS t4_tag,
                p166.t4_value AS t4_value,
                p166.t5_tag AS t5_tag,
                p166.t5_value AS t5_value,
                p167.t0_tag AS t6_tag,
                p167.t0_value AS t6_value,
                p167.t1_tag AS t7_tag,
                p167.t1_value AS t7_value
              FROM
                (
                  SELECT
                    fused_168.t0_tag AS t0_tag,
                    fused_168.t0_value AS t0_value,
                    fused_168.t1_tag AS t1_tag,
                    fused_168.t1_value AS t1_value,
                    fused_168.t2_tag AS t2_tag,
                    fused_168.t2_value AS t2_value,
                    fused_168.t3_tag AS t3_tag,
                    fused_168.t3_value AS t3_value,
                    fused_168.t4_tag AS t4_tag,
                    fused_168.t4_value AS t4_value,
                    fused_168.t2_tag AS t5_tag,
                    fused_168.t2_value AS t5_value
                  FROM
                    (
                      SELECT
                        p169.t0_tag AS t0_tag,
                        p169.t0_value AS t0_value,
                        p169.t1_tag AS t1_tag,
                        p169.t1_value AS t1_value,
                        p170.t0_tag AS t2_tag,
                        p170.t0_value AS t2_value,
                        p170.t1_tag AS t3_tag,
                        p170.t1_value AS t3_value,
                        p170.t2_tag AS t4_tag,
                        p170.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p171.t0_tag AS t0_tag,
                            p171.t0_value AS t0_value,
                            p171.t0_tag AS t1_tag,
                            p171.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_30 AS d
                            ) AS p171
                        ) AS p169
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_172 AS d
                        ) AS p170
                    ) AS fused_168
                  WHERE
                    fused_168.t3_tag = 'string'::text
                    AND fused_168.t3_value = 'workspaces'::text
                    AND fused_168.t1_tag = fused_168.t4_tag
                    AND fused_168.t1_value = fused_168.t4_value
                ) AS p166
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_177 AS d
                ) AS p167
            ) AS fused_165
          WHERE
            fused_165.t1_tag = fused_165.t7_tag
            AND fused_165.t1_value = fused_165.t7_value
            AND fused_165.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_185.t5_tag AS t0_tag,
            fused_185.t5_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_185.t4_tag AS t2_tag,
            fused_185.t4_value AS t2_value
          FROM
            (
              SELECT
                p186.t0_tag AS t0_tag,
                p186.t0_value AS t0_value,
                p186.t1_tag AS t1_tag,
                p186.t1_value AS t1_value,
                p186.t2_tag AS t2_tag,
                p186.t2_value AS t2_value,
                p186.t3_tag AS t3_tag,
                p186.t3_value AS t3_value,
                p186.t4_tag AS t4_tag,
                p186.t4_value AS t4_value,
                p187.t0_tag AS t5_tag,
                p187.t0_value AS t5_value,
                p187.t1_tag AS t6_tag,
                p187.t1_value AS t6_value
              FROM
                (
                  SELECT
                    fused_188.t0_tag AS t0_tag,
                    fused_188.t0_value AS t0_value,
                    fused_188.t1_tag AS t1_tag,
                    fused_188.t1_value AS t1_value,
                    fused_188.t2_tag AS t2_tag,
                    fused_188.t2_value AS t2_value,
                    fused_188.t3_tag AS t3_tag,
                    fused_188.t3_value AS t3_value,
                    fused_188.t2_tag AS t4_tag,
                    fused_188.t2_value AS t4_value
                  FROM
                    (
                      SELECT
                        p189.t0_tag AS t0_tag,
                        p189.t0_value AS t0_value,
                        p189.t1_tag AS t1_tag,
                        p189.t1_value AS t1_value,
                        p190.t0_tag AS t2_tag,
                        p190.t0_value AS t2_value,
                        p190.t1_tag AS t3_tag,
                        p190.t1_value AS t3_value
                      FROM
                        (
                          SELECT
                            p191.t0_tag AS t0_tag,
                            p191.t0_value AS t0_value,
                            p191.t0_tag AS t1_tag,
                            p191.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_30 AS d
                            ) AS p191
                        ) AS p189
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value
                          FROM
                            pg_def_192 AS d
                        ) AS p190
                    ) AS fused_188
                  WHERE
                    fused_188.t1_tag = fused_188.t3_tag
                    AND fused_188.t1_value = fused_188.t3_value
                ) AS p186
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_121 AS d
                ) AS p187
            ) AS fused_185
          WHERE
            fused_185.t1_tag = fused_185.t6_tag
            AND fused_185.t1_value = fused_185.t6_value
            AND fused_185.t1_tag = 'identity:Organization'
        )
      ) AS fused_51
    WHERE
      fused_51.t0_tag = 'identity:User'
      AND fused_51.t0_tag = 'identity:User'::text
      AND fused_51.t0_value = $2::uuid
  ),
  pg_def_196 AS (
    SELECT
      fused_197.t0_tag AS t0_tag,
      fused_197.t0_value AS t0_value,
      fused_197.t1_tag AS t1_tag,
      fused_197.t1_value AS t1_value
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
                'viewer'::text COLLATE "C",
                'string'::text,
                'view'::text COLLATE "C"
              ),
              (
                'string'::text,
                'editor'::text,
                'string'::text,
                'view'::text
              )
          ) AS literals (t0_tag, t0_value, t1_tag, t1_value)
      ) AS fused_197
    WHERE
      fused_197.t1_tag = 'string'
      AND fused_197.t1_tag = 'string'::text
      AND fused_197.t1_value = $4::text
  ),
  pg_def_202 AS (
    SELECT
      fused_203.t0_tag AS t0_tag,
      fused_203.t0_value AS t0_value
    FROM
      (
        SELECT
          'identity:Item'::text AS t0_tag,
          s."id" AS t0_value
        FROM
          (
            SELECT
              "id"
            FROM
              "public"."items" AS s
            WHERE
              s."kind" = 'folder'::text
          ) AS s
        WHERE
          s."id" IS NOT NULL
      ) AS fused_203
    WHERE
      fused_203.t0_tag = 'identity:Item'
      AND fused_203.t0_tag = 'identity:Item'::text
      AND fused_203.t0_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
  ),
  pg_def_213 AS (
    SELECT
      fused_214.t0_tag AS t0_tag,
      fused_214.t0_value AS t0_value,
      fused_214.t1_tag AS t1_tag,
      fused_214.t1_value AS t1_value
    FROM
      (
        SELECT
          'identity:Item'::text AS t0_tag,
          s."item_id" AS t0_value,
          'identity:Team'::text AS t1_tag,
          s."team_id" AS t1_value
        FROM
          "public"."team_root_folders" AS s
        WHERE
          s."item_id" IS NOT NULL
          AND s."team_id" IS NOT NULL
      ) AS fused_214
    WHERE
      fused_214.t0_tag = 'identity:Item'
      AND fused_214.t0_tag = 'identity:Item'::text
      AND fused_214.t0_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
  ),
  pg_def_216 AS (
    SELECT
      fused_217.t0_tag AS t0_tag,
      fused_217.t0_value AS t0_value,
      fused_217.t1_tag AS t1_tag,
      fused_217.t1_value AS t1_value
    FROM
      (
        SELECT
          'identity:Item'::text AS t0_tag,
          s."item_id" AS t0_value,
          'identity:User'::text AS t1_tag,
          s."user_id" AS t1_value
        FROM
          "public"."archive_root_folders" AS s
        WHERE
          s."item_id" IS NOT NULL
          AND s."user_id" IS NOT NULL
      ) AS fused_217
    WHERE
      fused_217.t0_tag = 'identity:Item'
      AND fused_217.t1_tag = 'identity:User'
      AND fused_217.t0_tag = 'identity:Item'::text
      AND fused_217.t0_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
      AND fused_217.t1_tag = 'identity:User'::text
      AND fused_217.t1_value = $2::uuid
  ),
  pg_def_228 AS (
    SELECT
      p229.t0_tag AS t0_tag,
      p229.t0_value AS t0_value,
      p229.t1_tag AS t1_tag,
      p229.t1_value AS t1_value,
      p229.t2_tag AS t2_tag,
      p229.t2_value AS t2_value
    FROM
      (
        SELECT
          p230.t0_tag AS t0_tag,
          p230.t0_value AS t0_value,
          p230.t1_tag AS t1_tag,
          p230.t1_value AS t1_value,
          p230.t2_tag AS t2_tag,
          p230.t2_value AS t2_value
        FROM
          (
            SELECT
              fused_231.t0_tag AS t0_tag,
              fused_231.t0_value AS t0_value,
              fused_231.t1_tag AS t1_tag,
              fused_231.t1_value AS t1_value,
              fused_231.t2_tag AS t2_tag,
              fused_231.t2_value AS t2_value
            FROM
              (
                SELECT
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
              ) AS fused_231
            WHERE
              fused_231.t0_tag = 'identity:Item'
              AND fused_231.t2_tag = 'identity:Organization'
          ) AS p230
        WHERE
          EXISTS (
            SELECT
              p232.t0_tag AS t0_tag,
              p232.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_30 AS d
              ) AS p232
            WHERE
              p232.t0_tag = p230.t2_tag
              AND p232.t0_value = p230.t2_value
          )
      ) AS p229
    WHERE
      p229.t0_tag = 'identity:Item'::text
      AND p229.t0_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
  ),
  pg_def_240 AS (
    SELECT
      fused_241.t0_tag AS t0_tag,
      fused_241.t0_value AS t0_value,
      fused_241.t1_tag AS t1_tag,
      fused_241.t1_value AS t1_value,
      fused_241.t2_tag AS t2_tag,
      fused_241.t2_value AS t2_value
    FROM
      (
        SELECT
          p242.t0_tag AS t0_tag,
          p242.t0_value AS t0_value,
          p242.t1_tag AS t1_tag,
          p242.t1_value AS t1_value,
          p242.t2_tag AS t2_tag,
          p242.t2_value AS t2_value
        FROM
          (
            SELECT
              fused_243.t0_tag AS t0_tag,
              fused_243.t0_value AS t0_value,
              fused_243.t1_tag AS t1_tag,
              fused_243.t1_value AS t1_value,
              fused_243.t2_tag AS t2_tag,
              fused_243.t2_value AS t2_value
            FROM
              (
                SELECT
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
              ) AS fused_243
            WHERE
              fused_243.t0_tag = 'identity:Item'
              AND fused_243.t1_tag = 'string'
              AND fused_243.t2_tag = 'identity:Organization'
              AND fused_243.t1_tag = 'string'::text
              AND fused_243.t1_value = 'workspaces'::text
          ) AS p242
        WHERE
          EXISTS (
            SELECT
              p244.t0_tag AS t0_tag,
              p244.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_30 AS d
              ) AS p244
            WHERE
              p244.t0_tag = p242.t2_tag
              AND p244.t0_value = p242.t2_value
          )
      ) AS fused_241
    WHERE
      fused_241.t0_tag = 'identity:Item'::text
      AND fused_241.t0_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
      AND fused_241.t1_tag = 'string'::text
      AND fused_241.t1_value = 'workspaces'::text
  ),
  pg_def_252 AS (
    SELECT
      p253.t0_tag AS t0_tag,
      p253.t0_value AS t0_value,
      p253.t1_tag AS t1_tag,
      p253.t1_value AS t1_value
    FROM
      (
        SELECT
          p254.t0_tag AS t0_tag,
          p254.t0_value AS t0_value,
          p254.t1_tag AS t1_tag,
          p254.t1_value AS t1_value
        FROM
          (
            SELECT
              fused_255.t0_tag AS t0_tag,
              fused_255.t0_value AS t0_value,
              fused_255.t1_tag AS t1_tag,
              fused_255.t1_value AS t1_value
            FROM
              (
                SELECT
                  'identity:Item'::text AS t0_tag,
                  s."item_id" AS t0_value,
                  'identity:Organization'::text AS t1_tag,
                  s."organization_id" AS t1_value
                FROM
                  "public"."organization_system_folders" AS s
                WHERE
                  s."item_id" IS NOT NULL
                  AND s."organization_id" IS NOT NULL
              ) AS fused_255
            WHERE
              fused_255.t0_tag = 'identity:Item'
              AND fused_255.t1_tag = 'identity:Organization'
          ) AS p254
        WHERE
          EXISTS (
            SELECT
              p256.t0_tag AS t0_tag,
              p256.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_30 AS d
              ) AS p256
            WHERE
              p256.t0_tag = p254.t1_tag
              AND p256.t0_value = p254.t1_value
          )
      ) AS p253
    WHERE
      p253.t0_tag = 'identity:Item'::text
      AND p253.t0_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
  ),
  pg_def_204 AS (
    SELECT
      fused_205.t0_tag AS t0_tag,
      fused_205.t0_value AS t0_value,
      fused_205.t1_tag AS t1_tag,
      fused_205.t1_value AS t1_value,
      fused_205.t2_tag AS t2_tag,
      fused_205.t2_value AS t2_value
    FROM
      (
        (
          SELECT
            fused_206.t7_tag AS t0_tag,
            fused_206.t7_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_206.t2_tag AS t2_tag,
            fused_206.t2_value AS t2_value
          FROM
            (
              SELECT
                p207.t0_tag AS t0_tag,
                p207.t0_value AS t0_value,
                p207.t1_tag AS t1_tag,
                p207.t1_value AS t1_value,
                p207.t2_tag AS t2_tag,
                p207.t2_value AS t2_value,
                p207.t3_tag AS t3_tag,
                p207.t3_value AS t3_value,
                p207.t4_tag AS t4_tag,
                p207.t4_value AS t4_value,
                p207.t5_tag AS t5_tag,
                p207.t5_value AS t5_value,
                p207.t6_tag AS t6_tag,
                p207.t6_value AS t6_value,
                p207.t7_tag AS t7_tag,
                p207.t7_value AS t7_value,
                p207.t8_tag AS t8_tag,
                p207.t8_value AS t8_value,
                p208.t0_tag AS t9_tag,
                p208.t0_value AS t9_value
              FROM
                (
                  SELECT
                    fused_209.t0_tag AS t0_tag,
                    fused_209.t0_value AS t0_value,
                    fused_209.t1_tag AS t1_tag,
                    fused_209.t1_value AS t1_value,
                    fused_209.t2_tag AS t2_tag,
                    fused_209.t2_value AS t2_value,
                    fused_209.t3_tag AS t3_tag,
                    fused_209.t3_value AS t3_value,
                    fused_209.t4_tag AS t4_tag,
                    fused_209.t4_value AS t4_value,
                    fused_209.t5_tag AS t5_tag,
                    fused_209.t5_value AS t5_value,
                    fused_209.t6_tag AS t6_tag,
                    fused_209.t6_value AS t6_value,
                    fused_209.t4_tag AS t7_tag,
                    fused_209.t4_value AS t7_value,
                    fused_209.t5_tag AS t8_tag,
                    fused_209.t5_value AS t8_value
                  FROM
                    (
                      SELECT
                        p210.t0_tag AS t0_tag,
                        p210.t0_value AS t0_value,
                        p210.t1_tag AS t1_tag,
                        p210.t1_value AS t1_value,
                        p210.t2_tag AS t2_tag,
                        p210.t2_value AS t2_value,
                        p210.t3_tag AS t3_tag,
                        p210.t3_value AS t3_value,
                        p211.t0_tag AS t4_tag,
                        p211.t0_value AS t4_value,
                        p211.t1_tag AS t5_tag,
                        p211.t1_value AS t5_value,
                        p211.t2_tag AS t6_tag,
                        p211.t2_value AS t6_value
                      FROM
                        (
                          SELECT
                            fused_212.t0_tag AS t0_tag,
                            fused_212.t0_value AS t0_value,
                            fused_212.t1_tag AS t1_tag,
                            fused_212.t1_value AS t1_value,
                            fused_212.t0_tag AS t2_tag,
                            fused_212.t0_value AS t2_value,
                            fused_212.t1_tag AS t3_tag,
                            fused_212.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_213 AS d
                            ) AS fused_212
                        ) AS p210
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_70 AS d
                        ) AS p211
                    ) AS fused_209
                  WHERE
                    fused_209.t3_tag = fused_209.t6_tag
                    AND fused_209.t3_value = fused_209.t6_value
                ) AS p207
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_72 AS d
                ) AS p208
            ) AS fused_206
          WHERE
            fused_206.t8_tag = fused_206.t9_tag
            AND fused_206.t8_value = fused_206.t9_value
        )
        UNION ALL
        (
          SELECT
            fused_215.t1_tag AS t0_tag,
            fused_215.t1_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_215.t0_tag AS t2_tag,
            fused_215.t0_value AS t2_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value,
                d.t1_tag AS t1_tag,
                d.t1_value AS t1_value
              FROM
                pg_def_216 AS d
            ) AS fused_215
        )
        UNION ALL
        (
          SELECT
            fused_218.t8_tag AS t0_tag,
            fused_218.t8_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_218.t5_tag AS t2_tag,
            fused_218.t5_value AS t2_value
          FROM
            (
              SELECT
                p219.t0_tag AS t0_tag,
                p219.t0_value AS t0_value,
                p219.t1_tag AS t1_tag,
                p219.t1_value AS t1_value,
                p219.t2_tag AS t2_tag,
                p219.t2_value AS t2_value,
                p219.t3_tag AS t3_tag,
                p219.t3_value AS t3_value,
                p219.t4_tag AS t4_tag,
                p219.t4_value AS t4_value,
                p219.t5_tag AS t5_tag,
                p219.t5_value AS t5_value,
                p219.t6_tag AS t6_tag,
                p219.t6_value AS t6_value,
                p219.t7_tag AS t7_tag,
                p219.t7_value AS t7_value,
                p220.t0_tag AS t8_tag,
                p220.t0_value AS t8_value,
                p220.t1_tag AS t9_tag,
                p220.t1_value AS t9_value
              FROM
                (
                  SELECT
                    p221.t0_tag AS t0_tag,
                    p221.t0_value AS t0_value,
                    p221.t1_tag AS t1_tag,
                    p221.t1_value AS t1_value,
                    p221.t2_tag AS t2_tag,
                    p221.t2_value AS t2_value,
                    p221.t3_tag AS t3_tag,
                    p221.t3_value AS t3_value,
                    p221.t4_tag AS t4_tag,
                    p221.t4_value AS t4_value,
                    p221.t5_tag AS t5_tag,
                    p221.t5_value AS t5_value,
                    p221.t6_tag AS t6_tag,
                    p221.t6_value AS t6_value,
                    p221.t7_tag AS t7_tag,
                    p221.t7_value AS t7_value
                  FROM
                    (
                      SELECT
                        p222.t0_tag AS t0_tag,
                        p222.t0_value AS t0_value,
                        p222.t1_tag AS t1_tag,
                        p222.t1_value AS t1_value,
                        p222.t2_tag AS t2_tag,
                        p222.t2_value AS t2_value,
                        p222.t3_tag AS t3_tag,
                        p222.t3_value AS t3_value,
                        p222.t4_tag AS t4_tag,
                        p222.t4_value AS t4_value,
                        p222.t5_tag AS t5_tag,
                        p222.t5_value AS t5_value,
                        p222.t6_tag AS t6_tag,
                        p222.t6_value AS t6_value,
                        p223.t0_tag AS t7_tag,
                        p223.t0_value AS t7_value
                      FROM
                        (
                          SELECT
                            fused_224.t0_tag AS t0_tag,
                            fused_224.t0_value AS t0_value,
                            fused_224.t1_tag AS t1_tag,
                            fused_224.t1_value AS t1_value,
                            fused_224.t2_tag AS t2_tag,
                            fused_224.t2_value AS t2_value,
                            fused_224.t3_tag AS t3_tag,
                            fused_224.t3_value AS t3_value,
                            fused_224.t4_tag AS t4_tag,
                            fused_224.t4_value AS t4_value,
                            fused_224.t2_tag AS t5_tag,
                            fused_224.t2_value AS t5_value,
                            fused_224.t3_tag AS t6_tag,
                            fused_224.t3_value AS t6_value
                          FROM
                            (
                              SELECT
                                p225.t0_tag AS t0_tag,
                                p225.t0_value AS t0_value,
                                p225.t1_tag AS t1_tag,
                                p225.t1_value AS t1_value,
                                p226.t0_tag AS t2_tag,
                                p226.t0_value AS t2_value,
                                p226.t1_tag AS t3_tag,
                                p226.t1_value AS t3_value,
                                p226.t2_tag AS t4_tag,
                                p226.t2_value AS t4_value
                              FROM
                                (
                                  SELECT
                                    p227.t0_tag AS t0_tag,
                                    p227.t0_value AS t0_value,
                                    p227.t0_tag AS t1_tag,
                                    p227.t0_value AS t1_value
                                  FROM
                                    (
                                      SELECT
                                        d.t0_tag AS t0_tag,
                                        d.t0_value AS t0_value
                                      FROM
                                        pg_def_30 AS d
                                    ) AS p227
                                ) AS p225
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value,
                                    d.t1_tag AS t1_tag,
                                    d.t1_value AS t1_value,
                                    d.t2_tag AS t2_tag,
                                    d.t2_value AS t2_value
                                  FROM
                                    pg_def_228 AS d
                                ) AS p226
                            ) AS fused_224
                          WHERE
                            fused_224.t1_tag = fused_224.t4_tag
                            AND fused_224.t1_value = fused_224.t4_value
                        ) AS p222
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value
                          FROM
                            pg_def_164 AS d
                        ) AS p223
                    ) AS p221
                  WHERE
                    p221.t6_tag = p221.t7_tag
                    AND p221.t6_value = p221.t7_value
                ) AS p219
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_121 AS d
                ) AS p220
            ) AS fused_218
          WHERE
            fused_218.t1_tag = fused_218.t9_tag
            AND fused_218.t1_value = fused_218.t9_value
            AND fused_218.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_233.t6_tag AS t0_tag,
            fused_233.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_233.t5_tag AS t2_tag,
            fused_233.t5_value AS t2_value
          FROM
            (
              SELECT
                p234.t0_tag AS t0_tag,
                p234.t0_value AS t0_value,
                p234.t1_tag AS t1_tag,
                p234.t1_value AS t1_value,
                p234.t2_tag AS t2_tag,
                p234.t2_value AS t2_value,
                p234.t3_tag AS t3_tag,
                p234.t3_value AS t3_value,
                p234.t4_tag AS t4_tag,
                p234.t4_value AS t4_value,
                p234.t5_tag AS t5_tag,
                p234.t5_value AS t5_value,
                p235.t0_tag AS t6_tag,
                p235.t0_value AS t6_value,
                p235.t1_tag AS t7_tag,
                p235.t1_value AS t7_value
              FROM
                (
                  SELECT
                    fused_236.t0_tag AS t0_tag,
                    fused_236.t0_value AS t0_value,
                    fused_236.t1_tag AS t1_tag,
                    fused_236.t1_value AS t1_value,
                    fused_236.t2_tag AS t2_tag,
                    fused_236.t2_value AS t2_value,
                    fused_236.t3_tag AS t3_tag,
                    fused_236.t3_value AS t3_value,
                    fused_236.t4_tag AS t4_tag,
                    fused_236.t4_value AS t4_value,
                    fused_236.t2_tag AS t5_tag,
                    fused_236.t2_value AS t5_value
                  FROM
                    (
                      SELECT
                        p237.t0_tag AS t0_tag,
                        p237.t0_value AS t0_value,
                        p237.t1_tag AS t1_tag,
                        p237.t1_value AS t1_value,
                        p238.t0_tag AS t2_tag,
                        p238.t0_value AS t2_value,
                        p238.t1_tag AS t3_tag,
                        p238.t1_value AS t3_value,
                        p238.t2_tag AS t4_tag,
                        p238.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p239.t0_tag AS t0_tag,
                            p239.t0_value AS t0_value,
                            p239.t0_tag AS t1_tag,
                            p239.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_30 AS d
                            ) AS p239
                        ) AS p237
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_240 AS d
                        ) AS p238
                    ) AS fused_236
                  WHERE
                    fused_236.t3_tag = 'string'::text
                    AND fused_236.t3_value = 'workspaces'::text
                    AND fused_236.t1_tag = fused_236.t4_tag
                    AND fused_236.t1_value = fused_236.t4_value
                ) AS p234
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_177 AS d
                ) AS p235
            ) AS fused_233
          WHERE
            fused_233.t1_tag = fused_233.t7_tag
            AND fused_233.t1_value = fused_233.t7_value
            AND fused_233.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_245.t5_tag AS t0_tag,
            fused_245.t5_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_245.t4_tag AS t2_tag,
            fused_245.t4_value AS t2_value
          FROM
            (
              SELECT
                p246.t0_tag AS t0_tag,
                p246.t0_value AS t0_value,
                p246.t1_tag AS t1_tag,
                p246.t1_value AS t1_value,
                p246.t2_tag AS t2_tag,
                p246.t2_value AS t2_value,
                p246.t3_tag AS t3_tag,
                p246.t3_value AS t3_value,
                p246.t4_tag AS t4_tag,
                p246.t4_value AS t4_value,
                p247.t0_tag AS t5_tag,
                p247.t0_value AS t5_value,
                p247.t1_tag AS t6_tag,
                p247.t1_value AS t6_value
              FROM
                (
                  SELECT
                    fused_248.t0_tag AS t0_tag,
                    fused_248.t0_value AS t0_value,
                    fused_248.t1_tag AS t1_tag,
                    fused_248.t1_value AS t1_value,
                    fused_248.t2_tag AS t2_tag,
                    fused_248.t2_value AS t2_value,
                    fused_248.t3_tag AS t3_tag,
                    fused_248.t3_value AS t3_value,
                    fused_248.t2_tag AS t4_tag,
                    fused_248.t2_value AS t4_value
                  FROM
                    (
                      SELECT
                        p249.t0_tag AS t0_tag,
                        p249.t0_value AS t0_value,
                        p249.t1_tag AS t1_tag,
                        p249.t1_value AS t1_value,
                        p250.t0_tag AS t2_tag,
                        p250.t0_value AS t2_value,
                        p250.t1_tag AS t3_tag,
                        p250.t1_value AS t3_value
                      FROM
                        (
                          SELECT
                            p251.t0_tag AS t0_tag,
                            p251.t0_value AS t0_value,
                            p251.t0_tag AS t1_tag,
                            p251.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_30 AS d
                            ) AS p251
                        ) AS p249
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value
                          FROM
                            pg_def_252 AS d
                        ) AS p250
                    ) AS fused_248
                  WHERE
                    fused_248.t1_tag = fused_248.t3_tag
                    AND fused_248.t1_value = fused_248.t3_value
                ) AS p246
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_121 AS d
                ) AS p247
            ) AS fused_245
          WHERE
            fused_245.t1_tag = fused_245.t6_tag
            AND fused_245.t1_value = fused_245.t6_value
            AND fused_245.t1_tag = 'identity:Organization'
        )
      ) AS fused_205
    WHERE
      fused_205.t0_tag = 'identity:User'
      AND fused_205.t1_tag = 'string'
      AND fused_205.t2_tag = 'identity:Item'
      AND fused_205.t1_tag = 'string'::text
      AND fused_205.t1_value = 'folder_viewer'::text
      AND fused_205.t0_tag = 'identity:User'::text
      AND fused_205.t0_value = $2::uuid
      AND fused_205.t1_tag = 'string'::text
      AND fused_205.t1_value = 'folder_viewer'::text
      AND fused_205.t2_tag = 'identity:Item'::text
      AND fused_205.t2_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
  ),
  pg_def_39 AS (
    SELECT
      fused_40.t0_tag AS t0_tag,
      fused_40.t0_value AS t0_value,
      fused_40.t1_tag AS t1_tag,
      fused_40.t1_value AS t1_value,
      fused_40.t2_tag AS t2_tag,
      fused_40.t2_value AS t2_value
    FROM
      (
        (
          SELECT
            fused_41.t7_tag AS t0_tag,
            fused_41.t7_value AS t0_value,
            fused_41.t10_tag AS t1_tag,
            fused_41.t10_value AS t1_value,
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
                p42.t4_tag AS t4_tag,
                p42.t4_value AS t4_value,
                p42.t5_tag AS t5_tag,
                p42.t5_value AS t5_value,
                p42.t6_tag AS t6_tag,
                p42.t6_value AS t6_value,
                p42.t7_tag AS t7_tag,
                p42.t7_value AS t7_value,
                p42.t8_tag AS t8_tag,
                p42.t8_value AS t8_value,
                p43.t0_tag AS t9_tag,
                p43.t0_value AS t9_value,
                p43.t1_tag AS t10_tag,
                p43.t1_value AS t10_value
              FROM
                (
                  SELECT
                    fused_44.t0_tag AS t0_tag,
                    fused_44.t0_value AS t0_value,
                    fused_44.t1_tag AS t1_tag,
                    fused_44.t1_value AS t1_value,
                    fused_44.t2_tag AS t2_tag,
                    fused_44.t2_value AS t2_value,
                    fused_44.t3_tag AS t3_tag,
                    fused_44.t3_value AS t3_value,
                    fused_44.t4_tag AS t4_tag,
                    fused_44.t4_value AS t4_value,
                    fused_44.t5_tag AS t5_tag,
                    fused_44.t5_value AS t5_value,
                    fused_44.t6_tag AS t6_tag,
                    fused_44.t6_value AS t6_value,
                    fused_44.t4_tag AS t7_tag,
                    fused_44.t4_value AS t7_value,
                    fused_44.t5_tag AS t8_tag,
                    fused_44.t5_value AS t8_value
                  FROM
                    (
                      SELECT
                        p45.t0_tag AS t0_tag,
                        p45.t0_value AS t0_value,
                        p45.t1_tag AS t1_tag,
                        p45.t1_value AS t1_value,
                        p45.t2_tag AS t2_tag,
                        p45.t2_value AS t2_value,
                        p45.t3_tag AS t3_tag,
                        p45.t3_value AS t3_value,
                        p46.t0_tag AS t4_tag,
                        p46.t0_value AS t4_value,
                        p46.t1_tag AS t5_tag,
                        p46.t1_value AS t5_value,
                        p46.t2_tag AS t6_tag,
                        p46.t2_value AS t6_value
                      FROM
                        (
                          SELECT
                            fused_47.t0_tag AS t0_tag,
                            fused_47.t0_value AS t0_value,
                            fused_47.t1_tag AS t1_tag,
                            fused_47.t1_value AS t1_value,
                            fused_47.t0_tag AS t2_tag,
                            fused_47.t0_value AS t2_value,
                            fused_47.t1_tag AS t3_tag,
                            fused_47.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_48 AS d
                            ) AS fused_47
                        ) AS p45
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_50 AS d
                        ) AS p46
                    ) AS fused_44
                  WHERE
                    fused_44.t3_tag = fused_44.t6_tag
                    AND fused_44.t3_value = fused_44.t6_value
                ) AS p42
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_196 AS d
                ) AS p43
            ) AS fused_41
          WHERE
            fused_41.t8_tag = fused_41.t9_tag
            AND fused_41.t8_value = fused_41.t9_value
            AND fused_41.t7_tag = 'identity:User'
            AND fused_41.t10_tag = 'string'
            AND fused_41.t2_tag = 'identity:Item'
        )
        UNION ALL
        (
          SELECT
            fused_198.t2_tag AS t0_tag,
            fused_198.t2_value AS t0_value,
            'string'::text AS t1_tag,
            'view'::text COLLATE "C" AS t1_value,
            fused_198.t1_tag AS t2_tag,
            fused_198.t1_value AS t2_value
          FROM
            (
              SELECT
                p199.t0_tag AS t0_tag,
                p199.t0_value AS t0_value,
                p199.t1_tag AS t1_tag,
                p199.t1_value AS t1_value,
                p200.t0_tag AS t2_tag,
                p200.t0_value AS t2_value,
                p200.t1_tag AS t3_tag,
                p200.t1_value AS t3_value,
                p200.t2_tag AS t4_tag,
                p200.t2_value AS t4_value
              FROM
                (
                  SELECT
                    p201.t0_tag AS t0_tag,
                    p201.t0_value AS t0_value,
                    p201.t0_tag AS t1_tag,
                    p201.t0_value AS t1_value
                  FROM
                    (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value
                      FROM
                        pg_def_202 AS d
                    ) AS p201
                ) AS p199
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value,
                    d.t2_tag AS t2_tag,
                    d.t2_value AS t2_value
                  FROM
                    pg_def_204 AS d
                ) AS p200
            ) AS fused_198
          WHERE
            fused_198.t3_tag = 'string'::text
            AND fused_198.t3_value = 'folder_viewer'::text
            AND fused_198.t1_tag = fused_198.t4_tag
            AND fused_198.t1_value = fused_198.t4_value
        )
      ) AS fused_40
    WHERE
      fused_40.t0_tag = 'identity:User'
      AND fused_40.t1_tag = 'string'
      AND fused_40.t2_tag = 'identity:Item'
      AND fused_40.t0_tag = 'identity:User'::text
      AND fused_40.t0_value = $2::uuid
      AND fused_40.t1_tag = 'string'::text
      AND fused_40.t1_value = $4::text
      AND fused_40.t2_tag = 'identity:Item'::text
      AND fused_40.t2_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
  ),
  pg_def_12 AS (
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
                          p18.t0_tag AS t0_tag,
                          p18.t0_value AS t0_value,
                          p18.t1_tag AS t1_tag,
                          p18.t1_value AS t1_value,
                          p18.t2_tag AS t2_tag,
                          p18.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              p19.t0_tag AS t0_tag,
                              p19.t0_value AS t0_value,
                              p19.t1_tag AS t1_tag,
                              p19.t1_value AS t1_value,
                              p19.t2_tag AS t2_tag,
                              p19.t2_value AS t2_value
                            FROM
                              (
                                SELECT
                                  fused_20.t3_tag AS t0_tag,
                                  fused_20.t3_value AS t0_value,
                                  fused_20.t8_tag AS t1_tag,
                                  fused_20.t8_value AS t1_value,
                                  fused_20.t6_tag AS t2_tag,
                                  fused_20.t6_value AS t2_value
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
                                      p21.t5_tag AS t5_tag,
                                      p21.t5_value AS t5_value,
                                      p21.t6_tag AS t6_tag,
                                      p21.t6_value AS t6_value,
                                      p22.t0_tag AS t7_tag,
                                      p22.t0_value AS t7_value,
                                      p22.t1_tag AS t8_tag,
                                      p22.t1_value AS t8_value,
                                      p22.t2_tag AS t9_tag,
                                      p22.t2_value AS t9_value
                                    FROM
                                      (
                                        SELECT
                                          fused_23.t0_tag AS t0_tag,
                                          fused_23.t0_value AS t0_value,
                                          fused_23.t1_tag AS t1_tag,
                                          fused_23.t1_value AS t1_value,
                                          fused_23.t2_tag AS t2_tag,
                                          fused_23.t2_value AS t2_value,
                                          fused_23.t3_tag AS t3_tag,
                                          fused_23.t3_value AS t3_value,
                                          fused_23.t4_tag AS t4_tag,
                                          fused_23.t4_value AS t4_value,
                                          fused_23.t5_tag AS t5_tag,
                                          fused_23.t5_value AS t5_value,
                                          fused_23.t4_tag AS t6_tag,
                                          fused_23.t4_value AS t6_value
                                        FROM
                                          (
                                            SELECT
                                              p24.t0_tag AS t0_tag,
                                              p24.t0_value AS t0_value,
                                              p24.t1_tag AS t1_tag,
                                              p24.t1_value AS t1_value,
                                              p24.t2_tag AS t2_tag,
                                              p24.t2_value AS t2_value,
                                              p24.t3_tag AS t3_tag,
                                              p24.t3_value AS t3_value,
                                              p25.t0_tag AS t4_tag,
                                              p25.t0_value AS t4_value,
                                              p25.t1_tag AS t5_tag,
                                              p25.t1_value AS t5_value
                                            FROM
                                              (
                                                SELECT
                                                  p26.t0_tag AS t0_tag,
                                                  p26.t0_value AS t0_value,
                                                  p26.t1_tag AS t1_tag,
                                                  p26.t1_value AS t1_value,
                                                  p26.t2_tag AS t2_tag,
                                                  p26.t2_value AS t2_value,
                                                  p26.t2_tag AS t3_tag,
                                                  p26.t2_value AS t3_value
                                                FROM
                                                  (
                                                    SELECT
                                                      p27.t0_tag AS t0_tag,
                                                      p27.t0_value AS t0_value,
                                                      p27.t1_tag AS t1_tag,
                                                      p27.t1_value AS t1_value,
                                                      p28.t0_tag AS t2_tag,
                                                      p28.t0_value AS t2_value
                                                    FROM
                                                      (
                                                        SELECT
                                                          p29.t0_tag AS t0_tag,
                                                          p29.t0_value AS t0_value,
                                                          p29.t0_tag AS t1_tag,
                                                          p29.t0_value AS t1_value
                                                        FROM
                                                          (
                                                            SELECT
                                                              d.t0_tag AS t0_tag,
                                                              d.t0_value AS t0_value
                                                            FROM
                                                              pg_def_30 AS d
                                                          ) AS p29
                                                      ) AS p27
                                                      CROSS JOIN LATERAL (
                                                        SELECT
                                                          d.t0_tag AS t0_tag,
                                                          d.t0_value AS t0_value
                                                        FROM
                                                          pg_def_32 AS d
                                                      ) AS p28
                                                  ) AS p26
                                              ) AS p24
                                              CROSS JOIN LATERAL (
                                                SELECT
                                                  d.t0_tag AS t0_tag,
                                                  d.t0_value AS t0_value,
                                                  d.t1_tag AS t1_tag,
                                                  d.t1_value AS t1_value
                                                FROM
                                                  pg_def_34 AS d
                                              ) AS p25
                                          ) AS fused_23
                                        WHERE
                                          fused_23.t1_tag = fused_23.t5_tag
                                          AND fused_23.t1_value = fused_23.t5_value
                                      ) AS p21
                                      CROSS JOIN LATERAL (
                                        SELECT
                                          d.t0_tag AS t0_tag,
                                          d.t0_value AS t0_value,
                                          d.t1_tag AS t1_tag,
                                          d.t1_value AS t1_value,
                                          d.t2_tag AS t2_tag,
                                          d.t2_value AS t2_value
                                        FROM
                                          pg_def_39 AS d
                                      ) AS p22
                                  ) AS fused_20
                                WHERE
                                  fused_20.t3_tag = fused_20.t7_tag
                                  AND fused_20.t3_value = fused_20.t7_value
                                  AND fused_20.t6_tag = fused_20.t9_tag
                                  AND fused_20.t6_value = fused_20.t9_value
                                  AND fused_20.t1_tag = 'identity:Organization'
                              ) AS p19
                          ) AS p18
                        WHERE
                          p18.t0_tag = 'identity:User'
                      ) AS p17
                    WHERE
                      p17.t1_tag = 'string'
                  ) AS p16
                WHERE
                  p16.t2_tag = 'identity:Item'
              ) AS p15
            WHERE
              p15.t0_tag = 'identity:User'::text
              AND p15.t0_value = $2::uuid
          ) AS p14
        WHERE
          p14.t1_tag = 'string'::text
          AND p14.t1_value = $4::text
      ) AS p13
    WHERE
      p13.t2_tag = 'identity:Item'::text
      AND p13.t2_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
  ),
  pg_def_272 AS (
    SELECT
      fused_273.t0_tag AS t0_tag,
      fused_273.t0_value AS t0_value
    FROM
      (
        SELECT
          'identity:User'::text AS t0_tag,
          s."user_id" AS t0_value
        FROM
          "public"."suspended_users" AS s
        WHERE
          s."user_id" IS NOT NULL
      ) AS fused_273
    WHERE
      fused_273.t0_tag = 'identity:User'
      AND fused_273.t0_tag = 'identity:User'::text
      AND fused_273.t0_value = $2::uuid
  ),
  pg_def_263 AS (
    SELECT
      p264.t0_tag AS t0_tag,
      p264.t0_value AS t0_value,
      p264.t1_tag AS t1_tag,
      p264.t1_value AS t1_value,
      p264.t2_tag AS t2_tag,
      p264.t2_value AS t2_value
    FROM
      (
        SELECT
          p265.t0_tag AS t0_tag,
          p265.t0_value AS t0_value,
          p265.t1_tag AS t1_tag,
          p265.t1_value AS t1_value,
          p265.t2_tag AS t2_tag,
          p265.t2_value AS t2_value
        FROM
          (
            SELECT
              p266.t0_tag AS t0_tag,
              p266.t0_value AS t0_value,
              p266.t1_tag AS t1_tag,
              p266.t1_value AS t1_value,
              p266.t2_tag AS t2_tag,
              p266.t2_value AS t2_value
            FROM
              (
                SELECT
                  p267.t0_tag AS t0_tag,
                  p267.t0_value AS t0_value,
                  p267.t1_tag AS t1_tag,
                  p267.t1_value AS t1_value,
                  p267.t2_tag AS t2_tag,
                  p267.t2_value AS t2_value
                FROM
                  (
                    SELECT
                      p268.t0_tag AS t0_tag,
                      p268.t0_value AS t0_value,
                      p268.t1_tag AS t1_tag,
                      p268.t1_value AS t1_value,
                      p268.t2_tag AS t2_tag,
                      p268.t2_value AS t2_value
                    FROM
                      (
                        SELECT
                          p269.t0_tag AS t0_tag,
                          p269.t0_value AS t0_value,
                          p269.t1_tag AS t1_tag,
                          p269.t1_value AS t1_value,
                          p269.t2_tag AS t2_tag,
                          p269.t2_value AS t2_value
                        FROM
                          (
                            SELECT
                              p270.t0_tag AS t0_tag,
                              p270.t0_value AS t0_value,
                              p270.t1_tag AS t1_tag,
                              p270.t1_value AS t1_value,
                              p270.t2_tag AS t2_tag,
                              p270.t2_value AS t2_value
                            FROM
                              (
                                SELECT
                                  fused_271.t0_tag AS t0_tag,
                                  fused_271.t0_value AS t0_value,
                                  'string'::text AS t1_tag,
                                  $4::text COLLATE "C" AS t1_value,
                                  'identity:Item'::text AS t2_tag,
                                  $3::text COLLATE "C" AS t2_value
                                FROM
                                  (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value
                                    FROM
                                      pg_def_272 AS d
                                  ) AS fused_271
                                WHERE
                                  fused_271.t0_tag = 'identity:User'
                              ) AS p270
                          ) AS p269
                        WHERE
                          p269.t0_tag = 'identity:User'
                      ) AS p268
                    WHERE
                      p268.t1_tag = 'string'
                  ) AS p267
                WHERE
                  p267.t2_tag = 'identity:Item'
              ) AS p266
            WHERE
              p266.t0_tag = 'identity:User'::text
              AND p266.t0_value = $2::uuid
          ) AS p265
        WHERE
          p265.t1_tag = 'string'::text
          AND p265.t1_value = $4::text
      ) AS p264
    WHERE
      p264.t2_tag = 'identity:Item'::text
      AND p264.t2_value = $3::text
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
                                  p9.t3_tag AS t0_tag,
                                  p9.t3_value AS t0_value,
                                  p9.t4_tag AS t1_tag,
                                  p9.t4_value AS t1_value,
                                  p9.t5_tag AS t2_tag,
                                  p9.t5_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      p10.t0_tag AS t0_tag,
                                      p10.t0_value AS t0_value,
                                      p10.t1_tag AS t1_tag,
                                      p10.t1_value AS t1_value,
                                      p10.t2_tag AS t2_tag,
                                      p10.t2_value AS t2_value,
                                      p10.t3_tag AS t3_tag,
                                      p10.t3_value AS t3_value,
                                      p10.t4_tag AS t4_tag,
                                      p10.t4_value AS t4_value,
                                      p10.t5_tag AS t5_tag,
                                      p10.t5_value AS t5_value
                                    FROM
                                      (
                                        SELECT
                                          fused_11.t0_tag AS t0_tag,
                                          fused_11.t0_value AS t0_value,
                                          fused_11.t1_tag AS t1_tag,
                                          fused_11.t1_value AS t1_value,
                                          fused_11.t2_tag AS t2_tag,
                                          fused_11.t2_value AS t2_value,
                                          fused_11.t0_tag AS t3_tag,
                                          fused_11.t0_value AS t3_value,
                                          fused_11.t1_tag AS t4_tag,
                                          fused_11.t1_value AS t4_value,
                                          fused_11.t2_tag AS t5_tag,
                                          fused_11.t2_value AS t5_value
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
                                              pg_def_12 AS d
                                          ) AS fused_11
                                      ) AS p10
                                    WHERE
                                      NOT EXISTS (
                                        SELECT
                                          p257.t0_tag AS t0_tag,
                                          p257.t0_value AS t0_value,
                                          p257.t1_tag AS t1_tag,
                                          p257.t1_value AS t1_value,
                                          p257.t2_tag AS t2_tag,
                                          p257.t2_value AS t2_value,
                                          p257.t3_tag AS t3_tag,
                                          p257.t3_value AS t3_value,
                                          p257.t4_tag AS t4_tag,
                                          p257.t4_value AS t4_value,
                                          p257.t5_tag AS t5_tag,
                                          p257.t5_value AS t5_value
                                        FROM
                                          (
                                            SELECT
                                              p258.t0_tag AS t0_tag,
                                              p258.t0_value AS t0_value,
                                              p258.t1_tag AS t1_tag,
                                              p258.t1_value AS t1_value,
                                              p258.t2_tag AS t2_tag,
                                              p258.t2_value AS t2_value,
                                              p258.t3_tag AS t3_tag,
                                              p258.t3_value AS t3_value,
                                              p258.t4_tag AS t4_tag,
                                              p258.t4_value AS t4_value,
                                              p258.t5_tag AS t5_tag,
                                              p258.t5_value AS t5_value
                                            FROM
                                              (
                                                SELECT
                                                  p259.t0_tag AS t0_tag,
                                                  p259.t0_value AS t0_value,
                                                  p259.t1_tag AS t1_tag,
                                                  p259.t1_value AS t1_value,
                                                  p259.t2_tag AS t2_tag,
                                                  p259.t2_value AS t2_value,
                                                  p259.t3_tag AS t3_tag,
                                                  p259.t3_value AS t3_value,
                                                  p259.t4_tag AS t4_tag,
                                                  p259.t4_value AS t4_value,
                                                  p259.t5_tag AS t5_tag,
                                                  p259.t5_value AS t5_value
                                                FROM
                                                  (
                                                    SELECT
                                                      p260.t0_tag AS t0_tag,
                                                      p260.t0_value AS t0_value,
                                                      p260.t1_tag AS t1_tag,
                                                      p260.t1_value AS t1_value,
                                                      p260.t2_tag AS t2_tag,
                                                      p260.t2_value AS t2_value,
                                                      p261.t0_tag AS t3_tag,
                                                      p261.t0_value AS t3_value,
                                                      p261.t1_tag AS t4_tag,
                                                      p261.t1_value AS t4_value,
                                                      p261.t2_tag AS t5_tag,
                                                      p261.t2_value AS t5_value
                                                    FROM
                                                      (
                                                        SELECT
                                                          p10.t3_tag AS t0_tag,
                                                          p10.t3_value AS t0_value,
                                                          p10.t4_tag AS t1_tag,
                                                          p10.t4_value AS t1_value,
                                                          p10.t5_tag AS t2_tag,
                                                          p10.t5_value AS t2_value
                                                        FROM
                                                          (
                                                            SELECT
                                                              1 AS unit
                                                          ) AS p262
                                                      ) AS p260
                                                      CROSS JOIN LATERAL (
                                                        SELECT
                                                          d.t0_tag AS t0_tag,
                                                          d.t0_value AS t0_value,
                                                          d.t1_tag AS t1_tag,
                                                          d.t1_value AS t1_value,
                                                          d.t2_tag AS t2_tag,
                                                          d.t2_value AS t2_value
                                                        FROM
                                                          pg_def_263 AS d
                                                      ) AS p261
                                                  ) AS p259
                                                WHERE
                                                  p259.t0_tag = p259.t3_tag
                                                  AND p259.t0_value = p259.t3_value
                                              ) AS p258
                                            WHERE
                                              p258.t1_tag = p258.t4_tag
                                              AND p258.t1_value = p258.t4_value
                                          ) AS p257
                                        WHERE
                                          p257.t2_tag = p257.t5_tag
                                          AND p257.t2_value = (
                                            CASE
                                              WHEN p257.t5_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN p257.t5_value::uuid
                                            END
                                          )
                                      )
                                  ) AS p9
                              ) AS p8
                          ) AS p7
                        WHERE
                          p7.t0_tag = 'identity:User'
                      ) AS p6
                    WHERE
                      p6.t1_tag = 'string'
                  ) AS p5
                WHERE
                  p5.t2_tag = 'identity:Item'
              ) AS p4
            WHERE
              p4.t0_tag = 'identity:User'::text
              AND p4.t0_value = $2::uuid
          ) AS p3
        WHERE
          p3.t1_tag = 'string'::text
          AND p3.t1_value = $4::text
      ) AS p2
    WHERE
      p2.t2_tag = 'identity:Item'::text
      AND p2.t2_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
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
      AND fused_0.t0_value = $2::uuid
      AND fused_0.t1_tag = 'string'::text
      AND fused_0.t1_value = $4::text
      AND fused_0.t2_tag = 'identity:Item'::text
      AND fused_0.t2_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
  ) AS result
-- Parameters: ["{\"00000000-0000-0000-0000-000000000098\"}","00000000-0000-0000-0000-000000000091","00000000-0000-0000-0000-000000000004","view"]
