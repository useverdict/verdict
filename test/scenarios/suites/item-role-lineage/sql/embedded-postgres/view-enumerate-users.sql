SELECT DISTINCT
  *
FROM
  (
    WITH RECURSIVE
      pg_def_16 AS (
        SELECT
          p17.t0_tag AS t0_tag,
          p17.t0_value AS t0_value
        FROM
          (
            SELECT DISTINCT
              'identity:Organization'::text AS t0_tag,
              incoming.v0 AS t0_value
            FROM
              unnest($1::uuid[]) AS incoming (v0)
          ) AS p17
        WHERE
          p17.t0_tag = 'identity:Organization'
      ),
      pg_def_18 AS (
        SELECT
          p19.t0_tag AS t0_tag,
          p19.t0_value AS t0_value
        FROM
          (
            SELECT DISTINCT
              'identity:User'::text AS t0_tag,
              s."user_id" AS t0_value
            FROM
              "public"."active_users" AS s
            WHERE
              s."user_id" IS NOT NULL
          ) AS p19
        WHERE
          p19.t0_tag = 'identity:User'
      ),
      pg_def_25 AS (
        SELECT
          p26.t0_tag AS t0_tag,
          p26.t0_value AS t0_value
        FROM
          (
            SELECT
              'identity:Organization'::text AS t0_tag,
              incoming.v0 AS t0_value
            FROM
              unnest($1::uuid[]) AS incoming (v0)
          ) AS p26
        WHERE
          p26.t0_tag = 'identity:Organization'
      ),
      pg_def_20 AS (
        SELECT
          p21.t0_tag AS t0_tag,
          p21.t0_value AS t0_value,
          p21.t1_tag AS t1_tag,
          p21.t1_value AS t1_value
        FROM
          (
            SELECT
              p22.t0_tag AS t0_tag,
              p22.t0_value AS t0_value,
              p22.t1_tag AS t1_tag,
              p22.t1_value AS t1_value
            FROM
              (
                SELECT
                  fused_23.t0_tag AS t0_tag,
                  fused_23.t0_value AS t0_value,
                  fused_23.t1_tag AS t1_tag,
                  fused_23.t1_value AS t1_value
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
                  ) AS fused_23
                WHERE
                  fused_23.t0_tag = 'identity:Item'
                  AND fused_23.t1_tag = 'identity:Organization'
              ) AS p22
            WHERE
              EXISTS (
                SELECT
                  p24.t0_tag AS t0_tag,
                  p24.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_25 AS d
                  ) AS p24
                WHERE
                  p24.t0_tag = p22.t1_tag
                  AND p24.t0_value = p22.t1_value
              )
          ) AS p21
        WHERE
          p21.t0_tag = 'identity:Item'::text
          AND p21.t0_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
      ),
      pg_def_36 AS (
        SELECT
          fused_37.t0_tag AS t0_tag,
          fused_37.t0_value AS t0_value,
          fused_37.t1_tag AS t1_tag,
          fused_37.t1_value AS t1_value
        FROM
          (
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
          ) AS fused_37
        WHERE
          fused_37.t0_tag = 'identity:Item'
          AND fused_37.t0_tag = 'identity:Item'::text
          AND fused_37.t0_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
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
          ) AS p45
        WHERE
          p45.t0_tag = 'identity:User'
      ),
      pg_def_46 AS (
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
      pg_def_57 AS (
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
      pg_def_58 AS (
        SELECT
          p59.t0_tag AS t0_tag,
          p59.t0_value AS t0_value,
          p59.t1_tag AS t1_tag,
          p59.t1_value AS t1_value,
          p59.t2_tag AS t2_tag,
          p59.t2_value AS t2_value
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
          ) AS p59
        WHERE
          p59.t0_tag = 'identity:User'
      ),
      pg_def_60 AS (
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
      pg_def_71 AS (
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
      pg_def_72 AS (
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
      pg_def_73 AS (
        SELECT
          p74.t0_tag AS t0_tag,
          p74.t0_value AS t0_value,
          p74.t1_tag AS t1_tag,
          p74.t1_value AS t1_value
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
          ) AS p74
        WHERE
          p74.t0_tag = 'identity:User'
      ),
      pg_def_82 AS (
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
      pg_def_83 AS (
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
      pg_def_92 AS (
        SELECT
          p93.t0_tag AS t0_tag,
          p93.t0_value AS t0_value,
          p93.t1_tag AS t1_tag,
          p93.t1_value AS t1_value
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
          ) AS p93
        WHERE
          p93.t1_tag = 'identity:User'
      ),
      pg_def_95 AS (
        SELECT
          p96.t0_tag AS t0_tag,
          p96.t0_value AS t0_value,
          p96.t1_tag AS t1_tag,
          p96.t1_value AS t1_value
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
          ) AS p96
        WHERE
          p96.t1_tag = 'identity:User'
      ),
      pg_def_104 AS (
        SELECT
          p105.t0_tag AS t0_tag,
          p105.t0_value AS t0_value,
          p105.t1_tag AS t1_tag,
          p105.t1_value AS t1_value,
          p105.t2_tag AS t2_tag,
          p105.t2_value AS t2_value
        FROM
          (
            SELECT
              p106.t0_tag AS t0_tag,
              p106.t0_value AS t0_value,
              p106.t1_tag AS t1_tag,
              p106.t1_value AS t1_value,
              p106.t2_tag AS t2_tag,
              p106.t2_value AS t2_value
            FROM
              (
                SELECT
                  fused_107.t0_tag AS t0_tag,
                  fused_107.t0_value AS t0_value,
                  fused_107.t1_tag AS t1_tag,
                  fused_107.t1_value AS t1_value,
                  fused_107.t2_tag AS t2_tag,
                  fused_107.t2_value AS t2_value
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
                  ) AS fused_107
                WHERE
                  fused_107.t1_tag = 'string'
                  AND fused_107.t2_tag = 'identity:Organization'
                  AND fused_107.t1_tag = 'string'::text
                  AND fused_107.t1_value = 'org_files'::text
              ) AS p106
            WHERE
              EXISTS (
                SELECT
                  p108.t0_tag AS t0_tag,
                  p108.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_25 AS d
                  ) AS p108
                WHERE
                  p108.t0_tag = p106.t2_tag
                  AND p108.t0_value = p106.t2_value
              )
          ) AS p105
        WHERE
          p105.t1_tag = 'string'::text
          AND p105.t1_value = 'org_files'::text
      ),
      pg_def_115 AS (
        SELECT
          p116.t0_tag AS t0_tag,
          p116.t0_value AS t0_value,
          p116.t1_tag AS t1_tag,
          p116.t1_value AS t1_value,
          p116.t2_tag AS t2_tag,
          p116.t2_value AS t2_value
        FROM
          (
            SELECT
              fused_117.t0_tag AS t0_tag,
              fused_117.t0_value AS t0_value,
              fused_117.t1_tag AS t1_tag,
              fused_117.t1_value AS t1_value,
              fused_117.t2_tag AS t2_tag,
              fused_117.t2_value AS t2_value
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
              ) AS fused_117
            WHERE
              fused_117.t0_tag = 'identity:User'
              AND fused_117.t2_tag = 'identity:Organization'
          ) AS p116
        WHERE
          EXISTS (
            SELECT
              p118.t0_tag AS t0_tag,
              p118.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_25 AS d
              ) AS p118
            WHERE
              p118.t0_tag = p116.t2_tag
              AND p118.t0_value = p116.t2_value
          )
      ),
      pg_def_119 AS (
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
      pg_def_109 AS (
        SELECT
          p110.t0_tag AS t0_tag,
          p110.t0_value AS t0_value,
          p110.t1_tag AS t1_tag,
          p110.t1_value AS t1_value
        FROM
          (
            SELECT
              fused_111.t3_tag AS t0_tag,
              fused_111.t3_value AS t0_value,
              fused_111.t5_tag AS t1_tag,
              fused_111.t5_value AS t1_value
            FROM
              (
                SELECT
                  p112.t0_tag AS t0_tag,
                  p112.t0_value AS t0_value,
                  p112.t1_tag AS t1_tag,
                  p112.t1_value AS t1_value,
                  p112.t2_tag AS t2_tag,
                  p112.t2_value AS t2_value,
                  p112.t3_tag AS t3_tag,
                  p112.t3_value AS t3_value,
                  p112.t4_tag AS t4_tag,
                  p112.t4_value AS t4_value,
                  p112.t5_tag AS t5_tag,
                  p112.t5_value AS t5_value,
                  p113.t0_tag AS t6_tag,
                  p113.t0_value AS t6_value
                FROM
                  (
                    SELECT
                      fused_114.t0_tag AS t0_tag,
                      fused_114.t0_value AS t0_value,
                      fused_114.t1_tag AS t1_tag,
                      fused_114.t1_value AS t1_value,
                      fused_114.t2_tag AS t2_tag,
                      fused_114.t2_value AS t2_value,
                      fused_114.t0_tag AS t3_tag,
                      fused_114.t0_value AS t3_value,
                      fused_114.t1_tag AS t4_tag,
                      fused_114.t1_value AS t4_value,
                      fused_114.t2_tag AS t5_tag,
                      fused_114.t2_value AS t5_value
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
                          pg_def_115 AS d
                      ) AS fused_114
                  ) AS p112
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_119 AS d
                  ) AS p113
              ) AS fused_111
            WHERE
              fused_111.t4_tag = fused_111.t6_tag
              AND fused_111.t4_value = fused_111.t6_value
              AND fused_111.t3_tag = 'identity:User'
              AND fused_111.t5_tag = 'identity:Organization'
          ) AS p110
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
                  pg_def_25 AS d
              ) AS p120
            WHERE
              p120.t0_tag = p110.t1_tag
              AND p120.t0_value = p110.t1_value
          )
      ),
      pg_def_128 AS (
        SELECT
          p129.t0_tag AS t0_tag,
          p129.t0_value AS t0_value,
          p129.t1_tag AS t1_tag,
          p129.t1_value AS t1_value,
          p129.t2_tag AS t2_tag,
          p129.t2_value AS t2_value
        FROM
          (
            SELECT
              p130.t0_tag AS t0_tag,
              p130.t0_value AS t0_value,
              p130.t1_tag AS t1_tag,
              p130.t1_value AS t1_value,
              p130.t2_tag AS t2_tag,
              p130.t2_value AS t2_value
            FROM
              (
                SELECT
                  fused_131.t0_tag AS t0_tag,
                  fused_131.t0_value AS t0_value,
                  fused_131.t1_tag AS t1_tag,
                  fused_131.t1_value AS t1_value,
                  fused_131.t2_tag AS t2_tag,
                  fused_131.t2_value AS t2_value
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
                  ) AS fused_131
                WHERE
                  fused_131.t1_tag = 'string'
                  AND fused_131.t2_tag = 'identity:Organization'
                  AND fused_131.t1_tag = 'string'::text
                  AND fused_131.t1_value = 'shared_templates'::text
              ) AS p130
            WHERE
              EXISTS (
                SELECT
                  p132.t0_tag AS t0_tag,
                  p132.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_25 AS d
                  ) AS p132
                WHERE
                  p132.t0_tag = p130.t2_tag
                  AND p132.t0_value = p130.t2_value
              )
          ) AS p129
        WHERE
          p129.t1_tag = 'string'::text
          AND p129.t1_value = 'shared_templates'::text
      ),
      pg_def_143 AS (
        SELECT
          p144.t0_tag AS t0_tag,
          p144.t0_value AS t0_value,
          p144.t1_tag AS t1_tag,
          p144.t1_value AS t1_value,
          p144.t2_tag AS t2_tag,
          p144.t2_value AS t2_value
        FROM
          (
            SELECT
              p145.t0_tag AS t0_tag,
              p145.t0_value AS t0_value,
              p145.t1_tag AS t1_tag,
              p145.t1_value AS t1_value,
              p145.t2_tag AS t2_tag,
              p145.t2_value AS t2_value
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
              ) AS p145
            WHERE
              p145.t2_tag = 'identity:Organization'
          ) AS p144
        WHERE
          EXISTS (
            SELECT
              p146.t0_tag AS t0_tag,
              p146.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_25 AS d
              ) AS p146
            WHERE
              p146.t0_tag = p144.t2_tag
              AND p146.t0_value = p144.t2_value
          )
      ),
      pg_def_147 AS (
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
      pg_def_155 AS (
        SELECT
          p156.t0_tag AS t0_tag,
          p156.t0_value AS t0_value,
          p156.t1_tag AS t1_tag,
          p156.t1_value AS t1_value,
          p156.t2_tag AS t2_tag,
          p156.t2_value AS t2_value
        FROM
          (
            SELECT
              p157.t0_tag AS t0_tag,
              p157.t0_value AS t0_value,
              p157.t1_tag AS t1_tag,
              p157.t1_value AS t1_value,
              p157.t2_tag AS t2_tag,
              p157.t2_value AS t2_value
            FROM
              (
                SELECT
                  fused_158.t0_tag AS t0_tag,
                  fused_158.t0_value AS t0_value,
                  fused_158.t1_tag AS t1_tag,
                  fused_158.t1_value AS t1_value,
                  fused_158.t2_tag AS t2_tag,
                  fused_158.t2_value AS t2_value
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
                  ) AS fused_158
                WHERE
                  fused_158.t1_tag = 'string'
                  AND fused_158.t2_tag = 'identity:Organization'
                  AND fused_158.t1_tag = 'string'::text
                  AND fused_158.t1_value = 'workspaces'::text
              ) AS p157
            WHERE
              EXISTS (
                SELECT
                  p159.t0_tag AS t0_tag,
                  p159.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_25 AS d
                  ) AS p159
                WHERE
                  p159.t0_tag = p157.t2_tag
                  AND p159.t0_value = p157.t2_value
              )
          ) AS p156
        WHERE
          p156.t1_tag = 'string'::text
          AND p156.t1_value = 'workspaces'::text
      ),
      pg_def_160 AS (
        SELECT
          p161.t0_tag AS t0_tag,
          p161.t0_value AS t0_value,
          p161.t1_tag AS t1_tag,
          p161.t1_value AS t1_value
        FROM
          (
            SELECT
              fused_162.t0_tag AS t0_tag,
              fused_162.t0_value AS t0_value,
              fused_162.t2_tag AS t1_tag,
              fused_162.t2_value AS t1_value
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
                  pg_def_115 AS d
              ) AS fused_162
            WHERE
              fused_162.t0_tag = 'identity:User'
              AND fused_162.t2_tag = 'identity:Organization'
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
                  pg_def_25 AS d
              ) AS p163
            WHERE
              p163.t0_tag = p161.t1_tag
              AND p163.t0_value = p161.t1_value
          )
      ),
      pg_def_171 AS (
        SELECT
          p172.t0_tag AS t0_tag,
          p172.t0_value AS t0_value,
          p172.t1_tag AS t1_tag,
          p172.t1_value AS t1_value
        FROM
          (
            SELECT
              p173.t0_tag AS t0_tag,
              p173.t0_value AS t0_value,
              p173.t1_tag AS t1_tag,
              p173.t1_value AS t1_value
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
              ) AS p173
            WHERE
              p173.t1_tag = 'identity:Organization'
          ) AS p172
        WHERE
          EXISTS (
            SELECT
              p174.t0_tag AS t0_tag,
              p174.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_25 AS d
              ) AS p174
            WHERE
              p174.t0_tag = p172.t1_tag
              AND p174.t0_value = p172.t1_value
          )
      ),
      pg_def_38 AS (
        SELECT
          p39.t0_tag AS t0_tag,
          p39.t0_value AS t0_value,
          p39.t1_tag AS t1_tag,
          p39.t1_value AS t1_value,
          p39.t2_tag AS t2_tag,
          p39.t2_value AS t2_value
        FROM
          (
            (
              SELECT
                fused_40.t3_tag AS t0_tag,
                fused_40.t3_value AS t0_value,
                fused_40.t4_tag AS t1_tag,
                fused_40.t4_value AS t1_value,
                fused_40.t5_tag AS t2_tag,
                fused_40.t5_value AS t2_value
              FROM
                (
                  SELECT
                    p41.t0_tag AS t0_tag,
                    p41.t0_value AS t0_value,
                    p41.t1_tag AS t1_tag,
                    p41.t1_value AS t1_value,
                    p41.t2_tag AS t2_tag,
                    p41.t2_value AS t2_value,
                    p41.t3_tag AS t3_tag,
                    p41.t3_value AS t3_value,
                    p41.t4_tag AS t4_tag,
                    p41.t4_value AS t4_value,
                    p41.t5_tag AS t5_tag,
                    p41.t5_value AS t5_value,
                    p42.t0_tag AS t6_tag,
                    p42.t0_value AS t6_value
                  FROM
                    (
                      SELECT
                        fused_43.t0_tag AS t0_tag,
                        fused_43.t0_value AS t0_value,
                        fused_43.t1_tag AS t1_tag,
                        fused_43.t1_value AS t1_value,
                        fused_43.t2_tag AS t2_tag,
                        fused_43.t2_value AS t2_value,
                        fused_43.t0_tag AS t3_tag,
                        fused_43.t0_value AS t3_value,
                        fused_43.t1_tag AS t4_tag,
                        fused_43.t1_value AS t4_value,
                        fused_43.t2_tag AS t5_tag,
                        fused_43.t2_value AS t5_value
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
                            pg_def_44 AS d
                        ) AS fused_43
                    ) AS p41
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value
                      FROM
                        pg_def_46 AS d
                    ) AS p42
                ) AS fused_40
              WHERE
                fused_40.t4_tag = fused_40.t6_tag
                AND fused_40.t4_value = fused_40.t6_value
            )
            UNION ALL
            (
              SELECT
                fused_47.t10_tag AS t0_tag,
                fused_47.t10_value AS t0_value,
                fused_47.t4_tag AS t1_tag,
                fused_47.t4_value AS t1_value,
                fused_47.t3_tag AS t2_tag,
                fused_47.t3_value AS t2_value
              FROM
                (
                  SELECT
                    p48.t0_tag AS t0_tag,
                    p48.t0_value AS t0_value,
                    p48.t1_tag AS t1_tag,
                    p48.t1_value AS t1_value,
                    p48.t2_tag AS t2_tag,
                    p48.t2_value AS t2_value,
                    p48.t3_tag AS t3_tag,
                    p48.t3_value AS t3_value,
                    p48.t4_tag AS t4_tag,
                    p48.t4_value AS t4_value,
                    p48.t5_tag AS t5_tag,
                    p48.t5_value AS t5_value,
                    p48.t6_tag AS t6_tag,
                    p48.t6_value AS t6_value,
                    p48.t7_tag AS t7_tag,
                    p48.t7_value AS t7_value,
                    p48.t8_tag AS t8_tag,
                    p48.t8_value AS t8_value,
                    p48.t9_tag AS t9_tag,
                    p48.t9_value AS t9_value,
                    p48.t10_tag AS t10_tag,
                    p48.t10_value AS t10_value,
                    p48.t11_tag AS t11_tag,
                    p48.t11_value AS t11_value,
                    p49.t0_tag AS t12_tag,
                    p49.t0_value AS t12_value
                  FROM
                    (
                      SELECT
                        fused_50.t0_tag AS t0_tag,
                        fused_50.t0_value AS t0_value,
                        fused_50.t1_tag AS t1_tag,
                        fused_50.t1_value AS t1_value,
                        fused_50.t2_tag AS t2_tag,
                        fused_50.t2_value AS t2_value,
                        fused_50.t3_tag AS t3_tag,
                        fused_50.t3_value AS t3_value,
                        fused_50.t4_tag AS t4_tag,
                        fused_50.t4_value AS t4_value,
                        fused_50.t5_tag AS t5_tag,
                        fused_50.t5_value AS t5_value,
                        fused_50.t6_tag AS t6_tag,
                        fused_50.t6_value AS t6_value,
                        fused_50.t7_tag AS t7_tag,
                        fused_50.t7_value AS t7_value,
                        fused_50.t8_tag AS t8_tag,
                        fused_50.t8_value AS t8_value,
                        fused_50.t9_tag AS t9_tag,
                        fused_50.t9_value AS t9_value,
                        fused_50.t7_tag AS t10_tag,
                        fused_50.t7_value AS t10_value,
                        fused_50.t8_tag AS t11_tag,
                        fused_50.t8_value AS t11_value
                      FROM
                        (
                          SELECT
                            p51.t0_tag AS t0_tag,
                            p51.t0_value AS t0_value,
                            p51.t1_tag AS t1_tag,
                            p51.t1_value AS t1_value,
                            p51.t2_tag AS t2_tag,
                            p51.t2_value AS t2_value,
                            p51.t3_tag AS t3_tag,
                            p51.t3_value AS t3_value,
                            p51.t4_tag AS t4_tag,
                            p51.t4_value AS t4_value,
                            p51.t5_tag AS t5_tag,
                            p51.t5_value AS t5_value,
                            p51.t6_tag AS t6_tag,
                            p51.t6_value AS t6_value,
                            p52.t0_tag AS t7_tag,
                            p52.t0_value AS t7_value,
                            p52.t1_tag AS t8_tag,
                            p52.t1_value AS t8_value,
                            p52.t2_tag AS t9_tag,
                            p52.t2_value AS t9_value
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
                                p53.t6_tag AS t6_tag,
                                p53.t6_value AS t6_value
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
                                    p55.t0_tag AS t6_tag,
                                    p55.t0_value AS t6_value
                                  FROM
                                    (
                                      SELECT
                                        fused_56.t0_tag AS t0_tag,
                                        fused_56.t0_value AS t0_value,
                                        fused_56.t1_tag AS t1_tag,
                                        fused_56.t1_value AS t1_value,
                                        fused_56.t2_tag AS t2_tag,
                                        fused_56.t2_value AS t2_value,
                                        fused_56.t0_tag AS t3_tag,
                                        fused_56.t0_value AS t3_value,
                                        fused_56.t1_tag AS t4_tag,
                                        fused_56.t1_value AS t4_value,
                                        fused_56.t2_tag AS t5_tag,
                                        fused_56.t2_value AS t5_value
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
                                            pg_def_57 AS d
                                        ) AS fused_56
                                    ) AS p54
                                    CROSS JOIN LATERAL (
                                      SELECT
                                        d.t0_tag AS t0_tag,
                                        d.t0_value AS t0_value
                                      FROM
                                        pg_def_46 AS d
                                    ) AS p55
                                ) AS p53
                              WHERE
                                p53.t4_tag = p53.t6_tag
                                AND p53.t4_value = p53.t6_value
                            ) AS p51
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_58 AS d
                            ) AS p52
                        ) AS fused_50
                      WHERE
                        fused_50.t5_tag = fused_50.t9_tag
                        AND fused_50.t5_value = fused_50.t9_value
                    ) AS p48
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value
                      FROM
                        pg_def_60 AS d
                    ) AS p49
                ) AS fused_47
              WHERE
                fused_47.t11_tag = fused_47.t12_tag
                AND fused_47.t11_value = fused_47.t12_value
            )
            UNION ALL
            (
              SELECT
                fused_61.t10_tag AS t0_tag,
                fused_61.t10_value AS t0_value,
                fused_61.t4_tag AS t1_tag,
                fused_61.t4_value AS t1_value,
                fused_61.t3_tag AS t2_tag,
                fused_61.t3_value AS t2_value
              FROM
                (
                  SELECT
                    p62.t0_tag AS t0_tag,
                    p62.t0_value AS t0_value,
                    p62.t1_tag AS t1_tag,
                    p62.t1_value AS t1_value,
                    p62.t2_tag AS t2_tag,
                    p62.t2_value AS t2_value,
                    p62.t3_tag AS t3_tag,
                    p62.t3_value AS t3_value,
                    p62.t4_tag AS t4_tag,
                    p62.t4_value AS t4_value,
                    p62.t5_tag AS t5_tag,
                    p62.t5_value AS t5_value,
                    p62.t6_tag AS t6_tag,
                    p62.t6_value AS t6_value,
                    p62.t7_tag AS t7_tag,
                    p62.t7_value AS t7_value,
                    p62.t8_tag AS t8_tag,
                    p62.t8_value AS t8_value,
                    p62.t9_tag AS t9_tag,
                    p62.t9_value AS t9_value,
                    p63.t0_tag AS t10_tag,
                    p63.t0_value AS t10_value,
                    p63.t1_tag AS t11_tag,
                    p63.t1_value AS t11_value
                  FROM
                    (
                      SELECT
                        fused_64.t0_tag AS t0_tag,
                        fused_64.t0_value AS t0_value,
                        fused_64.t1_tag AS t1_tag,
                        fused_64.t1_value AS t1_value,
                        fused_64.t2_tag AS t2_tag,
                        fused_64.t2_value AS t2_value,
                        fused_64.t3_tag AS t3_tag,
                        fused_64.t3_value AS t3_value,
                        fused_64.t4_tag AS t4_tag,
                        fused_64.t4_value AS t4_value,
                        fused_64.t5_tag AS t5_tag,
                        fused_64.t5_value AS t5_value,
                        fused_64.t6_tag AS t6_tag,
                        fused_64.t6_value AS t6_value,
                        fused_64.t7_tag AS t7_tag,
                        fused_64.t7_value AS t7_value,
                        fused_64.t8_tag AS t8_tag,
                        fused_64.t8_value AS t8_value,
                        fused_64.t7_tag AS t9_tag,
                        fused_64.t7_value AS t9_value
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
                            p65.t6_value AS t6_value,
                            p66.t0_tag AS t7_tag,
                            p66.t0_value AS t7_value,
                            p66.t1_tag AS t8_tag,
                            p66.t1_value AS t8_value
                          FROM
                            (
                              SELECT
                                p67.t0_tag AS t0_tag,
                                p67.t0_value AS t0_value,
                                p67.t1_tag AS t1_tag,
                                p67.t1_value AS t1_value,
                                p67.t2_tag AS t2_tag,
                                p67.t2_value AS t2_value,
                                p67.t3_tag AS t3_tag,
                                p67.t3_value AS t3_value,
                                p67.t4_tag AS t4_tag,
                                p67.t4_value AS t4_value,
                                p67.t5_tag AS t5_tag,
                                p67.t5_value AS t5_value,
                                p67.t6_tag AS t6_tag,
                                p67.t6_value AS t6_value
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
                                    p69.t0_tag AS t6_tag,
                                    p69.t0_value AS t6_value
                                  FROM
                                    (
                                      SELECT
                                        fused_70.t0_tag AS t0_tag,
                                        fused_70.t0_value AS t0_value,
                                        fused_70.t1_tag AS t1_tag,
                                        fused_70.t1_value AS t1_value,
                                        fused_70.t2_tag AS t2_tag,
                                        fused_70.t2_value AS t2_value,
                                        fused_70.t0_tag AS t3_tag,
                                        fused_70.t0_value AS t3_value,
                                        fused_70.t1_tag AS t4_tag,
                                        fused_70.t1_value AS t4_value,
                                        fused_70.t2_tag AS t5_tag,
                                        fused_70.t2_value AS t5_value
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
                                            pg_def_71 AS d
                                        ) AS fused_70
                                    ) AS p68
                                    CROSS JOIN LATERAL (
                                      SELECT
                                        d.t0_tag AS t0_tag,
                                        d.t0_value AS t0_value
                                      FROM
                                        pg_def_46 AS d
                                    ) AS p69
                                ) AS p67
                              WHERE
                                p67.t4_tag = p67.t6_tag
                                AND p67.t4_value = p67.t6_value
                            ) AS p65
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_72 AS d
                            ) AS p66
                        ) AS fused_64
                      WHERE
                        fused_64.t5_tag = fused_64.t8_tag
                        AND fused_64.t5_value = fused_64.t8_value
                    ) AS p62
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_73 AS d
                    ) AS p63
                ) AS fused_61
              WHERE
                fused_61.t9_tag = fused_61.t11_tag
                AND fused_61.t9_value = fused_61.t11_value
            )
            UNION ALL
            (
              SELECT
                fused_75.t7_tag AS t0_tag,
                fused_75.t7_value AS t0_value,
                'string'::text AS t1_tag,
                'editor'::text COLLATE "C" AS t1_value,
                fused_75.t2_tag AS t2_tag,
                fused_75.t2_value AS t2_value
              FROM
                (
                  SELECT
                    p76.t0_tag AS t0_tag,
                    p76.t0_value AS t0_value,
                    p76.t1_tag AS t1_tag,
                    p76.t1_value AS t1_value,
                    p76.t2_tag AS t2_tag,
                    p76.t2_value AS t2_value,
                    p76.t3_tag AS t3_tag,
                    p76.t3_value AS t3_value,
                    p76.t4_tag AS t4_tag,
                    p76.t4_value AS t4_value,
                    p76.t5_tag AS t5_tag,
                    p76.t5_value AS t5_value,
                    p76.t6_tag AS t6_tag,
                    p76.t6_value AS t6_value,
                    p76.t7_tag AS t7_tag,
                    p76.t7_value AS t7_value,
                    p76.t8_tag AS t8_tag,
                    p76.t8_value AS t8_value,
                    p77.t0_tag AS t9_tag,
                    p77.t0_value AS t9_value
                  FROM
                    (
                      SELECT
                        fused_78.t0_tag AS t0_tag,
                        fused_78.t0_value AS t0_value,
                        fused_78.t1_tag AS t1_tag,
                        fused_78.t1_value AS t1_value,
                        fused_78.t2_tag AS t2_tag,
                        fused_78.t2_value AS t2_value,
                        fused_78.t3_tag AS t3_tag,
                        fused_78.t3_value AS t3_value,
                        fused_78.t4_tag AS t4_tag,
                        fused_78.t4_value AS t4_value,
                        fused_78.t5_tag AS t5_tag,
                        fused_78.t5_value AS t5_value,
                        fused_78.t6_tag AS t6_tag,
                        fused_78.t6_value AS t6_value,
                        fused_78.t4_tag AS t7_tag,
                        fused_78.t4_value AS t7_value,
                        fused_78.t5_tag AS t8_tag,
                        fused_78.t5_value AS t8_value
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
                            p80.t0_tag AS t4_tag,
                            p80.t0_value AS t4_value,
                            p80.t1_tag AS t5_tag,
                            p80.t1_value AS t5_value,
                            p80.t2_tag AS t6_tag,
                            p80.t2_value AS t6_value
                          FROM
                            (
                              SELECT
                                fused_81.t0_tag AS t0_tag,
                                fused_81.t0_value AS t0_value,
                                fused_81.t1_tag AS t1_tag,
                                fused_81.t1_value AS t1_value,
                                fused_81.t0_tag AS t2_tag,
                                fused_81.t0_value AS t2_value,
                                fused_81.t1_tag AS t3_tag,
                                fused_81.t1_value AS t3_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value,
                                    d.t1_tag AS t1_tag,
                                    d.t1_value AS t1_value
                                  FROM
                                    pg_def_82 AS d
                                ) AS fused_81
                            ) AS p79
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_58 AS d
                            ) AS p80
                        ) AS fused_78
                      WHERE
                        fused_78.t3_tag = fused_78.t6_tag
                        AND fused_78.t3_value = fused_78.t6_value
                    ) AS p76
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value
                      FROM
                        pg_def_83 AS d
                    ) AS p77
                ) AS fused_75
              WHERE
                fused_75.t8_tag = fused_75.t9_tag
                AND fused_75.t8_value = fused_75.t9_value
            )
            UNION ALL
            (
              SELECT
                fused_84.t7_tag AS t0_tag,
                fused_84.t7_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_84.t2_tag AS t2_tag,
                fused_84.t2_value AS t2_value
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
                    p85.t4_tag AS t4_tag,
                    p85.t4_value AS t4_value,
                    p85.t5_tag AS t5_tag,
                    p85.t5_value AS t5_value,
                    p85.t6_tag AS t6_tag,
                    p85.t6_value AS t6_value,
                    p85.t7_tag AS t7_tag,
                    p85.t7_value AS t7_value,
                    p85.t8_tag AS t8_tag,
                    p85.t8_value AS t8_value,
                    p86.t0_tag AS t9_tag,
                    p86.t0_value AS t9_value
                  FROM
                    (
                      SELECT
                        fused_87.t0_tag AS t0_tag,
                        fused_87.t0_value AS t0_value,
                        fused_87.t1_tag AS t1_tag,
                        fused_87.t1_value AS t1_value,
                        fused_87.t2_tag AS t2_tag,
                        fused_87.t2_value AS t2_value,
                        fused_87.t3_tag AS t3_tag,
                        fused_87.t3_value AS t3_value,
                        fused_87.t4_tag AS t4_tag,
                        fused_87.t4_value AS t4_value,
                        fused_87.t5_tag AS t5_tag,
                        fused_87.t5_value AS t5_value,
                        fused_87.t6_tag AS t6_tag,
                        fused_87.t6_value AS t6_value,
                        fused_87.t4_tag AS t7_tag,
                        fused_87.t4_value AS t7_value,
                        fused_87.t5_tag AS t8_tag,
                        fused_87.t5_value AS t8_value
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
                            p89.t0_tag AS t4_tag,
                            p89.t0_value AS t4_value,
                            p89.t1_tag AS t5_tag,
                            p89.t1_value AS t5_value,
                            p89.t2_tag AS t6_tag,
                            p89.t2_value AS t6_value
                          FROM
                            (
                              SELECT
                                fused_90.t0_tag AS t0_tag,
                                fused_90.t0_value AS t0_value,
                                fused_90.t1_tag AS t1_tag,
                                fused_90.t1_value AS t1_value,
                                fused_90.t0_tag AS t2_tag,
                                fused_90.t0_value AS t2_value,
                                fused_90.t1_tag AS t3_tag,
                                fused_90.t1_value AS t3_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value,
                                    d.t1_tag AS t1_tag,
                                    d.t1_value AS t1_value
                                  FROM
                                    pg_def_82 AS d
                                ) AS fused_90
                            ) AS p88
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_58 AS d
                            ) AS p89
                        ) AS fused_87
                      WHERE
                        fused_87.t3_tag = fused_87.t6_tag
                        AND fused_87.t3_value = fused_87.t6_value
                    ) AS p85
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value
                      FROM
                        pg_def_60 AS d
                    ) AS p86
                ) AS fused_84
              WHERE
                fused_84.t8_tag = fused_84.t9_tag
                AND fused_84.t8_value = fused_84.t9_value
            )
            UNION ALL
            (
              SELECT
                fused_91.t1_tag AS t0_tag,
                fused_91.t1_value AS t0_value,
                'string'::text AS t1_tag,
                'editor'::text COLLATE "C" AS t1_value,
                fused_91.t0_tag AS t2_tag,
                fused_91.t0_value AS t2_value
              FROM
                (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_92 AS d
                ) AS fused_91
            )
            UNION ALL
            (
              SELECT
                fused_94.t1_tag AS t0_tag,
                fused_94.t1_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_94.t0_tag AS t2_tag,
                fused_94.t0_value AS t2_value
              FROM
                (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_95 AS d
                ) AS fused_94
            )
            UNION ALL
            (
              SELECT
                fused_97.t6_tag AS t0_tag,
                fused_97.t6_value AS t0_value,
                'string'::text AS t1_tag,
                'viewer'::text COLLATE "C" AS t1_value,
                fused_97.t5_tag AS t2_tag,
                fused_97.t5_value AS t2_value
              FROM
                (
                  SELECT
                    p98.t0_tag AS t0_tag,
                    p98.t0_value AS t0_value,
                    p98.t1_tag AS t1_tag,
                    p98.t1_value AS t1_value,
                    p98.t2_tag AS t2_tag,
                    p98.t2_value AS t2_value,
                    p98.t3_tag AS t3_tag,
                    p98.t3_value AS t3_value,
                    p98.t4_tag AS t4_tag,
                    p98.t4_value AS t4_value,
                    p98.t5_tag AS t5_tag,
                    p98.t5_value AS t5_value,
                    p99.t0_tag AS t6_tag,
                    p99.t0_value AS t6_value,
                    p99.t1_tag AS t7_tag,
                    p99.t1_value AS t7_value
                  FROM
                    (
                      SELECT
                        fused_100.t0_tag AS t0_tag,
                        fused_100.t0_value AS t0_value,
                        fused_100.t1_tag AS t1_tag,
                        fused_100.t1_value AS t1_value,
                        fused_100.t2_tag AS t2_tag,
                        fused_100.t2_value AS t2_value,
                        fused_100.t3_tag AS t3_tag,
                        fused_100.t3_value AS t3_value,
                        fused_100.t4_tag AS t4_tag,
                        fused_100.t4_value AS t4_value,
                        fused_100.t2_tag AS t5_tag,
                        fused_100.t2_value AS t5_value
                      FROM
                        (
                          SELECT
                            p101.t0_tag AS t0_tag,
                            p101.t0_value AS t0_value,
                            p101.t1_tag AS t1_tag,
                            p101.t1_value AS t1_value,
                            p102.t0_tag AS t2_tag,
                            p102.t0_value AS t2_value,
                            p102.t1_tag AS t3_tag,
                            p102.t1_value AS t3_value,
                            p102.t2_tag AS t4_tag,
                            p102.t2_value AS t4_value
                          FROM
                            (
                              SELECT
                                p103.t0_tag AS t0_tag,
                                p103.t0_value AS t0_value,
                                p103.t0_tag AS t1_tag,
                                p103.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_16 AS d
                                ) AS p103
                            ) AS p101
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_104 AS d
                            ) AS p102
                        ) AS fused_100
                      WHERE
                        fused_100.t3_tag = 'string'::text
                        AND fused_100.t3_value = 'org_files'::text
                        AND fused_100.t1_tag = fused_100.t4_tag
                        AND fused_100.t1_value = fused_100.t4_value
                    ) AS p98
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_109 AS d
                    ) AS p99
                ) AS fused_97
              WHERE
                fused_97.t1_tag = fused_97.t7_tag
                AND fused_97.t1_value = fused_97.t7_value
                AND fused_97.t1_tag = 'identity:Organization'
            )
            UNION ALL
            (
              SELECT
                fused_121.t6_tag AS t0_tag,
                fused_121.t6_value AS t0_value,
                'string'::text AS t1_tag,
                'editor'::text COLLATE "C" AS t1_value,
                fused_121.t5_tag AS t2_tag,
                fused_121.t5_value AS t2_value
              FROM
                (
                  SELECT
                    p122.t0_tag AS t0_tag,
                    p122.t0_value AS t0_value,
                    p122.t1_tag AS t1_tag,
                    p122.t1_value AS t1_value,
                    p122.t2_tag AS t2_tag,
                    p122.t2_value AS t2_value,
                    p122.t3_tag AS t3_tag,
                    p122.t3_value AS t3_value,
                    p122.t4_tag AS t4_tag,
                    p122.t4_value AS t4_value,
                    p122.t5_tag AS t5_tag,
                    p122.t5_value AS t5_value,
                    p123.t0_tag AS t6_tag,
                    p123.t0_value AS t6_value,
                    p123.t1_tag AS t7_tag,
                    p123.t1_value AS t7_value
                  FROM
                    (
                      SELECT
                        fused_124.t0_tag AS t0_tag,
                        fused_124.t0_value AS t0_value,
                        fused_124.t1_tag AS t1_tag,
                        fused_124.t1_value AS t1_value,
                        fused_124.t2_tag AS t2_tag,
                        fused_124.t2_value AS t2_value,
                        fused_124.t3_tag AS t3_tag,
                        fused_124.t3_value AS t3_value,
                        fused_124.t4_tag AS t4_tag,
                        fused_124.t4_value AS t4_value,
                        fused_124.t2_tag AS t5_tag,
                        fused_124.t2_value AS t5_value
                      FROM
                        (
                          SELECT
                            p125.t0_tag AS t0_tag,
                            p125.t0_value AS t0_value,
                            p125.t1_tag AS t1_tag,
                            p125.t1_value AS t1_value,
                            p126.t0_tag AS t2_tag,
                            p126.t0_value AS t2_value,
                            p126.t1_tag AS t3_tag,
                            p126.t1_value AS t3_value,
                            p126.t2_tag AS t4_tag,
                            p126.t2_value AS t4_value
                          FROM
                            (
                              SELECT
                                p127.t0_tag AS t0_tag,
                                p127.t0_value AS t0_value,
                                p127.t0_tag AS t1_tag,
                                p127.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_16 AS d
                                ) AS p127
                            ) AS p125
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_128 AS d
                            ) AS p126
                        ) AS fused_124
                      WHERE
                        fused_124.t3_tag = 'string'::text
                        AND fused_124.t3_value = 'shared_templates'::text
                        AND fused_124.t1_tag = fused_124.t4_tag
                        AND fused_124.t1_value = fused_124.t4_value
                    ) AS p122
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_109 AS d
                    ) AS p123
                ) AS fused_121
              WHERE
                fused_121.t1_tag = fused_121.t7_tag
                AND fused_121.t1_value = fused_121.t7_value
                AND fused_121.t1_tag = 'identity:Organization'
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
                                            pg_def_16 AS d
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
                                        pg_def_143 AS d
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
                                pg_def_147 AS d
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
                        pg_def_109 AS d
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
                fused_148.t6_tag AS t0_tag,
                fused_148.t6_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_148.t5_tag AS t2_tag,
                fused_148.t5_value AS t2_value
              FROM
                (
                  SELECT
                    p149.t0_tag AS t0_tag,
                    p149.t0_value AS t0_value,
                    p149.t1_tag AS t1_tag,
                    p149.t1_value AS t1_value,
                    p149.t2_tag AS t2_tag,
                    p149.t2_value AS t2_value,
                    p149.t3_tag AS t3_tag,
                    p149.t3_value AS t3_value,
                    p149.t4_tag AS t4_tag,
                    p149.t4_value AS t4_value,
                    p149.t5_tag AS t5_tag,
                    p149.t5_value AS t5_value,
                    p150.t0_tag AS t6_tag,
                    p150.t0_value AS t6_value,
                    p150.t1_tag AS t7_tag,
                    p150.t1_value AS t7_value
                  FROM
                    (
                      SELECT
                        fused_151.t0_tag AS t0_tag,
                        fused_151.t0_value AS t0_value,
                        fused_151.t1_tag AS t1_tag,
                        fused_151.t1_value AS t1_value,
                        fused_151.t2_tag AS t2_tag,
                        fused_151.t2_value AS t2_value,
                        fused_151.t3_tag AS t3_tag,
                        fused_151.t3_value AS t3_value,
                        fused_151.t4_tag AS t4_tag,
                        fused_151.t4_value AS t4_value,
                        fused_151.t2_tag AS t5_tag,
                        fused_151.t2_value AS t5_value
                      FROM
                        (
                          SELECT
                            p152.t0_tag AS t0_tag,
                            p152.t0_value AS t0_value,
                            p152.t1_tag AS t1_tag,
                            p152.t1_value AS t1_value,
                            p153.t0_tag AS t2_tag,
                            p153.t0_value AS t2_value,
                            p153.t1_tag AS t3_tag,
                            p153.t1_value AS t3_value,
                            p153.t2_tag AS t4_tag,
                            p153.t2_value AS t4_value
                          FROM
                            (
                              SELECT
                                p154.t0_tag AS t0_tag,
                                p154.t0_value AS t0_value,
                                p154.t0_tag AS t1_tag,
                                p154.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_16 AS d
                                ) AS p154
                            ) AS p152
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_155 AS d
                            ) AS p153
                        ) AS fused_151
                      WHERE
                        fused_151.t3_tag = 'string'::text
                        AND fused_151.t3_value = 'workspaces'::text
                        AND fused_151.t1_tag = fused_151.t4_tag
                        AND fused_151.t1_value = fused_151.t4_value
                    ) AS p149
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_160 AS d
                    ) AS p150
                ) AS fused_148
              WHERE
                fused_148.t1_tag = fused_148.t7_tag
                AND fused_148.t1_value = fused_148.t7_value
                AND fused_148.t1_tag = 'identity:Organization'
            )
            UNION ALL
            (
              SELECT
                fused_164.t5_tag AS t0_tag,
                fused_164.t5_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_164.t4_tag AS t2_tag,
                fused_164.t4_value AS t2_value
              FROM
                (
                  SELECT
                    p165.t0_tag AS t0_tag,
                    p165.t0_value AS t0_value,
                    p165.t1_tag AS t1_tag,
                    p165.t1_value AS t1_value,
                    p165.t2_tag AS t2_tag,
                    p165.t2_value AS t2_value,
                    p165.t3_tag AS t3_tag,
                    p165.t3_value AS t3_value,
                    p165.t4_tag AS t4_tag,
                    p165.t4_value AS t4_value,
                    p166.t0_tag AS t5_tag,
                    p166.t0_value AS t5_value,
                    p166.t1_tag AS t6_tag,
                    p166.t1_value AS t6_value
                  FROM
                    (
                      SELECT
                        fused_167.t0_tag AS t0_tag,
                        fused_167.t0_value AS t0_value,
                        fused_167.t1_tag AS t1_tag,
                        fused_167.t1_value AS t1_value,
                        fused_167.t2_tag AS t2_tag,
                        fused_167.t2_value AS t2_value,
                        fused_167.t3_tag AS t3_tag,
                        fused_167.t3_value AS t3_value,
                        fused_167.t2_tag AS t4_tag,
                        fused_167.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p168.t0_tag AS t0_tag,
                            p168.t0_value AS t0_value,
                            p168.t1_tag AS t1_tag,
                            p168.t1_value AS t1_value,
                            p169.t0_tag AS t2_tag,
                            p169.t0_value AS t2_value,
                            p169.t1_tag AS t3_tag,
                            p169.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                p170.t0_tag AS t0_tag,
                                p170.t0_value AS t0_value,
                                p170.t0_tag AS t1_tag,
                                p170.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_16 AS d
                                ) AS p170
                            ) AS p168
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_171 AS d
                            ) AS p169
                        ) AS fused_167
                      WHERE
                        fused_167.t1_tag = fused_167.t3_tag
                        AND fused_167.t1_value = fused_167.t3_value
                    ) AS p165
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_109 AS d
                    ) AS p166
                ) AS fused_164
              WHERE
                fused_164.t1_tag = fused_164.t6_tag
                AND fused_164.t1_value = fused_164.t6_value
                AND fused_164.t1_tag = 'identity:Organization'
            )
          ) AS p39
        WHERE
          p39.t0_tag = 'identity:User'
      ),
      pg_def_175 AS (
        SELECT
          fused_176.t0_tag AS t0_tag,
          fused_176.t0_value AS t0_value,
          fused_176.t1_tag AS t1_tag,
          fused_176.t1_value AS t1_value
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
          ) AS fused_176
        WHERE
          fused_176.t1_tag = 'string'
          AND fused_176.t1_tag = 'string'::text
          AND fused_176.t1_value = $3::text
      ),
      pg_def_181 AS (
        SELECT
          fused_182.t0_tag AS t0_tag,
          fused_182.t0_value AS t0_value
        FROM
          (
            SELECT DISTINCT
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
          ) AS fused_182
        WHERE
          fused_182.t0_tag = 'identity:Item'
          AND fused_182.t0_tag = 'identity:Item'::text
          AND fused_182.t0_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
      ),
      pg_def_192 AS (
        SELECT
          fused_193.t0_tag AS t0_tag,
          fused_193.t0_value AS t0_value,
          fused_193.t1_tag AS t1_tag,
          fused_193.t1_value AS t1_value
        FROM
          (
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
          ) AS fused_193
        WHERE
          fused_193.t0_tag = 'identity:Item'
          AND fused_193.t0_tag = 'identity:Item'::text
          AND fused_193.t0_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
      ),
      pg_def_195 AS (
        SELECT
          fused_196.t0_tag AS t0_tag,
          fused_196.t0_value AS t0_value,
          fused_196.t1_tag AS t1_tag,
          fused_196.t1_value AS t1_value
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
          ) AS fused_196
        WHERE
          fused_196.t0_tag = 'identity:Item'
          AND fused_196.t1_tag = 'identity:User'
          AND fused_196.t0_tag = 'identity:Item'::text
          AND fused_196.t0_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
      ),
      pg_def_207 AS (
        SELECT
          p208.t0_tag AS t0_tag,
          p208.t0_value AS t0_value,
          p208.t1_tag AS t1_tag,
          p208.t1_value AS t1_value,
          p208.t2_tag AS t2_tag,
          p208.t2_value AS t2_value
        FROM
          (
            SELECT
              p209.t0_tag AS t0_tag,
              p209.t0_value AS t0_value,
              p209.t1_tag AS t1_tag,
              p209.t1_value AS t1_value,
              p209.t2_tag AS t2_tag,
              p209.t2_value AS t2_value
            FROM
              (
                SELECT
                  fused_210.t0_tag AS t0_tag,
                  fused_210.t0_value AS t0_value,
                  fused_210.t1_tag AS t1_tag,
                  fused_210.t1_value AS t1_value,
                  fused_210.t2_tag AS t2_tag,
                  fused_210.t2_value AS t2_value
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
                  ) AS fused_210
                WHERE
                  fused_210.t0_tag = 'identity:Item'
                  AND fused_210.t2_tag = 'identity:Organization'
              ) AS p209
            WHERE
              EXISTS (
                SELECT
                  p211.t0_tag AS t0_tag,
                  p211.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_25 AS d
                  ) AS p211
                WHERE
                  p211.t0_tag = p209.t2_tag
                  AND p211.t0_value = p209.t2_value
              )
          ) AS p208
        WHERE
          p208.t0_tag = 'identity:Item'::text
          AND p208.t0_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
      ),
      pg_def_219 AS (
        SELECT
          fused_220.t0_tag AS t0_tag,
          fused_220.t0_value AS t0_value,
          fused_220.t1_tag AS t1_tag,
          fused_220.t1_value AS t1_value,
          fused_220.t2_tag AS t2_tag,
          fused_220.t2_value AS t2_value
        FROM
          (
            SELECT
              p221.t0_tag AS t0_tag,
              p221.t0_value AS t0_value,
              p221.t1_tag AS t1_tag,
              p221.t1_value AS t1_value,
              p221.t2_tag AS t2_tag,
              p221.t2_value AS t2_value
            FROM
              (
                SELECT
                  fused_222.t0_tag AS t0_tag,
                  fused_222.t0_value AS t0_value,
                  fused_222.t1_tag AS t1_tag,
                  fused_222.t1_value AS t1_value,
                  fused_222.t2_tag AS t2_tag,
                  fused_222.t2_value AS t2_value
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
                  ) AS fused_222
                WHERE
                  fused_222.t0_tag = 'identity:Item'
                  AND fused_222.t1_tag = 'string'
                  AND fused_222.t2_tag = 'identity:Organization'
                  AND fused_222.t1_tag = 'string'::text
                  AND fused_222.t1_value = 'workspaces'::text
              ) AS p221
            WHERE
              EXISTS (
                SELECT
                  p223.t0_tag AS t0_tag,
                  p223.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_25 AS d
                  ) AS p223
                WHERE
                  p223.t0_tag = p221.t2_tag
                  AND p223.t0_value = p221.t2_value
              )
          ) AS fused_220
        WHERE
          fused_220.t0_tag = 'identity:Item'::text
          AND fused_220.t0_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
          AND fused_220.t1_tag = 'string'::text
          AND fused_220.t1_value = 'workspaces'::text
      ),
      pg_def_231 AS (
        SELECT
          p232.t0_tag AS t0_tag,
          p232.t0_value AS t0_value,
          p232.t1_tag AS t1_tag,
          p232.t1_value AS t1_value
        FROM
          (
            SELECT
              p233.t0_tag AS t0_tag,
              p233.t0_value AS t0_value,
              p233.t1_tag AS t1_tag,
              p233.t1_value AS t1_value
            FROM
              (
                SELECT
                  fused_234.t0_tag AS t0_tag,
                  fused_234.t0_value AS t0_value,
                  fused_234.t1_tag AS t1_tag,
                  fused_234.t1_value AS t1_value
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
                  ) AS fused_234
                WHERE
                  fused_234.t0_tag = 'identity:Item'
                  AND fused_234.t1_tag = 'identity:Organization'
              ) AS p233
            WHERE
              EXISTS (
                SELECT
                  p235.t0_tag AS t0_tag,
                  p235.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_25 AS d
                  ) AS p235
                WHERE
                  p235.t0_tag = p233.t1_tag
                  AND p235.t0_value = p233.t1_value
              )
          ) AS p232
        WHERE
          p232.t0_tag = 'identity:Item'::text
          AND p232.t0_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
      ),
      pg_def_183 AS (
        SELECT
          fused_184.t0_tag AS t0_tag,
          fused_184.t0_value AS t0_value,
          fused_184.t1_tag AS t1_tag,
          fused_184.t1_value AS t1_value,
          fused_184.t2_tag AS t2_tag,
          fused_184.t2_value AS t2_value
        FROM
          (
            (
              SELECT
                fused_185.t7_tag AS t0_tag,
                fused_185.t7_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_185.t2_tag AS t2_tag,
                fused_185.t2_value AS t2_value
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
                    p186.t5_tag AS t5_tag,
                    p186.t5_value AS t5_value,
                    p186.t6_tag AS t6_tag,
                    p186.t6_value AS t6_value,
                    p186.t7_tag AS t7_tag,
                    p186.t7_value AS t7_value,
                    p186.t8_tag AS t8_tag,
                    p186.t8_value AS t8_value,
                    p187.t0_tag AS t9_tag,
                    p187.t0_value AS t9_value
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
                        fused_188.t4_tag AS t4_tag,
                        fused_188.t4_value AS t4_value,
                        fused_188.t5_tag AS t5_tag,
                        fused_188.t5_value AS t5_value,
                        fused_188.t6_tag AS t6_tag,
                        fused_188.t6_value AS t6_value,
                        fused_188.t4_tag AS t7_tag,
                        fused_188.t4_value AS t7_value,
                        fused_188.t5_tag AS t8_tag,
                        fused_188.t5_value AS t8_value
                      FROM
                        (
                          SELECT
                            p189.t0_tag AS t0_tag,
                            p189.t0_value AS t0_value,
                            p189.t1_tag AS t1_tag,
                            p189.t1_value AS t1_value,
                            p189.t2_tag AS t2_tag,
                            p189.t2_value AS t2_value,
                            p189.t3_tag AS t3_tag,
                            p189.t3_value AS t3_value,
                            p190.t0_tag AS t4_tag,
                            p190.t0_value AS t4_value,
                            p190.t1_tag AS t5_tag,
                            p190.t1_value AS t5_value,
                            p190.t2_tag AS t6_tag,
                            p190.t2_value AS t6_value
                          FROM
                            (
                              SELECT
                                fused_191.t0_tag AS t0_tag,
                                fused_191.t0_value AS t0_value,
                                fused_191.t1_tag AS t1_tag,
                                fused_191.t1_value AS t1_value,
                                fused_191.t0_tag AS t2_tag,
                                fused_191.t0_value AS t2_value,
                                fused_191.t1_tag AS t3_tag,
                                fused_191.t1_value AS t3_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value,
                                    d.t1_tag AS t1_tag,
                                    d.t1_value AS t1_value
                                  FROM
                                    pg_def_192 AS d
                                ) AS fused_191
                            ) AS p189
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_58 AS d
                            ) AS p190
                        ) AS fused_188
                      WHERE
                        fused_188.t3_tag = fused_188.t6_tag
                        AND fused_188.t3_value = fused_188.t6_value
                    ) AS p186
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value
                      FROM
                        pg_def_60 AS d
                    ) AS p187
                ) AS fused_185
              WHERE
                fused_185.t8_tag = fused_185.t9_tag
                AND fused_185.t8_value = fused_185.t9_value
            )
            UNION ALL
            (
              SELECT
                fused_194.t1_tag AS t0_tag,
                fused_194.t1_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_194.t0_tag AS t2_tag,
                fused_194.t0_value AS t2_value
              FROM
                (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_195 AS d
                ) AS fused_194
            )
            UNION ALL
            (
              SELECT
                fused_197.t8_tag AS t0_tag,
                fused_197.t8_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_197.t5_tag AS t2_tag,
                fused_197.t5_value AS t2_value
              FROM
                (
                  SELECT
                    p198.t0_tag AS t0_tag,
                    p198.t0_value AS t0_value,
                    p198.t1_tag AS t1_tag,
                    p198.t1_value AS t1_value,
                    p198.t2_tag AS t2_tag,
                    p198.t2_value AS t2_value,
                    p198.t3_tag AS t3_tag,
                    p198.t3_value AS t3_value,
                    p198.t4_tag AS t4_tag,
                    p198.t4_value AS t4_value,
                    p198.t5_tag AS t5_tag,
                    p198.t5_value AS t5_value,
                    p198.t6_tag AS t6_tag,
                    p198.t6_value AS t6_value,
                    p198.t7_tag AS t7_tag,
                    p198.t7_value AS t7_value,
                    p199.t0_tag AS t8_tag,
                    p199.t0_value AS t8_value,
                    p199.t1_tag AS t9_tag,
                    p199.t1_value AS t9_value
                  FROM
                    (
                      SELECT
                        p200.t0_tag AS t0_tag,
                        p200.t0_value AS t0_value,
                        p200.t1_tag AS t1_tag,
                        p200.t1_value AS t1_value,
                        p200.t2_tag AS t2_tag,
                        p200.t2_value AS t2_value,
                        p200.t3_tag AS t3_tag,
                        p200.t3_value AS t3_value,
                        p200.t4_tag AS t4_tag,
                        p200.t4_value AS t4_value,
                        p200.t5_tag AS t5_tag,
                        p200.t5_value AS t5_value,
                        p200.t6_tag AS t6_tag,
                        p200.t6_value AS t6_value,
                        p200.t7_tag AS t7_tag,
                        p200.t7_value AS t7_value
                      FROM
                        (
                          SELECT
                            p201.t0_tag AS t0_tag,
                            p201.t0_value AS t0_value,
                            p201.t1_tag AS t1_tag,
                            p201.t1_value AS t1_value,
                            p201.t2_tag AS t2_tag,
                            p201.t2_value AS t2_value,
                            p201.t3_tag AS t3_tag,
                            p201.t3_value AS t3_value,
                            p201.t4_tag AS t4_tag,
                            p201.t4_value AS t4_value,
                            p201.t5_tag AS t5_tag,
                            p201.t5_value AS t5_value,
                            p201.t6_tag AS t6_tag,
                            p201.t6_value AS t6_value,
                            p202.t0_tag AS t7_tag,
                            p202.t0_value AS t7_value
                          FROM
                            (
                              SELECT
                                fused_203.t0_tag AS t0_tag,
                                fused_203.t0_value AS t0_value,
                                fused_203.t1_tag AS t1_tag,
                                fused_203.t1_value AS t1_value,
                                fused_203.t2_tag AS t2_tag,
                                fused_203.t2_value AS t2_value,
                                fused_203.t3_tag AS t3_tag,
                                fused_203.t3_value AS t3_value,
                                fused_203.t4_tag AS t4_tag,
                                fused_203.t4_value AS t4_value,
                                fused_203.t2_tag AS t5_tag,
                                fused_203.t2_value AS t5_value,
                                fused_203.t3_tag AS t6_tag,
                                fused_203.t3_value AS t6_value
                              FROM
                                (
                                  SELECT
                                    p204.t0_tag AS t0_tag,
                                    p204.t0_value AS t0_value,
                                    p204.t1_tag AS t1_tag,
                                    p204.t1_value AS t1_value,
                                    p205.t0_tag AS t2_tag,
                                    p205.t0_value AS t2_value,
                                    p205.t1_tag AS t3_tag,
                                    p205.t1_value AS t3_value,
                                    p205.t2_tag AS t4_tag,
                                    p205.t2_value AS t4_value
                                  FROM
                                    (
                                      SELECT
                                        p206.t0_tag AS t0_tag,
                                        p206.t0_value AS t0_value,
                                        p206.t0_tag AS t1_tag,
                                        p206.t0_value AS t1_value
                                      FROM
                                        (
                                          SELECT
                                            d.t0_tag AS t0_tag,
                                            d.t0_value AS t0_value
                                          FROM
                                            pg_def_16 AS d
                                        ) AS p206
                                    ) AS p204
                                    CROSS JOIN LATERAL (
                                      SELECT
                                        d.t0_tag AS t0_tag,
                                        d.t0_value AS t0_value,
                                        d.t1_tag AS t1_tag,
                                        d.t1_value AS t1_value,
                                        d.t2_tag AS t2_tag,
                                        d.t2_value AS t2_value
                                      FROM
                                        pg_def_207 AS d
                                    ) AS p205
                                ) AS fused_203
                              WHERE
                                fused_203.t1_tag = fused_203.t4_tag
                                AND fused_203.t1_value = fused_203.t4_value
                            ) AS p201
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_147 AS d
                            ) AS p202
                        ) AS p200
                      WHERE
                        p200.t6_tag = p200.t7_tag
                        AND p200.t6_value = p200.t7_value
                    ) AS p198
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_109 AS d
                    ) AS p199
                ) AS fused_197
              WHERE
                fused_197.t1_tag = fused_197.t9_tag
                AND fused_197.t1_value = fused_197.t9_value
                AND fused_197.t1_tag = 'identity:Organization'
            )
            UNION ALL
            (
              SELECT
                fused_212.t6_tag AS t0_tag,
                fused_212.t6_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_212.t5_tag AS t2_tag,
                fused_212.t5_value AS t2_value
              FROM
                (
                  SELECT
                    p213.t0_tag AS t0_tag,
                    p213.t0_value AS t0_value,
                    p213.t1_tag AS t1_tag,
                    p213.t1_value AS t1_value,
                    p213.t2_tag AS t2_tag,
                    p213.t2_value AS t2_value,
                    p213.t3_tag AS t3_tag,
                    p213.t3_value AS t3_value,
                    p213.t4_tag AS t4_tag,
                    p213.t4_value AS t4_value,
                    p213.t5_tag AS t5_tag,
                    p213.t5_value AS t5_value,
                    p214.t0_tag AS t6_tag,
                    p214.t0_value AS t6_value,
                    p214.t1_tag AS t7_tag,
                    p214.t1_value AS t7_value
                  FROM
                    (
                      SELECT
                        fused_215.t0_tag AS t0_tag,
                        fused_215.t0_value AS t0_value,
                        fused_215.t1_tag AS t1_tag,
                        fused_215.t1_value AS t1_value,
                        fused_215.t2_tag AS t2_tag,
                        fused_215.t2_value AS t2_value,
                        fused_215.t3_tag AS t3_tag,
                        fused_215.t3_value AS t3_value,
                        fused_215.t4_tag AS t4_tag,
                        fused_215.t4_value AS t4_value,
                        fused_215.t2_tag AS t5_tag,
                        fused_215.t2_value AS t5_value
                      FROM
                        (
                          SELECT
                            p216.t0_tag AS t0_tag,
                            p216.t0_value AS t0_value,
                            p216.t1_tag AS t1_tag,
                            p216.t1_value AS t1_value,
                            p217.t0_tag AS t2_tag,
                            p217.t0_value AS t2_value,
                            p217.t1_tag AS t3_tag,
                            p217.t1_value AS t3_value,
                            p217.t2_tag AS t4_tag,
                            p217.t2_value AS t4_value
                          FROM
                            (
                              SELECT
                                p218.t0_tag AS t0_tag,
                                p218.t0_value AS t0_value,
                                p218.t0_tag AS t1_tag,
                                p218.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_16 AS d
                                ) AS p218
                            ) AS p216
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_219 AS d
                            ) AS p217
                        ) AS fused_215
                      WHERE
                        fused_215.t3_tag = 'string'::text
                        AND fused_215.t3_value = 'workspaces'::text
                        AND fused_215.t1_tag = fused_215.t4_tag
                        AND fused_215.t1_value = fused_215.t4_value
                    ) AS p213
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_160 AS d
                    ) AS p214
                ) AS fused_212
              WHERE
                fused_212.t1_tag = fused_212.t7_tag
                AND fused_212.t1_value = fused_212.t7_value
                AND fused_212.t1_tag = 'identity:Organization'
            )
            UNION ALL
            (
              SELECT
                fused_224.t5_tag AS t0_tag,
                fused_224.t5_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_224.t4_tag AS t2_tag,
                fused_224.t4_value AS t2_value
              FROM
                (
                  SELECT
                    p225.t0_tag AS t0_tag,
                    p225.t0_value AS t0_value,
                    p225.t1_tag AS t1_tag,
                    p225.t1_value AS t1_value,
                    p225.t2_tag AS t2_tag,
                    p225.t2_value AS t2_value,
                    p225.t3_tag AS t3_tag,
                    p225.t3_value AS t3_value,
                    p225.t4_tag AS t4_tag,
                    p225.t4_value AS t4_value,
                    p226.t0_tag AS t5_tag,
                    p226.t0_value AS t5_value,
                    p226.t1_tag AS t6_tag,
                    p226.t1_value AS t6_value
                  FROM
                    (
                      SELECT
                        fused_227.t0_tag AS t0_tag,
                        fused_227.t0_value AS t0_value,
                        fused_227.t1_tag AS t1_tag,
                        fused_227.t1_value AS t1_value,
                        fused_227.t2_tag AS t2_tag,
                        fused_227.t2_value AS t2_value,
                        fused_227.t3_tag AS t3_tag,
                        fused_227.t3_value AS t3_value,
                        fused_227.t2_tag AS t4_tag,
                        fused_227.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p228.t0_tag AS t0_tag,
                            p228.t0_value AS t0_value,
                            p228.t1_tag AS t1_tag,
                            p228.t1_value AS t1_value,
                            p229.t0_tag AS t2_tag,
                            p229.t0_value AS t2_value,
                            p229.t1_tag AS t3_tag,
                            p229.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                p230.t0_tag AS t0_tag,
                                p230.t0_value AS t0_value,
                                p230.t0_tag AS t1_tag,
                                p230.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_16 AS d
                                ) AS p230
                            ) AS p228
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_231 AS d
                            ) AS p229
                        ) AS fused_227
                      WHERE
                        fused_227.t1_tag = fused_227.t3_tag
                        AND fused_227.t1_value = fused_227.t3_value
                    ) AS p225
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_109 AS d
                    ) AS p226
                ) AS fused_224
              WHERE
                fused_224.t1_tag = fused_224.t6_tag
                AND fused_224.t1_value = fused_224.t6_value
                AND fused_224.t1_tag = 'identity:Organization'
            )
          ) AS fused_184
        WHERE
          fused_184.t0_tag = 'identity:User'
          AND fused_184.t1_tag = 'string'
          AND fused_184.t2_tag = 'identity:Item'
          AND fused_184.t1_tag = 'string'::text
          AND fused_184.t1_value = 'folder_viewer'::text
          AND fused_184.t1_tag = 'string'::text
          AND fused_184.t1_value = 'folder_viewer'::text
          AND fused_184.t2_tag = 'identity:Item'::text
          AND fused_184.t2_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
      ),
      pg_def_27 AS (
        SELECT
          fused_28.t0_tag AS t0_tag,
          fused_28.t0_value AS t0_value,
          fused_28.t1_tag AS t1_tag,
          fused_28.t1_value AS t1_value,
          fused_28.t2_tag AS t2_tag,
          fused_28.t2_value AS t2_value
        FROM
          (
            (
              SELECT
                fused_29.t7_tag AS t0_tag,
                fused_29.t7_value AS t0_value,
                fused_29.t10_tag AS t1_tag,
                fused_29.t10_value AS t1_value,
                fused_29.t2_tag AS t2_tag,
                fused_29.t2_value AS t2_value
              FROM
                (
                  SELECT
                    p30.t0_tag AS t0_tag,
                    p30.t0_value AS t0_value,
                    p30.t1_tag AS t1_tag,
                    p30.t1_value AS t1_value,
                    p30.t2_tag AS t2_tag,
                    p30.t2_value AS t2_value,
                    p30.t3_tag AS t3_tag,
                    p30.t3_value AS t3_value,
                    p30.t4_tag AS t4_tag,
                    p30.t4_value AS t4_value,
                    p30.t5_tag AS t5_tag,
                    p30.t5_value AS t5_value,
                    p30.t6_tag AS t6_tag,
                    p30.t6_value AS t6_value,
                    p30.t7_tag AS t7_tag,
                    p30.t7_value AS t7_value,
                    p30.t8_tag AS t8_tag,
                    p30.t8_value AS t8_value,
                    p31.t0_tag AS t9_tag,
                    p31.t0_value AS t9_value,
                    p31.t1_tag AS t10_tag,
                    p31.t1_value AS t10_value
                  FROM
                    (
                      SELECT
                        fused_32.t0_tag AS t0_tag,
                        fused_32.t0_value AS t0_value,
                        fused_32.t1_tag AS t1_tag,
                        fused_32.t1_value AS t1_value,
                        fused_32.t2_tag AS t2_tag,
                        fused_32.t2_value AS t2_value,
                        fused_32.t3_tag AS t3_tag,
                        fused_32.t3_value AS t3_value,
                        fused_32.t4_tag AS t4_tag,
                        fused_32.t4_value AS t4_value,
                        fused_32.t5_tag AS t5_tag,
                        fused_32.t5_value AS t5_value,
                        fused_32.t6_tag AS t6_tag,
                        fused_32.t6_value AS t6_value,
                        fused_32.t4_tag AS t7_tag,
                        fused_32.t4_value AS t7_value,
                        fused_32.t5_tag AS t8_tag,
                        fused_32.t5_value AS t8_value
                      FROM
                        (
                          SELECT
                            p33.t0_tag AS t0_tag,
                            p33.t0_value AS t0_value,
                            p33.t1_tag AS t1_tag,
                            p33.t1_value AS t1_value,
                            p33.t2_tag AS t2_tag,
                            p33.t2_value AS t2_value,
                            p33.t3_tag AS t3_tag,
                            p33.t3_value AS t3_value,
                            p34.t0_tag AS t4_tag,
                            p34.t0_value AS t4_value,
                            p34.t1_tag AS t5_tag,
                            p34.t1_value AS t5_value,
                            p34.t2_tag AS t6_tag,
                            p34.t2_value AS t6_value
                          FROM
                            (
                              SELECT
                                fused_35.t0_tag AS t0_tag,
                                fused_35.t0_value AS t0_value,
                                fused_35.t1_tag AS t1_tag,
                                fused_35.t1_value AS t1_value,
                                fused_35.t0_tag AS t2_tag,
                                fused_35.t0_value AS t2_value,
                                fused_35.t1_tag AS t3_tag,
                                fused_35.t1_value AS t3_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value,
                                    d.t1_tag AS t1_tag,
                                    d.t1_value AS t1_value
                                  FROM
                                    pg_def_36 AS d
                                ) AS fused_35
                            ) AS p33
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_38 AS d
                            ) AS p34
                        ) AS fused_32
                      WHERE
                        fused_32.t3_tag = fused_32.t6_tag
                        AND fused_32.t3_value = fused_32.t6_value
                    ) AS p30
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_175 AS d
                    ) AS p31
                ) AS fused_29
              WHERE
                fused_29.t8_tag = fused_29.t9_tag
                AND fused_29.t8_value = fused_29.t9_value
                AND fused_29.t7_tag = 'identity:User'
                AND fused_29.t10_tag = 'string'
                AND fused_29.t2_tag = 'identity:Item'
            )
            UNION ALL
            (
              SELECT
                fused_177.t2_tag AS t0_tag,
                fused_177.t2_value AS t0_value,
                'string'::text AS t1_tag,
                'view'::text COLLATE "C" AS t1_value,
                fused_177.t1_tag AS t2_tag,
                fused_177.t1_value AS t2_value
              FROM
                (
                  SELECT
                    p178.t0_tag AS t0_tag,
                    p178.t0_value AS t0_value,
                    p178.t1_tag AS t1_tag,
                    p178.t1_value AS t1_value,
                    p179.t0_tag AS t2_tag,
                    p179.t0_value AS t2_value,
                    p179.t1_tag AS t3_tag,
                    p179.t1_value AS t3_value,
                    p179.t2_tag AS t4_tag,
                    p179.t2_value AS t4_value
                  FROM
                    (
                      SELECT
                        p180.t0_tag AS t0_tag,
                        p180.t0_value AS t0_value,
                        p180.t0_tag AS t1_tag,
                        p180.t0_value AS t1_value
                      FROM
                        (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value
                          FROM
                            pg_def_181 AS d
                        ) AS p180
                    ) AS p178
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value,
                        d.t2_tag AS t2_tag,
                        d.t2_value AS t2_value
                      FROM
                        pg_def_183 AS d
                    ) AS p179
                ) AS fused_177
              WHERE
                fused_177.t3_tag = 'string'::text
                AND fused_177.t3_value = 'folder_viewer'::text
                AND fused_177.t1_tag = fused_177.t4_tag
                AND fused_177.t1_value = fused_177.t4_value
            )
          ) AS fused_28
        WHERE
          fused_28.t0_tag = 'identity:User'
          AND fused_28.t1_tag = 'string'
          AND fused_28.t2_tag = 'identity:Item'
          AND fused_28.t1_tag = 'string'::text
          AND fused_28.t1_value = $3::text
          AND fused_28.t2_tag = 'identity:Item'::text
          AND fused_28.t2_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
      ),
      pg_def_5 AS (
        SELECT
          fused_6.t3_tag AS t0_tag,
          fused_6.t3_value AS t0_value,
          fused_6.t8_tag AS t1_tag,
          fused_6.t8_value AS t1_value,
          fused_6.t6_tag AS t2_tag,
          fused_6.t6_value AS t2_value
        FROM
          (
            SELECT
              p7.t0_tag AS t0_tag,
              p7.t0_value AS t0_value,
              p7.t1_tag AS t1_tag,
              p7.t1_value AS t1_value,
              p7.t2_tag AS t2_tag,
              p7.t2_value AS t2_value,
              p7.t3_tag AS t3_tag,
              p7.t3_value AS t3_value,
              p7.t4_tag AS t4_tag,
              p7.t4_value AS t4_value,
              p7.t5_tag AS t5_tag,
              p7.t5_value AS t5_value,
              p7.t6_tag AS t6_tag,
              p7.t6_value AS t6_value,
              p8.t0_tag AS t7_tag,
              p8.t0_value AS t7_value,
              p8.t1_tag AS t8_tag,
              p8.t1_value AS t8_value,
              p8.t2_tag AS t9_tag,
              p8.t2_value AS t9_value
            FROM
              (
                SELECT
                  fused_9.t0_tag AS t0_tag,
                  fused_9.t0_value AS t0_value,
                  fused_9.t1_tag AS t1_tag,
                  fused_9.t1_value AS t1_value,
                  fused_9.t2_tag AS t2_tag,
                  fused_9.t2_value AS t2_value,
                  fused_9.t3_tag AS t3_tag,
                  fused_9.t3_value AS t3_value,
                  fused_9.t4_tag AS t4_tag,
                  fused_9.t4_value AS t4_value,
                  fused_9.t5_tag AS t5_tag,
                  fused_9.t5_value AS t5_value,
                  fused_9.t4_tag AS t6_tag,
                  fused_9.t4_value AS t6_value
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
                      p11.t0_tag AS t4_tag,
                      p11.t0_value AS t4_value,
                      p11.t1_tag AS t5_tag,
                      p11.t1_value AS t5_value
                    FROM
                      (
                        SELECT
                          p12.t0_tag AS t0_tag,
                          p12.t0_value AS t0_value,
                          p12.t1_tag AS t1_tag,
                          p12.t1_value AS t1_value,
                          p12.t2_tag AS t2_tag,
                          p12.t2_value AS t2_value,
                          p12.t2_tag AS t3_tag,
                          p12.t2_value AS t3_value
                        FROM
                          (
                            SELECT
                              p13.t0_tag AS t0_tag,
                              p13.t0_value AS t0_value,
                              p13.t1_tag AS t1_tag,
                              p13.t1_value AS t1_value,
                              p14.t0_tag AS t2_tag,
                              p14.t0_value AS t2_value
                            FROM
                              (
                                SELECT
                                  p15.t0_tag AS t0_tag,
                                  p15.t0_value AS t0_value,
                                  p15.t0_tag AS t1_tag,
                                  p15.t0_value AS t1_value
                                FROM
                                  (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value
                                    FROM
                                      pg_def_16 AS d
                                  ) AS p15
                              ) AS p13
                              CROSS JOIN LATERAL (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value
                                FROM
                                  pg_def_18 AS d
                              ) AS p14
                          ) AS p12
                      ) AS p10
                      CROSS JOIN LATERAL (
                        SELECT
                          d.t0_tag AS t0_tag,
                          d.t0_value AS t0_value,
                          d.t1_tag AS t1_tag,
                          d.t1_value AS t1_value
                        FROM
                          pg_def_20 AS d
                      ) AS p11
                  ) AS fused_9
                WHERE
                  fused_9.t1_tag = fused_9.t5_tag
                  AND fused_9.t1_value = fused_9.t5_value
              ) AS p7
              CROSS JOIN LATERAL (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value,
                  d.t1_tag AS t1_tag,
                  d.t1_value AS t1_value,
                  d.t2_tag AS t2_tag,
                  d.t2_value AS t2_value
                FROM
                  pg_def_27 AS d
              ) AS p8
          ) AS fused_6
        WHERE
          fused_6.t3_tag = fused_6.t7_tag
          AND fused_6.t3_value = fused_6.t7_value
          AND fused_6.t6_tag = fused_6.t9_tag
          AND fused_6.t6_value = fused_6.t9_value
          AND fused_6.t1_tag = 'identity:Organization'
          AND fused_6.t3_tag = 'identity:User'
          AND fused_6.t8_tag = 'string'
          AND fused_6.t6_tag = 'identity:Item'
          AND fused_6.t8_tag = 'string'::text
          AND fused_6.t8_value = $3::text
          AND fused_6.t6_tag = 'identity:Item'::text
          AND fused_6.t6_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
      ),
      pg_def_244 AS (
        SELECT
          p245.t0_tag AS t0_tag,
          p245.t0_value AS t0_value
        FROM
          (
            SELECT
              'identity:User'::text AS t0_tag,
              s."user_id" AS t0_value
            FROM
              "public"."suspended_users" AS s
            WHERE
              s."user_id" IS NOT NULL
          ) AS p245
        WHERE
          p245.t0_tag = 'identity:User'
      ),
      pg_def_242 AS (
        SELECT
          fused_243.t0_tag AS t0_tag,
          fused_243.t0_value AS t0_value,
          'string'::text AS t1_tag,
          $3::text COLLATE "C" AS t1_value,
          'identity:Item'::text AS t2_tag,
          $2::text COLLATE "C" AS t2_value
        FROM
          (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value
            FROM
              pg_def_244 AS d
          ) AS fused_243
        WHERE
          fused_243.t0_tag = 'identity:User'
          AND fused_243.t0_tag = 'identity:User'
          AND 'string'::text = 'string'
          AND 'identity:Item'::text = 'identity:Item'
          AND 'string'::text = 'string'::text
          AND $3::text = $3::text
          AND 'identity:Item'::text = 'identity:Item'::text
          AND $2::text = $2::text
      ),
      pg_def_1 AS (
        SELECT
          fused_2.t3_tag AS t0_tag,
          fused_2.t3_value AS t0_value,
          fused_2.t4_tag AS t1_tag,
          fused_2.t4_value AS t1_value,
          fused_2.t5_tag AS t2_tag,
          fused_2.t5_value AS t2_value
        FROM
          (
            SELECT
              p3.t0_tag AS t0_tag,
              p3.t0_value AS t0_value,
              p3.t1_tag AS t1_tag,
              p3.t1_value AS t1_value,
              p3.t2_tag AS t2_tag,
              p3.t2_value AS t2_value,
              p3.t3_tag AS t3_tag,
              p3.t3_value AS t3_value,
              p3.t4_tag AS t4_tag,
              p3.t4_value AS t4_value,
              p3.t5_tag AS t5_tag,
              p3.t5_value AS t5_value
            FROM
              (
                SELECT
                  fused_4.t0_tag AS t0_tag,
                  fused_4.t0_value AS t0_value,
                  fused_4.t1_tag AS t1_tag,
                  fused_4.t1_value AS t1_value,
                  fused_4.t2_tag AS t2_tag,
                  fused_4.t2_value AS t2_value,
                  fused_4.t0_tag AS t3_tag,
                  fused_4.t0_value AS t3_value,
                  fused_4.t1_tag AS t4_tag,
                  fused_4.t1_value AS t4_value,
                  fused_4.t2_tag AS t5_tag,
                  fused_4.t2_value AS t5_value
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
              ) AS p3
            WHERE
              NOT EXISTS (
                SELECT
                  p236.t0_tag AS t0_tag,
                  p236.t0_value AS t0_value,
                  p236.t1_tag AS t1_tag,
                  p236.t1_value AS t1_value,
                  p236.t2_tag AS t2_tag,
                  p236.t2_value AS t2_value,
                  p236.t3_tag AS t3_tag,
                  p236.t3_value AS t3_value,
                  p236.t4_tag AS t4_tag,
                  p236.t4_value AS t4_value,
                  p236.t5_tag AS t5_tag,
                  p236.t5_value AS t5_value
                FROM
                  (
                    SELECT
                      p237.t0_tag AS t0_tag,
                      p237.t0_value AS t0_value,
                      p237.t1_tag AS t1_tag,
                      p237.t1_value AS t1_value,
                      p237.t2_tag AS t2_tag,
                      p237.t2_value AS t2_value,
                      p237.t3_tag AS t3_tag,
                      p237.t3_value AS t3_value,
                      p237.t4_tag AS t4_tag,
                      p237.t4_value AS t4_value,
                      p237.t5_tag AS t5_tag,
                      p237.t5_value AS t5_value
                    FROM
                      (
                        SELECT
                          p238.t0_tag AS t0_tag,
                          p238.t0_value AS t0_value,
                          p238.t1_tag AS t1_tag,
                          p238.t1_value AS t1_value,
                          p238.t2_tag AS t2_tag,
                          p238.t2_value AS t2_value,
                          p238.t3_tag AS t3_tag,
                          p238.t3_value AS t3_value,
                          p238.t4_tag AS t4_tag,
                          p238.t4_value AS t4_value,
                          p238.t5_tag AS t5_tag,
                          p238.t5_value AS t5_value
                        FROM
                          (
                            SELECT
                              p239.t0_tag AS t0_tag,
                              p239.t0_value AS t0_value,
                              p239.t1_tag AS t1_tag,
                              p239.t1_value AS t1_value,
                              p239.t2_tag AS t2_tag,
                              p239.t2_value AS t2_value,
                              p240.t0_tag AS t3_tag,
                              p240.t0_value AS t3_value,
                              p240.t1_tag AS t4_tag,
                              p240.t1_value AS t4_value,
                              p240.t2_tag AS t5_tag,
                              p240.t2_value AS t5_value
                            FROM
                              (
                                SELECT
                                  p3.t3_tag AS t0_tag,
                                  p3.t3_value AS t0_value,
                                  p3.t4_tag AS t1_tag,
                                  p3.t4_value AS t1_value,
                                  p3.t5_tag AS t2_tag,
                                  p3.t5_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      1 AS unit
                                  ) AS p241
                              ) AS p239
                              CROSS JOIN LATERAL (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value,
                                  d.t1_tag AS t1_tag,
                                  d.t1_value AS t1_value,
                                  d.t2_tag AS t2_tag,
                                  d.t2_value AS t2_value
                                FROM
                                  pg_def_242 AS d
                              ) AS p240
                          ) AS p238
                        WHERE
                          p238.t0_tag = p238.t3_tag
                          AND p238.t0_value = p238.t3_value
                      ) AS p237
                    WHERE
                      p237.t1_tag = p237.t4_tag
                      AND p237.t1_value = p237.t4_value
                  ) AS p236
                WHERE
                  p236.t2_tag = p236.t5_tag
                  AND p236.t2_value = (
                    CASE
                      WHEN p236.t5_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN p236.t5_value::uuid
                    END
                  )
              )
          ) AS fused_2
        WHERE
          fused_2.t3_tag = 'identity:User'
          AND fused_2.t4_tag = 'string'
          AND fused_2.t5_tag = 'identity:Item'
          AND fused_2.t4_tag = 'string'::text
          AND fused_2.t4_value = $3::text
          AND fused_2.t5_tag = 'identity:Item'::text
          AND fused_2.t5_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
      )
    SELECT
      result.t0_tag AS t0_tag,
      result.t0_value::text AS t0_value
    FROM
      (
        SELECT
          fused_0.t0_tag AS t0_tag,
          fused_0.t0_value AS t0_value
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
          fused_0.t1_tag = 'string'::text
          AND fused_0.t1_value = $3::text
          AND fused_0.t2_tag = 'identity:Item'::text
          AND fused_0.t2_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
          AND fused_0.t0_tag = 'identity:User'
      ) AS result
  ) AS "verdict_distinct_bindings"
-- Parameters: ["{\"00000000-0000-0000-0000-000000000098\"}","00000000-0000-0000-0000-000000000004","view"]
