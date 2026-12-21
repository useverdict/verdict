SELECT DISTINCT
  *
FROM
  (
    WITH RECURSIVE
      pg_def_17 AS (
        SELECT
          p18.t0_tag AS t0_tag,
          p18.t0_value AS t0_value
        FROM
          (
            SELECT DISTINCT
              'identity:Organization'::text AS t0_tag,
              incoming.v0 AS t0_value
            FROM
              unnest($3::uuid[]) AS incoming (v0)
          ) AS p18
        WHERE
          p18.t0_tag = 'identity:Organization'
      ),
      pg_def_19 AS (
        SELECT
          fused_20.t0_tag AS t0_tag,
          fused_20.t0_value AS t0_value
        FROM
          (
            SELECT DISTINCT
              'identity:User'::text AS t0_tag,
              s."user_id" AS t0_value
            FROM
              "public"."active_users" AS s
            WHERE
              s."user_id" IS NOT NULL
          ) AS fused_20
        WHERE
          fused_20.t0_tag = 'identity:User'
          AND fused_20.t0_tag = 'identity:User'::text
          AND fused_20.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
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
              unnest($3::uuid[]) AS incoming (v0)
          ) AS p26
        WHERE
          p26.t0_tag = 'identity:Organization'
      ),
      pg_def_21 AS (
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
      ),
      pg_def_36 AS (
        SELECT
          p37.t0_tag AS t0_tag,
          p37.t0_value AS t0_value,
          p37.t1_tag AS t1_tag,
          p37.t1_value AS t1_value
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
          ) AS p37
        WHERE
          p37.t0_tag = 'identity:Item'
      ),
      pg_def_44 AS (
        SELECT
          fused_45.t0_tag AS t0_tag,
          fused_45.t0_value AS t0_value,
          fused_45.t1_tag AS t1_tag,
          fused_45.t1_value AS t1_value,
          fused_45.t2_tag AS t2_tag,
          fused_45.t2_value AS t2_value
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
          ) AS fused_45
        WHERE
          fused_45.t0_tag = 'identity:User'
          AND fused_45.t0_tag = 'identity:User'::text
          AND fused_45.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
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
          fused_59.t0_tag AS t0_tag,
          fused_59.t0_value AS t0_value,
          fused_59.t1_tag AS t1_tag,
          fused_59.t1_value AS t1_value,
          fused_59.t2_tag AS t2_tag,
          fused_59.t2_value AS t2_value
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
          ) AS fused_59
        WHERE
          fused_59.t0_tag = 'identity:User'
          AND fused_59.t0_tag = 'identity:User'::text
          AND fused_59.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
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
          fused_74.t0_tag AS t0_tag,
          fused_74.t0_value AS t0_value,
          fused_74.t1_tag AS t1_tag,
          fused_74.t1_value AS t1_value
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
          ) AS fused_74
        WHERE
          fused_74.t0_tag = 'identity:User'
          AND fused_74.t0_tag = 'identity:User'::text
          AND fused_74.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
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
          fused_93.t0_tag AS t0_tag,
          fused_93.t0_value AS t0_value,
          fused_93.t1_tag AS t1_tag,
          fused_93.t1_value AS t1_value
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
          ) AS fused_93
        WHERE
          fused_93.t1_tag = 'identity:User'
          AND fused_93.t1_tag = 'identity:User'::text
          AND fused_93.t1_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_95 AS (
        SELECT
          fused_96.t0_tag AS t0_tag,
          fused_96.t0_value AS t0_value,
          fused_96.t1_tag AS t1_tag,
          fused_96.t1_value AS t1_value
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
          ) AS fused_96
        WHERE
          fused_96.t1_tag = 'identity:User'
          AND fused_96.t1_tag = 'identity:User'::text
          AND fused_96.t1_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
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
                  ) AS fused_119
                WHERE
                  fused_119.t0_tag = 'identity:User'
                  AND fused_119.t2_tag = 'identity:Organization'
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
                      pg_def_25 AS d
                  ) AS p120
                WHERE
                  p120.t0_tag = p118.t2_tag
                  AND p120.t0_value = p118.t2_value
              )
          ) AS p117
        WHERE
          p117.t0_tag = 'identity:User'::text
          AND p117.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_121 AS (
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
              p111.t0_tag AS t0_tag,
              p111.t0_value AS t0_value,
              p111.t1_tag AS t1_tag,
              p111.t1_value AS t1_value
            FROM
              (
                SELECT
                  fused_112.t3_tag AS t0_tag,
                  fused_112.t3_value AS t0_value,
                  fused_112.t5_tag AS t1_tag,
                  fused_112.t5_value AS t1_value
                FROM
                  (
                    SELECT
                      p113.t0_tag AS t0_tag,
                      p113.t0_value AS t0_value,
                      p113.t1_tag AS t1_tag,
                      p113.t1_value AS t1_value,
                      p113.t2_tag AS t2_tag,
                      p113.t2_value AS t2_value,
                      p113.t3_tag AS t3_tag,
                      p113.t3_value AS t3_value,
                      p113.t4_tag AS t4_tag,
                      p113.t4_value AS t4_value,
                      p113.t5_tag AS t5_tag,
                      p113.t5_value AS t5_value,
                      p114.t0_tag AS t6_tag,
                      p114.t0_value AS t6_value
                    FROM
                      (
                        SELECT
                          fused_115.t0_tag AS t0_tag,
                          fused_115.t0_value AS t0_value,
                          fused_115.t1_tag AS t1_tag,
                          fused_115.t1_value AS t1_value,
                          fused_115.t2_tag AS t2_tag,
                          fused_115.t2_value AS t2_value,
                          fused_115.t0_tag AS t3_tag,
                          fused_115.t0_value AS t3_value,
                          fused_115.t1_tag AS t4_tag,
                          fused_115.t1_value AS t4_value,
                          fused_115.t2_tag AS t5_tag,
                          fused_115.t2_value AS t5_value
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
                              pg_def_116 AS d
                          ) AS fused_115
                      ) AS p113
                      CROSS JOIN LATERAL (
                        SELECT
                          d.t0_tag AS t0_tag,
                          d.t0_value AS t0_value
                        FROM
                          pg_def_121 AS d
                      ) AS p114
                  ) AS fused_112
                WHERE
                  fused_112.t4_tag = fused_112.t6_tag
                  AND fused_112.t4_value = fused_112.t6_value
                  AND fused_112.t3_tag = 'identity:User'
                  AND fused_112.t5_tag = 'identity:Organization'
              ) AS p111
            WHERE
              EXISTS (
                SELECT
                  p122.t0_tag AS t0_tag,
                  p122.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_25 AS d
                  ) AS p122
                WHERE
                  p122.t0_tag = p111.t1_tag
                  AND p122.t0_value = p111.t1_value
              )
          ) AS p110
        WHERE
          p110.t0_tag = 'identity:User'::text
          AND p110.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_130 AS (
        SELECT
          p131.t0_tag AS t0_tag,
          p131.t0_value AS t0_value,
          p131.t1_tag AS t1_tag,
          p131.t1_value AS t1_value,
          p131.t2_tag AS t2_tag,
          p131.t2_value AS t2_value
        FROM
          (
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
                  fused_133.t0_tag AS t0_tag,
                  fused_133.t0_value AS t0_value,
                  fused_133.t1_tag AS t1_tag,
                  fused_133.t1_value AS t1_value,
                  fused_133.t2_tag AS t2_tag,
                  fused_133.t2_value AS t2_value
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
                  ) AS fused_133
                WHERE
                  fused_133.t1_tag = 'string'
                  AND fused_133.t2_tag = 'identity:Organization'
                  AND fused_133.t1_tag = 'string'::text
                  AND fused_133.t1_value = 'shared_templates'::text
              ) AS p132
            WHERE
              EXISTS (
                SELECT
                  p134.t0_tag AS t0_tag,
                  p134.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_25 AS d
                  ) AS p134
                WHERE
                  p134.t0_tag = p132.t2_tag
                  AND p134.t0_value = p132.t2_value
              )
          ) AS p131
        WHERE
          p131.t1_tag = 'string'::text
          AND p131.t1_value = 'shared_templates'::text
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
              ) AS p147
            WHERE
              p147.t2_tag = 'identity:Organization'
          ) AS p146
        WHERE
          EXISTS (
            SELECT
              p148.t0_tag AS t0_tag,
              p148.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_25 AS d
              ) AS p148
            WHERE
              p148.t0_tag = p146.t2_tag
              AND p148.t0_value = p146.t2_value
          )
      ),
      pg_def_149 AS (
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
      pg_def_157 AS (
        SELECT
          p158.t0_tag AS t0_tag,
          p158.t0_value AS t0_value,
          p158.t1_tag AS t1_tag,
          p158.t1_value AS t1_value,
          p158.t2_tag AS t2_tag,
          p158.t2_value AS t2_value
        FROM
          (
            SELECT
              p159.t0_tag AS t0_tag,
              p159.t0_value AS t0_value,
              p159.t1_tag AS t1_tag,
              p159.t1_value AS t1_value,
              p159.t2_tag AS t2_tag,
              p159.t2_value AS t2_value
            FROM
              (
                SELECT
                  fused_160.t0_tag AS t0_tag,
                  fused_160.t0_value AS t0_value,
                  fused_160.t1_tag AS t1_tag,
                  fused_160.t1_value AS t1_value,
                  fused_160.t2_tag AS t2_tag,
                  fused_160.t2_value AS t2_value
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
                  ) AS fused_160
                WHERE
                  fused_160.t1_tag = 'string'
                  AND fused_160.t2_tag = 'identity:Organization'
                  AND fused_160.t1_tag = 'string'::text
                  AND fused_160.t1_value = 'workspaces'::text
              ) AS p159
            WHERE
              EXISTS (
                SELECT
                  p161.t0_tag AS t0_tag,
                  p161.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_25 AS d
                  ) AS p161
                WHERE
                  p161.t0_tag = p159.t2_tag
                  AND p161.t0_value = p159.t2_value
              )
          ) AS p158
        WHERE
          p158.t1_tag = 'string'::text
          AND p158.t1_value = 'workspaces'::text
      ),
      pg_def_162 AS (
        SELECT
          p163.t0_tag AS t0_tag,
          p163.t0_value AS t0_value,
          p163.t1_tag AS t1_tag,
          p163.t1_value AS t1_value
        FROM
          (
            SELECT
              p164.t0_tag AS t0_tag,
              p164.t0_value AS t0_value,
              p164.t1_tag AS t1_tag,
              p164.t1_value AS t1_value
            FROM
              (
                SELECT
                  fused_165.t0_tag AS t0_tag,
                  fused_165.t0_value AS t0_value,
                  fused_165.t2_tag AS t1_tag,
                  fused_165.t2_value AS t1_value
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
                      pg_def_116 AS d
                  ) AS fused_165
                WHERE
                  fused_165.t0_tag = 'identity:User'
                  AND fused_165.t2_tag = 'identity:Organization'
              ) AS p164
            WHERE
              EXISTS (
                SELECT
                  p166.t0_tag AS t0_tag,
                  p166.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_25 AS d
                  ) AS p166
                WHERE
                  p166.t0_tag = p164.t1_tag
                  AND p166.t0_value = p164.t1_value
              )
          ) AS p163
        WHERE
          p163.t0_tag = 'identity:User'::text
          AND p163.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_174 AS (
        SELECT
          p175.t0_tag AS t0_tag,
          p175.t0_value AS t0_value,
          p175.t1_tag AS t1_tag,
          p175.t1_value AS t1_value
        FROM
          (
            SELECT
              p176.t0_tag AS t0_tag,
              p176.t0_value AS t0_value,
              p176.t1_tag AS t1_tag,
              p176.t1_value AS t1_value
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
              ) AS p176
            WHERE
              p176.t1_tag = 'identity:Organization'
          ) AS p175
        WHERE
          EXISTS (
            SELECT
              p177.t0_tag AS t0_tag,
              p177.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_25 AS d
              ) AS p177
            WHERE
              p177.t0_tag = p175.t1_tag
              AND p177.t0_value = p175.t1_value
          )
      ),
      pg_def_38 AS (
        SELECT
          fused_39.t0_tag AS t0_tag,
          fused_39.t0_value AS t0_value,
          fused_39.t1_tag AS t1_tag,
          fused_39.t1_value AS t1_value,
          fused_39.t2_tag AS t2_tag,
          fused_39.t2_value AS t2_value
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
                                    pg_def_17 AS d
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
                fused_123.t6_tag AS t0_tag,
                fused_123.t6_value AS t0_value,
                'string'::text AS t1_tag,
                'editor'::text COLLATE "C" AS t1_value,
                fused_123.t5_tag AS t2_tag,
                fused_123.t5_value AS t2_value
              FROM
                (
                  SELECT
                    p124.t0_tag AS t0_tag,
                    p124.t0_value AS t0_value,
                    p124.t1_tag AS t1_tag,
                    p124.t1_value AS t1_value,
                    p124.t2_tag AS t2_tag,
                    p124.t2_value AS t2_value,
                    p124.t3_tag AS t3_tag,
                    p124.t3_value AS t3_value,
                    p124.t4_tag AS t4_tag,
                    p124.t4_value AS t4_value,
                    p124.t5_tag AS t5_tag,
                    p124.t5_value AS t5_value,
                    p125.t0_tag AS t6_tag,
                    p125.t0_value AS t6_value,
                    p125.t1_tag AS t7_tag,
                    p125.t1_value AS t7_value
                  FROM
                    (
                      SELECT
                        fused_126.t0_tag AS t0_tag,
                        fused_126.t0_value AS t0_value,
                        fused_126.t1_tag AS t1_tag,
                        fused_126.t1_value AS t1_value,
                        fused_126.t2_tag AS t2_tag,
                        fused_126.t2_value AS t2_value,
                        fused_126.t3_tag AS t3_tag,
                        fused_126.t3_value AS t3_value,
                        fused_126.t4_tag AS t4_tag,
                        fused_126.t4_value AS t4_value,
                        fused_126.t2_tag AS t5_tag,
                        fused_126.t2_value AS t5_value
                      FROM
                        (
                          SELECT
                            p127.t0_tag AS t0_tag,
                            p127.t0_value AS t0_value,
                            p127.t1_tag AS t1_tag,
                            p127.t1_value AS t1_value,
                            p128.t0_tag AS t2_tag,
                            p128.t0_value AS t2_value,
                            p128.t1_tag AS t3_tag,
                            p128.t1_value AS t3_value,
                            p128.t2_tag AS t4_tag,
                            p128.t2_value AS t4_value
                          FROM
                            (
                              SELECT
                                p129.t0_tag AS t0_tag,
                                p129.t0_value AS t0_value,
                                p129.t0_tag AS t1_tag,
                                p129.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_17 AS d
                                ) AS p129
                            ) AS p127
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_130 AS d
                            ) AS p128
                        ) AS fused_126
                      WHERE
                        fused_126.t3_tag = 'string'::text
                        AND fused_126.t3_value = 'shared_templates'::text
                        AND fused_126.t1_tag = fused_126.t4_tag
                        AND fused_126.t1_value = fused_126.t4_value
                    ) AS p124
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_109 AS d
                    ) AS p125
                ) AS fused_123
              WHERE
                fused_123.t1_tag = fused_123.t7_tag
                AND fused_123.t1_value = fused_123.t7_value
                AND fused_123.t1_tag = 'identity:Organization'
            )
            UNION ALL
            (
              SELECT
                fused_135.t8_tag AS t0_tag,
                fused_135.t8_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_135.t5_tag AS t2_tag,
                fused_135.t5_value AS t2_value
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
                    p136.t7_value AS t7_value,
                    p137.t0_tag AS t8_tag,
                    p137.t0_value AS t8_value,
                    p137.t1_tag AS t9_tag,
                    p137.t1_value AS t9_value
                  FROM
                    (
                      SELECT
                        p138.t0_tag AS t0_tag,
                        p138.t0_value AS t0_value,
                        p138.t1_tag AS t1_tag,
                        p138.t1_value AS t1_value,
                        p138.t2_tag AS t2_tag,
                        p138.t2_value AS t2_value,
                        p138.t3_tag AS t3_tag,
                        p138.t3_value AS t3_value,
                        p138.t4_tag AS t4_tag,
                        p138.t4_value AS t4_value,
                        p138.t5_tag AS t5_tag,
                        p138.t5_value AS t5_value,
                        p138.t6_tag AS t6_tag,
                        p138.t6_value AS t6_value,
                        p138.t7_tag AS t7_tag,
                        p138.t7_value AS t7_value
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
                            p139.t6_tag AS t6_tag,
                            p139.t6_value AS t6_value,
                            p140.t0_tag AS t7_tag,
                            p140.t0_value AS t7_value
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
                                fused_141.t2_value AS t5_value,
                                fused_141.t3_tag AS t6_tag,
                                fused_141.t3_value AS t6_value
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
                                            pg_def_17 AS d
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
                                fused_141.t1_tag = fused_141.t4_tag
                                AND fused_141.t1_value = fused_141.t4_value
                            ) AS p139
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_149 AS d
                            ) AS p140
                        ) AS p138
                      WHERE
                        p138.t6_tag = p138.t7_tag
                        AND p138.t6_value = p138.t7_value
                    ) AS p136
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_109 AS d
                    ) AS p137
                ) AS fused_135
              WHERE
                fused_135.t1_tag = fused_135.t9_tag
                AND fused_135.t1_value = fused_135.t9_value
                AND fused_135.t1_tag = 'identity:Organization'
            )
            UNION ALL
            (
              SELECT
                fused_150.t6_tag AS t0_tag,
                fused_150.t6_value AS t0_value,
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
                    p152.t0_tag AS t6_tag,
                    p152.t0_value AS t6_value,
                    p152.t1_tag AS t7_tag,
                    p152.t1_value AS t7_value
                  FROM
                    (
                      SELECT
                        fused_153.t0_tag AS t0_tag,
                        fused_153.t0_value AS t0_value,
                        fused_153.t1_tag AS t1_tag,
                        fused_153.t1_value AS t1_value,
                        fused_153.t2_tag AS t2_tag,
                        fused_153.t2_value AS t2_value,
                        fused_153.t3_tag AS t3_tag,
                        fused_153.t3_value AS t3_value,
                        fused_153.t4_tag AS t4_tag,
                        fused_153.t4_value AS t4_value,
                        fused_153.t2_tag AS t5_tag,
                        fused_153.t2_value AS t5_value
                      FROM
                        (
                          SELECT
                            p154.t0_tag AS t0_tag,
                            p154.t0_value AS t0_value,
                            p154.t1_tag AS t1_tag,
                            p154.t1_value AS t1_value,
                            p155.t0_tag AS t2_tag,
                            p155.t0_value AS t2_value,
                            p155.t1_tag AS t3_tag,
                            p155.t1_value AS t3_value,
                            p155.t2_tag AS t4_tag,
                            p155.t2_value AS t4_value
                          FROM
                            (
                              SELECT
                                p156.t0_tag AS t0_tag,
                                p156.t0_value AS t0_value,
                                p156.t0_tag AS t1_tag,
                                p156.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_17 AS d
                                ) AS p156
                            ) AS p154
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_157 AS d
                            ) AS p155
                        ) AS fused_153
                      WHERE
                        fused_153.t3_tag = 'string'::text
                        AND fused_153.t3_value = 'workspaces'::text
                        AND fused_153.t1_tag = fused_153.t4_tag
                        AND fused_153.t1_value = fused_153.t4_value
                    ) AS p151
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_162 AS d
                    ) AS p152
                ) AS fused_150
              WHERE
                fused_150.t1_tag = fused_150.t7_tag
                AND fused_150.t1_value = fused_150.t7_value
                AND fused_150.t1_tag = 'identity:Organization'
            )
            UNION ALL
            (
              SELECT
                fused_167.t5_tag AS t0_tag,
                fused_167.t5_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_167.t4_tag AS t2_tag,
                fused_167.t4_value AS t2_value
              FROM
                (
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
                    p169.t0_tag AS t5_tag,
                    p169.t0_value AS t5_value,
                    p169.t1_tag AS t6_tag,
                    p169.t1_value AS t6_value
                  FROM
                    (
                      SELECT
                        fused_170.t0_tag AS t0_tag,
                        fused_170.t0_value AS t0_value,
                        fused_170.t1_tag AS t1_tag,
                        fused_170.t1_value AS t1_value,
                        fused_170.t2_tag AS t2_tag,
                        fused_170.t2_value AS t2_value,
                        fused_170.t3_tag AS t3_tag,
                        fused_170.t3_value AS t3_value,
                        fused_170.t2_tag AS t4_tag,
                        fused_170.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p171.t0_tag AS t0_tag,
                            p171.t0_value AS t0_value,
                            p171.t1_tag AS t1_tag,
                            p171.t1_value AS t1_value,
                            p172.t0_tag AS t2_tag,
                            p172.t0_value AS t2_value,
                            p172.t1_tag AS t3_tag,
                            p172.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                p173.t0_tag AS t0_tag,
                                p173.t0_value AS t0_value,
                                p173.t0_tag AS t1_tag,
                                p173.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_17 AS d
                                ) AS p173
                            ) AS p171
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_174 AS d
                            ) AS p172
                        ) AS fused_170
                      WHERE
                        fused_170.t1_tag = fused_170.t3_tag
                        AND fused_170.t1_value = fused_170.t3_value
                    ) AS p168
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_109 AS d
                    ) AS p169
                ) AS fused_167
              WHERE
                fused_167.t1_tag = fused_167.t6_tag
                AND fused_167.t1_value = fused_167.t6_value
                AND fused_167.t1_tag = 'identity:Organization'
            )
          ) AS fused_39
        WHERE
          fused_39.t0_tag = 'identity:User'
          AND fused_39.t0_tag = 'identity:User'::text
          AND fused_39.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_178 AS (
        SELECT
          fused_179.t0_tag AS t0_tag,
          fused_179.t0_value AS t0_value,
          fused_179.t1_tag AS t1_tag,
          fused_179.t1_value AS t1_value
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
          ) AS fused_179
        WHERE
          fused_179.t1_tag = 'string'
          AND fused_179.t1_tag = 'string'::text
          AND fused_179.t1_value = $2::text
      ),
      pg_def_184 AS (
        SELECT
          p185.t0_tag AS t0_tag,
          p185.t0_value AS t0_value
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
          ) AS p185
        WHERE
          p185.t0_tag = 'identity:Item'
      ),
      pg_def_195 AS (
        SELECT
          p196.t0_tag AS t0_tag,
          p196.t0_value AS t0_value,
          p196.t1_tag AS t1_tag,
          p196.t1_value AS t1_value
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
          ) AS p196
        WHERE
          p196.t0_tag = 'identity:Item'
      ),
      pg_def_198 AS (
        SELECT
          fused_199.t0_tag AS t0_tag,
          fused_199.t0_value AS t0_value,
          fused_199.t1_tag AS t1_tag,
          fused_199.t1_value AS t1_value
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
          ) AS fused_199
        WHERE
          fused_199.t0_tag = 'identity:Item'
          AND fused_199.t1_tag = 'identity:User'
          AND fused_199.t1_tag = 'identity:User'::text
          AND fused_199.t1_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_210 AS (
        SELECT
          p211.t0_tag AS t0_tag,
          p211.t0_value AS t0_value,
          p211.t1_tag AS t1_tag,
          p211.t1_value AS t1_value,
          p211.t2_tag AS t2_tag,
          p211.t2_value AS t2_value
        FROM
          (
            SELECT
              fused_212.t0_tag AS t0_tag,
              fused_212.t0_value AS t0_value,
              fused_212.t1_tag AS t1_tag,
              fused_212.t1_value AS t1_value,
              fused_212.t2_tag AS t2_tag,
              fused_212.t2_value AS t2_value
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
              ) AS fused_212
            WHERE
              fused_212.t0_tag = 'identity:Item'
              AND fused_212.t2_tag = 'identity:Organization'
          ) AS p211
        WHERE
          EXISTS (
            SELECT
              p213.t0_tag AS t0_tag,
              p213.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_25 AS d
              ) AS p213
            WHERE
              p213.t0_tag = p211.t2_tag
              AND p213.t0_value = p211.t2_value
          )
      ),
      pg_def_221 AS (
        SELECT
          p222.t0_tag AS t0_tag,
          p222.t0_value AS t0_value,
          p222.t1_tag AS t1_tag,
          p222.t1_value AS t1_value,
          p222.t2_tag AS t2_tag,
          p222.t2_value AS t2_value
        FROM
          (
            SELECT
              p223.t0_tag AS t0_tag,
              p223.t0_value AS t0_value,
              p223.t1_tag AS t1_tag,
              p223.t1_value AS t1_value,
              p223.t2_tag AS t2_tag,
              p223.t2_value AS t2_value
            FROM
              (
                SELECT
                  fused_224.t0_tag AS t0_tag,
                  fused_224.t0_value AS t0_value,
                  fused_224.t1_tag AS t1_tag,
                  fused_224.t1_value AS t1_value,
                  fused_224.t2_tag AS t2_tag,
                  fused_224.t2_value AS t2_value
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
                  ) AS fused_224
                WHERE
                  fused_224.t0_tag = 'identity:Item'
                  AND fused_224.t1_tag = 'string'
                  AND fused_224.t2_tag = 'identity:Organization'
                  AND fused_224.t1_tag = 'string'::text
                  AND fused_224.t1_value = 'workspaces'::text
              ) AS p223
            WHERE
              EXISTS (
                SELECT
                  p225.t0_tag AS t0_tag,
                  p225.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_25 AS d
                  ) AS p225
                WHERE
                  p225.t0_tag = p223.t2_tag
                  AND p225.t0_value = p223.t2_value
              )
          ) AS p222
        WHERE
          p222.t1_tag = 'string'::text
          AND p222.t1_value = 'workspaces'::text
      ),
      pg_def_233 AS (
        SELECT
          p234.t0_tag AS t0_tag,
          p234.t0_value AS t0_value,
          p234.t1_tag AS t1_tag,
          p234.t1_value AS t1_value
        FROM
          (
            SELECT
              fused_235.t0_tag AS t0_tag,
              fused_235.t0_value AS t0_value,
              fused_235.t1_tag AS t1_tag,
              fused_235.t1_value AS t1_value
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
              ) AS fused_235
            WHERE
              fused_235.t0_tag = 'identity:Item'
              AND fused_235.t1_tag = 'identity:Organization'
          ) AS p234
        WHERE
          EXISTS (
            SELECT
              p236.t0_tag AS t0_tag,
              p236.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_25 AS d
              ) AS p236
            WHERE
              p236.t0_tag = p234.t1_tag
              AND p236.t0_value = p234.t1_value
          )
      ),
      pg_def_186 AS (
        SELECT
          fused_187.t0_tag AS t0_tag,
          fused_187.t0_value AS t0_value,
          fused_187.t1_tag AS t1_tag,
          fused_187.t1_value AS t1_value,
          fused_187.t2_tag AS t2_tag,
          fused_187.t2_value AS t2_value
        FROM
          (
            (
              SELECT
                fused_188.t7_tag AS t0_tag,
                fused_188.t7_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_188.t2_tag AS t2_tag,
                fused_188.t2_value AS t2_value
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
                    p189.t4_tag AS t4_tag,
                    p189.t4_value AS t4_value,
                    p189.t5_tag AS t5_tag,
                    p189.t5_value AS t5_value,
                    p189.t6_tag AS t6_tag,
                    p189.t6_value AS t6_value,
                    p189.t7_tag AS t7_tag,
                    p189.t7_value AS t7_value,
                    p189.t8_tag AS t8_tag,
                    p189.t8_value AS t8_value,
                    p190.t0_tag AS t9_tag,
                    p190.t0_value AS t9_value
                  FROM
                    (
                      SELECT
                        fused_191.t0_tag AS t0_tag,
                        fused_191.t0_value AS t0_value,
                        fused_191.t1_tag AS t1_tag,
                        fused_191.t1_value AS t1_value,
                        fused_191.t2_tag AS t2_tag,
                        fused_191.t2_value AS t2_value,
                        fused_191.t3_tag AS t3_tag,
                        fused_191.t3_value AS t3_value,
                        fused_191.t4_tag AS t4_tag,
                        fused_191.t4_value AS t4_value,
                        fused_191.t5_tag AS t5_tag,
                        fused_191.t5_value AS t5_value,
                        fused_191.t6_tag AS t6_tag,
                        fused_191.t6_value AS t6_value,
                        fused_191.t4_tag AS t7_tag,
                        fused_191.t4_value AS t7_value,
                        fused_191.t5_tag AS t8_tag,
                        fused_191.t5_value AS t8_value
                      FROM
                        (
                          SELECT
                            p192.t0_tag AS t0_tag,
                            p192.t0_value AS t0_value,
                            p192.t1_tag AS t1_tag,
                            p192.t1_value AS t1_value,
                            p192.t2_tag AS t2_tag,
                            p192.t2_value AS t2_value,
                            p192.t3_tag AS t3_tag,
                            p192.t3_value AS t3_value,
                            p193.t0_tag AS t4_tag,
                            p193.t0_value AS t4_value,
                            p193.t1_tag AS t5_tag,
                            p193.t1_value AS t5_value,
                            p193.t2_tag AS t6_tag,
                            p193.t2_value AS t6_value
                          FROM
                            (
                              SELECT
                                fused_194.t0_tag AS t0_tag,
                                fused_194.t0_value AS t0_value,
                                fused_194.t1_tag AS t1_tag,
                                fused_194.t1_value AS t1_value,
                                fused_194.t0_tag AS t2_tag,
                                fused_194.t0_value AS t2_value,
                                fused_194.t1_tag AS t3_tag,
                                fused_194.t1_value AS t3_value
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
                            ) AS p192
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
                            ) AS p193
                        ) AS fused_191
                      WHERE
                        fused_191.t3_tag = fused_191.t6_tag
                        AND fused_191.t3_value = fused_191.t6_value
                    ) AS p189
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value
                      FROM
                        pg_def_60 AS d
                    ) AS p190
                ) AS fused_188
              WHERE
                fused_188.t8_tag = fused_188.t9_tag
                AND fused_188.t8_value = fused_188.t9_value
            )
            UNION ALL
            (
              SELECT
                fused_197.t1_tag AS t0_tag,
                fused_197.t1_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_197.t0_tag AS t2_tag,
                fused_197.t0_value AS t2_value
              FROM
                (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_198 AS d
                ) AS fused_197
            )
            UNION ALL
            (
              SELECT
                fused_200.t8_tag AS t0_tag,
                fused_200.t8_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_200.t5_tag AS t2_tag,
                fused_200.t5_value AS t2_value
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
                    p201.t7_tag AS t7_tag,
                    p201.t7_value AS t7_value,
                    p202.t0_tag AS t8_tag,
                    p202.t0_value AS t8_value,
                    p202.t1_tag AS t9_tag,
                    p202.t1_value AS t9_value
                  FROM
                    (
                      SELECT
                        p203.t0_tag AS t0_tag,
                        p203.t0_value AS t0_value,
                        p203.t1_tag AS t1_tag,
                        p203.t1_value AS t1_value,
                        p203.t2_tag AS t2_tag,
                        p203.t2_value AS t2_value,
                        p203.t3_tag AS t3_tag,
                        p203.t3_value AS t3_value,
                        p203.t4_tag AS t4_tag,
                        p203.t4_value AS t4_value,
                        p203.t5_tag AS t5_tag,
                        p203.t5_value AS t5_value,
                        p203.t6_tag AS t6_tag,
                        p203.t6_value AS t6_value,
                        p203.t7_tag AS t7_tag,
                        p203.t7_value AS t7_value
                      FROM
                        (
                          SELECT
                            p204.t0_tag AS t0_tag,
                            p204.t0_value AS t0_value,
                            p204.t1_tag AS t1_tag,
                            p204.t1_value AS t1_value,
                            p204.t2_tag AS t2_tag,
                            p204.t2_value AS t2_value,
                            p204.t3_tag AS t3_tag,
                            p204.t3_value AS t3_value,
                            p204.t4_tag AS t4_tag,
                            p204.t4_value AS t4_value,
                            p204.t5_tag AS t5_tag,
                            p204.t5_value AS t5_value,
                            p204.t6_tag AS t6_tag,
                            p204.t6_value AS t6_value,
                            p205.t0_tag AS t7_tag,
                            p205.t0_value AS t7_value
                          FROM
                            (
                              SELECT
                                fused_206.t0_tag AS t0_tag,
                                fused_206.t0_value AS t0_value,
                                fused_206.t1_tag AS t1_tag,
                                fused_206.t1_value AS t1_value,
                                fused_206.t2_tag AS t2_tag,
                                fused_206.t2_value AS t2_value,
                                fused_206.t3_tag AS t3_tag,
                                fused_206.t3_value AS t3_value,
                                fused_206.t4_tag AS t4_tag,
                                fused_206.t4_value AS t4_value,
                                fused_206.t2_tag AS t5_tag,
                                fused_206.t2_value AS t5_value,
                                fused_206.t3_tag AS t6_tag,
                                fused_206.t3_value AS t6_value
                              FROM
                                (
                                  SELECT
                                    p207.t0_tag AS t0_tag,
                                    p207.t0_value AS t0_value,
                                    p207.t1_tag AS t1_tag,
                                    p207.t1_value AS t1_value,
                                    p208.t0_tag AS t2_tag,
                                    p208.t0_value AS t2_value,
                                    p208.t1_tag AS t3_tag,
                                    p208.t1_value AS t3_value,
                                    p208.t2_tag AS t4_tag,
                                    p208.t2_value AS t4_value
                                  FROM
                                    (
                                      SELECT
                                        p209.t0_tag AS t0_tag,
                                        p209.t0_value AS t0_value,
                                        p209.t0_tag AS t1_tag,
                                        p209.t0_value AS t1_value
                                      FROM
                                        (
                                          SELECT
                                            d.t0_tag AS t0_tag,
                                            d.t0_value AS t0_value
                                          FROM
                                            pg_def_17 AS d
                                        ) AS p209
                                    ) AS p207
                                    CROSS JOIN LATERAL (
                                      SELECT
                                        d.t0_tag AS t0_tag,
                                        d.t0_value AS t0_value,
                                        d.t1_tag AS t1_tag,
                                        d.t1_value AS t1_value,
                                        d.t2_tag AS t2_tag,
                                        d.t2_value AS t2_value
                                      FROM
                                        pg_def_210 AS d
                                    ) AS p208
                                ) AS fused_206
                              WHERE
                                fused_206.t1_tag = fused_206.t4_tag
                                AND fused_206.t1_value = fused_206.t4_value
                            ) AS p204
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_149 AS d
                            ) AS p205
                        ) AS p203
                      WHERE
                        p203.t6_tag = p203.t7_tag
                        AND p203.t6_value = p203.t7_value
                    ) AS p201
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_109 AS d
                    ) AS p202
                ) AS fused_200
              WHERE
                fused_200.t1_tag = fused_200.t9_tag
                AND fused_200.t1_value = fused_200.t9_value
                AND fused_200.t1_tag = 'identity:Organization'
            )
            UNION ALL
            (
              SELECT
                fused_214.t6_tag AS t0_tag,
                fused_214.t6_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_214.t5_tag AS t2_tag,
                fused_214.t5_value AS t2_value
              FROM
                (
                  SELECT
                    p215.t0_tag AS t0_tag,
                    p215.t0_value AS t0_value,
                    p215.t1_tag AS t1_tag,
                    p215.t1_value AS t1_value,
                    p215.t2_tag AS t2_tag,
                    p215.t2_value AS t2_value,
                    p215.t3_tag AS t3_tag,
                    p215.t3_value AS t3_value,
                    p215.t4_tag AS t4_tag,
                    p215.t4_value AS t4_value,
                    p215.t5_tag AS t5_tag,
                    p215.t5_value AS t5_value,
                    p216.t0_tag AS t6_tag,
                    p216.t0_value AS t6_value,
                    p216.t1_tag AS t7_tag,
                    p216.t1_value AS t7_value
                  FROM
                    (
                      SELECT
                        fused_217.t0_tag AS t0_tag,
                        fused_217.t0_value AS t0_value,
                        fused_217.t1_tag AS t1_tag,
                        fused_217.t1_value AS t1_value,
                        fused_217.t2_tag AS t2_tag,
                        fused_217.t2_value AS t2_value,
                        fused_217.t3_tag AS t3_tag,
                        fused_217.t3_value AS t3_value,
                        fused_217.t4_tag AS t4_tag,
                        fused_217.t4_value AS t4_value,
                        fused_217.t2_tag AS t5_tag,
                        fused_217.t2_value AS t5_value
                      FROM
                        (
                          SELECT
                            p218.t0_tag AS t0_tag,
                            p218.t0_value AS t0_value,
                            p218.t1_tag AS t1_tag,
                            p218.t1_value AS t1_value,
                            p219.t0_tag AS t2_tag,
                            p219.t0_value AS t2_value,
                            p219.t1_tag AS t3_tag,
                            p219.t1_value AS t3_value,
                            p219.t2_tag AS t4_tag,
                            p219.t2_value AS t4_value
                          FROM
                            (
                              SELECT
                                p220.t0_tag AS t0_tag,
                                p220.t0_value AS t0_value,
                                p220.t0_tag AS t1_tag,
                                p220.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_17 AS d
                                ) AS p220
                            ) AS p218
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_221 AS d
                            ) AS p219
                        ) AS fused_217
                      WHERE
                        fused_217.t3_tag = 'string'::text
                        AND fused_217.t3_value = 'workspaces'::text
                        AND fused_217.t1_tag = fused_217.t4_tag
                        AND fused_217.t1_value = fused_217.t4_value
                    ) AS p215
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_162 AS d
                    ) AS p216
                ) AS fused_214
              WHERE
                fused_214.t1_tag = fused_214.t7_tag
                AND fused_214.t1_value = fused_214.t7_value
                AND fused_214.t1_tag = 'identity:Organization'
            )
            UNION ALL
            (
              SELECT
                fused_226.t5_tag AS t0_tag,
                fused_226.t5_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_226.t4_tag AS t2_tag,
                fused_226.t4_value AS t2_value
              FROM
                (
                  SELECT
                    p227.t0_tag AS t0_tag,
                    p227.t0_value AS t0_value,
                    p227.t1_tag AS t1_tag,
                    p227.t1_value AS t1_value,
                    p227.t2_tag AS t2_tag,
                    p227.t2_value AS t2_value,
                    p227.t3_tag AS t3_tag,
                    p227.t3_value AS t3_value,
                    p227.t4_tag AS t4_tag,
                    p227.t4_value AS t4_value,
                    p228.t0_tag AS t5_tag,
                    p228.t0_value AS t5_value,
                    p228.t1_tag AS t6_tag,
                    p228.t1_value AS t6_value
                  FROM
                    (
                      SELECT
                        fused_229.t0_tag AS t0_tag,
                        fused_229.t0_value AS t0_value,
                        fused_229.t1_tag AS t1_tag,
                        fused_229.t1_value AS t1_value,
                        fused_229.t2_tag AS t2_tag,
                        fused_229.t2_value AS t2_value,
                        fused_229.t3_tag AS t3_tag,
                        fused_229.t3_value AS t3_value,
                        fused_229.t2_tag AS t4_tag,
                        fused_229.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p230.t0_tag AS t0_tag,
                            p230.t0_value AS t0_value,
                            p230.t1_tag AS t1_tag,
                            p230.t1_value AS t1_value,
                            p231.t0_tag AS t2_tag,
                            p231.t0_value AS t2_value,
                            p231.t1_tag AS t3_tag,
                            p231.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                p232.t0_tag AS t0_tag,
                                p232.t0_value AS t0_value,
                                p232.t0_tag AS t1_tag,
                                p232.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_17 AS d
                                ) AS p232
                            ) AS p230
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_233 AS d
                            ) AS p231
                        ) AS fused_229
                      WHERE
                        fused_229.t1_tag = fused_229.t3_tag
                        AND fused_229.t1_value = fused_229.t3_value
                    ) AS p227
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_109 AS d
                    ) AS p228
                ) AS fused_226
              WHERE
                fused_226.t1_tag = fused_226.t6_tag
                AND fused_226.t1_value = fused_226.t6_value
                AND fused_226.t1_tag = 'identity:Organization'
            )
          ) AS fused_187
        WHERE
          fused_187.t0_tag = 'identity:User'
          AND fused_187.t1_tag = 'string'
          AND fused_187.t2_tag = 'identity:Item'
          AND fused_187.t1_tag = 'string'::text
          AND fused_187.t1_value = 'folder_viewer'::text
          AND fused_187.t0_tag = 'identity:User'::text
          AND fused_187.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
          AND fused_187.t1_tag = 'string'::text
          AND fused_187.t1_value = 'folder_viewer'::text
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
                        pg_def_178 AS d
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
                fused_180.t2_tag AS t0_tag,
                fused_180.t2_value AS t0_value,
                'string'::text AS t1_tag,
                'view'::text COLLATE "C" AS t1_value,
                fused_180.t1_tag AS t2_tag,
                fused_180.t1_value AS t2_value
              FROM
                (
                  SELECT
                    p181.t0_tag AS t0_tag,
                    p181.t0_value AS t0_value,
                    p181.t1_tag AS t1_tag,
                    p181.t1_value AS t1_value,
                    p182.t0_tag AS t2_tag,
                    p182.t0_value AS t2_value,
                    p182.t1_tag AS t3_tag,
                    p182.t1_value AS t3_value,
                    p182.t2_tag AS t4_tag,
                    p182.t2_value AS t4_value
                  FROM
                    (
                      SELECT
                        p183.t0_tag AS t0_tag,
                        p183.t0_value AS t0_value,
                        p183.t0_tag AS t1_tag,
                        p183.t0_value AS t1_value
                      FROM
                        (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value
                          FROM
                            pg_def_184 AS d
                        ) AS p183
                    ) AS p181
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value,
                        d.t2_tag AS t2_tag,
                        d.t2_value AS t2_value
                      FROM
                        pg_def_186 AS d
                    ) AS p182
                ) AS fused_180
              WHERE
                fused_180.t3_tag = 'string'::text
                AND fused_180.t3_value = 'folder_viewer'::text
                AND fused_180.t1_tag = fused_180.t4_tag
                AND fused_180.t1_value = fused_180.t4_value
            )
          ) AS fused_28
        WHERE
          fused_28.t0_tag = 'identity:User'
          AND fused_28.t1_tag = 'string'
          AND fused_28.t2_tag = 'identity:Item'
          AND fused_28.t0_tag = 'identity:User'::text
          AND fused_28.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
          AND fused_28.t1_tag = 'string'::text
          AND fused_28.t1_value = $2::text
      ),
      pg_def_6 AS (
        SELECT
          fused_7.t3_tag AS t0_tag,
          fused_7.t3_value AS t0_value,
          fused_7.t8_tag AS t1_tag,
          fused_7.t8_value AS t1_value,
          fused_7.t6_tag AS t2_tag,
          fused_7.t6_value AS t2_value
        FROM
          (
            SELECT
              p8.t0_tag AS t0_tag,
              p8.t0_value AS t0_value,
              p8.t1_tag AS t1_tag,
              p8.t1_value AS t1_value,
              p8.t2_tag AS t2_tag,
              p8.t2_value AS t2_value,
              p8.t3_tag AS t3_tag,
              p8.t3_value AS t3_value,
              p8.t4_tag AS t4_tag,
              p8.t4_value AS t4_value,
              p8.t5_tag AS t5_tag,
              p8.t5_value AS t5_value,
              p8.t6_tag AS t6_tag,
              p8.t6_value AS t6_value,
              p9.t0_tag AS t7_tag,
              p9.t0_value AS t7_value,
              p9.t1_tag AS t8_tag,
              p9.t1_value AS t8_value,
              p9.t2_tag AS t9_tag,
              p9.t2_value AS t9_value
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
                  fused_10.t5_tag AS t5_tag,
                  fused_10.t5_value AS t5_value,
                  fused_10.t4_tag AS t6_tag,
                  fused_10.t4_value AS t6_value
                FROM
                  (
                    SELECT
                      p11.t0_tag AS t0_tag,
                      p11.t0_value AS t0_value,
                      p11.t1_tag AS t1_tag,
                      p11.t1_value AS t1_value,
                      p11.t2_tag AS t2_tag,
                      p11.t2_value AS t2_value,
                      p11.t3_tag AS t3_tag,
                      p11.t3_value AS t3_value,
                      p12.t0_tag AS t4_tag,
                      p12.t0_value AS t4_value,
                      p12.t1_tag AS t5_tag,
                      p12.t1_value AS t5_value
                    FROM
                      (
                        SELECT
                          p13.t0_tag AS t0_tag,
                          p13.t0_value AS t0_value,
                          p13.t1_tag AS t1_tag,
                          p13.t1_value AS t1_value,
                          p13.t2_tag AS t2_tag,
                          p13.t2_value AS t2_value,
                          p13.t2_tag AS t3_tag,
                          p13.t2_value AS t3_value
                        FROM
                          (
                            SELECT
                              p14.t0_tag AS t0_tag,
                              p14.t0_value AS t0_value,
                              p14.t1_tag AS t1_tag,
                              p14.t1_value AS t1_value,
                              p15.t0_tag AS t2_tag,
                              p15.t0_value AS t2_value
                            FROM
                              (
                                SELECT
                                  p16.t0_tag AS t0_tag,
                                  p16.t0_value AS t0_value,
                                  p16.t0_tag AS t1_tag,
                                  p16.t0_value AS t1_value
                                FROM
                                  (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value
                                    FROM
                                      pg_def_17 AS d
                                  ) AS p16
                              ) AS p14
                              CROSS JOIN LATERAL (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value
                                FROM
                                  pg_def_19 AS d
                              ) AS p15
                          ) AS p13
                      ) AS p11
                      CROSS JOIN LATERAL (
                        SELECT
                          d.t0_tag AS t0_tag,
                          d.t0_value AS t0_value,
                          d.t1_tag AS t1_tag,
                          d.t1_value AS t1_value
                        FROM
                          pg_def_21 AS d
                      ) AS p12
                  ) AS fused_10
                WHERE
                  fused_10.t1_tag = fused_10.t5_tag
                  AND fused_10.t1_value = fused_10.t5_value
              ) AS p8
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
              ) AS p9
          ) AS fused_7
        WHERE
          fused_7.t3_tag = fused_7.t7_tag
          AND fused_7.t3_value = fused_7.t7_value
          AND fused_7.t6_tag = fused_7.t9_tag
          AND fused_7.t6_value = fused_7.t9_value
          AND fused_7.t1_tag = 'identity:Organization'
          AND fused_7.t3_tag = 'identity:User'
          AND fused_7.t8_tag = 'string'
          AND fused_7.t6_tag = 'identity:Item'
          AND fused_7.t3_tag = 'identity:User'::text
          AND fused_7.t3_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
          AND fused_7.t8_tag = 'string'::text
          AND fused_7.t8_value = $2::text
      ),
      pg_def_250 AS (
        SELECT
          fused_251.t0_tag AS t0_tag,
          fused_251.t0_value AS t0_value
        FROM
          (
            SELECT
              'identity:User'::text AS t0_tag,
              s."user_id" AS t0_value
            FROM
              "public"."suspended_users" AS s
            WHERE
              s."user_id" IS NOT NULL
          ) AS fused_251
        WHERE
          fused_251.t0_tag = 'identity:User'
          AND fused_251.t0_tag = 'identity:User'::text
          AND fused_251.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      )
    SELECT
      result.t0_tag AS t0_tag,
      result.t0_value::text AS t0_value
    FROM
      (
        SELECT
          fused_0.t5_tag AS t0_tag,
          fused_0.t5_value AS t0_value
        FROM
          (
            SELECT
              p1.t0_tag AS t0_tag,
              p1.t0_value AS t0_value,
              p1.t1_tag AS t1_tag,
              p1.t1_value AS t1_value,
              p1.t2_tag AS t2_tag,
              p1.t2_value AS t2_value,
              p1.t3_tag AS t3_tag,
              p1.t3_value AS t3_value,
              p1.t4_tag AS t4_tag,
              p1.t4_value AS t4_value,
              p1.t5_tag AS t5_tag,
              p1.t5_value AS t5_value
            FROM
              (
                SELECT
                  fused_2.t0_tag AS t0_tag,
                  fused_2.t0_value AS t0_value,
                  fused_2.t1_tag AS t1_tag,
                  fused_2.t1_value AS t1_value,
                  fused_2.t2_tag AS t2_tag,
                  fused_2.t2_value AS t2_value,
                  fused_2.t3_tag AS t3_tag,
                  fused_2.t3_value AS t3_value,
                  fused_2.t4_tag AS t4_tag,
                  fused_2.t4_value AS t4_value,
                  fused_2.t4_tag AS t5_tag,
                  fused_2.t4_value AS t5_value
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
                          'identity:User'::text AS t0_tag,
                          $1::text COLLATE "C" AS t0_value,
                          'string'::text AS t1_tag,
                          $2::text COLLATE "C" AS t1_value
                        FROM
                          (
                            SELECT
                              1 AS unit
                          ) AS fused_5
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
                          pg_def_6 AS d
                      ) AS p4
                  ) AS fused_2
                WHERE
                  fused_2.t0_tag = fused_2.t2_tag
                  AND fused_2.t2_value = (
                    CASE
                      WHEN fused_2.t0_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN fused_2.t0_value::uuid
                    END
                  )
                  AND fused_2.t1_tag = fused_2.t3_tag
                  AND fused_2.t1_value = fused_2.t3_value
              ) AS p1
            WHERE
              NOT EXISTS (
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
                      p238.t7_tag AS t3_tag,
                      p238.t7_value AS t3_value,
                      p238.t8_tag AS t4_tag,
                      p238.t8_value AS t4_value,
                      p238.t9_tag AS t5_tag,
                      p238.t9_value AS t5_value
                    FROM
                      (
                        SELECT
                          p239.t0_tag AS t0_tag,
                          p239.t0_value AS t0_value,
                          p239.t1_tag AS t1_tag,
                          p239.t1_value AS t1_value,
                          p239.t2_tag AS t2_tag,
                          p239.t2_value AS t2_value,
                          p239.t3_tag AS t3_tag,
                          p239.t3_value AS t3_value,
                          p239.t4_tag AS t4_tag,
                          p239.t4_value AS t4_value,
                          p239.t5_tag AS t5_tag,
                          p239.t5_value AS t5_value,
                          p239.t6_tag AS t6_tag,
                          p239.t6_value AS t6_value,
                          p239.t7_tag AS t7_tag,
                          p239.t7_value AS t7_value,
                          p239.t8_tag AS t8_tag,
                          p239.t8_value AS t8_value,
                          p239.t5_tag AS t9_tag,
                          p239.t5_value AS t9_value
                        FROM
                          (
                            SELECT
                              p240.t0_tag AS t0_tag,
                              p240.t0_value AS t0_value,
                              p240.t1_tag AS t1_tag,
                              p240.t1_value AS t1_value,
                              p240.t2_tag AS t2_tag,
                              p240.t2_value AS t2_value,
                              p240.t3_tag AS t3_tag,
                              p240.t3_value AS t3_value,
                              p240.t4_tag AS t4_tag,
                              p240.t4_value AS t4_value,
                              p240.t5_tag AS t5_tag,
                              p240.t5_value AS t5_value,
                              p240.t6_tag AS t6_tag,
                              p240.t6_value AS t6_value,
                              p240.t7_tag AS t7_tag,
                              p240.t7_value AS t7_value,
                              p240.t4_tag AS t8_tag,
                              p240.t4_value AS t8_value
                            FROM
                              (
                                SELECT
                                  p241.t0_tag AS t0_tag,
                                  p241.t0_value AS t0_value,
                                  p241.t1_tag AS t1_tag,
                                  p241.t1_value AS t1_value,
                                  p241.t2_tag AS t2_tag,
                                  p241.t2_value AS t2_value,
                                  p241.t3_tag AS t3_tag,
                                  p241.t3_value AS t3_value,
                                  p241.t4_tag AS t4_tag,
                                  p241.t4_value AS t4_value,
                                  p241.t5_tag AS t5_tag,
                                  p241.t5_value AS t5_value,
                                  p241.t6_tag AS t6_tag,
                                  p241.t6_value AS t6_value,
                                  p241.t3_tag AS t7_tag,
                                  p241.t3_value AS t7_value
                                FROM
                                  (
                                    SELECT
                                      p242.t0_tag AS t0_tag,
                                      p242.t0_value AS t0_value,
                                      p242.t1_tag AS t1_tag,
                                      p242.t1_value AS t1_value,
                                      p242.t2_tag AS t2_tag,
                                      p242.t2_value AS t2_value,
                                      p242.t3_tag AS t3_tag,
                                      p242.t3_value AS t3_value,
                                      p242.t4_tag AS t4_tag,
                                      p242.t4_value AS t4_value,
                                      p242.t5_tag AS t5_tag,
                                      p242.t5_value AS t5_value,
                                      p242.t6_tag AS t6_tag,
                                      p242.t6_value AS t6_value
                                    FROM
                                      (
                                        SELECT
                                          p243.t0_tag AS t0_tag,
                                          p243.t0_value AS t0_value,
                                          p243.t1_tag AS t1_tag,
                                          p243.t1_value AS t1_value,
                                          p243.t2_tag AS t2_tag,
                                          p243.t2_value AS t2_value,
                                          p243.t3_tag AS t3_tag,
                                          p243.t3_value AS t3_value,
                                          p243.t4_tag AS t4_tag,
                                          p243.t4_value AS t4_value,
                                          p243.t5_tag AS t5_tag,
                                          p243.t5_value AS t5_value,
                                          p243.t6_tag AS t6_tag,
                                          p243.t6_value AS t6_value
                                        FROM
                                          (
                                            SELECT
                                              p244.t0_tag AS t0_tag,
                                              p244.t0_value AS t0_value,
                                              p244.t1_tag AS t1_tag,
                                              p244.t1_value AS t1_value,
                                              p244.t2_tag AS t2_tag,
                                              p244.t2_value AS t2_value,
                                              p244.t3_tag AS t3_tag,
                                              p244.t3_value AS t3_value,
                                              p244.t4_tag AS t4_tag,
                                              p244.t4_value AS t4_value,
                                              p244.t5_tag AS t5_tag,
                                              p244.t5_value AS t5_value,
                                              p245.t0_tag AS t6_tag,
                                              p245.t0_value AS t6_value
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
                                                  p246.t2_tag AS t5_tag,
                                                  p246.t2_value AS t5_value
                                                FROM
                                                  (
                                                    SELECT
                                                      p247.t0_tag AS t0_tag,
                                                      p247.t0_value AS t0_value,
                                                      p247.t1_tag AS t1_tag,
                                                      p247.t1_value AS t1_value,
                                                      p247.t2_tag AS t2_tag,
                                                      p247.t2_value AS t2_value,
                                                      p247.t3_tag AS t3_tag,
                                                      p247.t3_value AS t3_value,
                                                      p247.t1_tag AS t4_tag,
                                                      p247.t1_value AS t4_value
                                                    FROM
                                                      (
                                                        SELECT
                                                          p248.t0_tag AS t0_tag,
                                                          p248.t0_value AS t0_value,
                                                          p248.t1_tag AS t1_tag,
                                                          p248.t1_value AS t1_value,
                                                          p248.t2_tag AS t2_tag,
                                                          p248.t2_value AS t2_value,
                                                          p248.t0_tag AS t3_tag,
                                                          p248.t0_value AS t3_value
                                                        FROM
                                                          (
                                                            SELECT
                                                              p1.t0_tag AS t0_tag,
                                                              p1.t0_value AS t0_value,
                                                              p1.t1_tag AS t1_tag,
                                                              p1.t1_value AS t1_value,
                                                              p1.t5_tag AS t2_tag,
                                                              p1.t5_value AS t2_value
                                                            FROM
                                                              (
                                                                SELECT
                                                                  1 AS unit
                                                              ) AS p249
                                                          ) AS p248
                                                      ) AS p247
                                                  ) AS p246
                                              ) AS p244
                                              CROSS JOIN LATERAL (
                                                SELECT
                                                  d.t0_tag AS t0_tag,
                                                  d.t0_value AS t0_value
                                                FROM
                                                  pg_def_250 AS d
                                              ) AS p245
                                          ) AS p243
                                        WHERE
                                          p243.t3_tag = p243.t6_tag
                                          AND p243.t6_value = (
                                            CASE
                                              WHEN p243.t3_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN p243.t3_value::uuid
                                            END
                                          )
                                      ) AS p242
                                    WHERE
                                      p242.t3_tag = 'identity:User'
                                  ) AS p241
                              ) AS p240
                          ) AS p239
                      ) AS p238
                  ) AS p237
              )
          ) AS fused_0
        WHERE
          fused_0.t5_tag = 'identity:Item'
      ) AS result
  ) AS "verdict_distinct_bindings"
-- Parameters: ["00000000-0000-0000-0000-000000000091","view","{\"00000000-0000-0000-0000-000000000098\"}"]
