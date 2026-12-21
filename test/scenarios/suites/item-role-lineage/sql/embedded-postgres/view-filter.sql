SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY
-- Parameters: []

SAVEPOINT verdict_filter_chunk
-- Parameters: []

WITH RECURSIVE
  pg_def_6 AS (
    SELECT
      p7.t0_tag AS t0_tag,
      p7.t0_value AS t0_value
    FROM
      (
        SELECT DISTINCT
          'identity:Item'::text AS t0_tag,
          incoming.v0 AS t0_value
        FROM
          unnest($1::uuid[]) AS incoming (v0)
      ) AS p7
    WHERE
      p7.t0_tag = 'identity:Item'
  ),
  pg_def_29 AS (
    SELECT
      p30.t0_tag AS t0_tag,
      p30.t0_value AS t0_value
    FROM
      (
        SELECT DISTINCT
          'identity:Organization'::text AS t0_tag,
          incoming.v0 AS t0_value
        FROM
          unnest($2::uuid[]) AS incoming (v0)
      ) AS p30
    WHERE
      p30.t0_tag = 'identity:Organization'
  ),
  pg_def_31 AS (
    SELECT
      fused_32.t0_tag AS t0_tag,
      fused_32.t0_value AS t0_value
    FROM
      (
        SELECT DISTINCT
          'identity:User'::text AS t0_tag,
          s."user_id" AS t0_value
        FROM
          "public"."active_users" AS s
        WHERE
          s."user_id" IS NOT NULL
      ) AS fused_32
    WHERE
      fused_32.t0_tag = 'identity:User'
      AND fused_32.t0_tag = 'identity:User'::text
      AND fused_32.t0_value = $3::uuid
  ),
  pg_def_37 AS (
    SELECT
      p38.t0_tag AS t0_tag,
      p38.t0_value AS t0_value
    FROM
      (
        SELECT
          'identity:Organization'::text AS t0_tag,
          incoming.v0 AS t0_value
        FROM
          unnest($2::uuid[]) AS incoming (v0)
      ) AS p38
    WHERE
      p38.t0_tag = 'identity:Organization'
  ),
  pg_def_33 AS (
    SELECT
      p34.t0_tag AS t0_tag,
      p34.t0_value AS t0_value,
      p34.t1_tag AS t1_tag,
      p34.t1_value AS t1_value
    FROM
      (
        SELECT
          fused_35.t0_tag AS t0_tag,
          fused_35.t0_value AS t0_value,
          fused_35.t1_tag AS t1_tag,
          fused_35.t1_value AS t1_value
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
          ) AS fused_35
        WHERE
          fused_35.t0_tag = 'identity:Item'
          AND fused_35.t1_tag = 'identity:Organization'
      ) AS p34
    WHERE
      EXISTS (
        SELECT
          p36.t0_tag AS t0_tag,
          p36.t0_value AS t0_value
        FROM
          (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value
            FROM
              pg_def_37 AS d
          ) AS p36
        WHERE
          p36.t0_tag = p34.t1_tag
          AND p36.t0_value = p34.t1_value
      )
  ),
  pg_def_48 AS (
    SELECT
      p49.t0_tag AS t0_tag,
      p49.t0_value AS t0_value,
      p49.t1_tag AS t1_tag,
      p49.t1_value AS t1_value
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
      ) AS p49
    WHERE
      p49.t0_tag = 'identity:Item'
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
      ) AS fused_57
    WHERE
      fused_57.t0_tag = 'identity:User'
      AND fused_57.t0_tag = 'identity:User'::text
      AND fused_57.t0_value = $3::uuid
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
      ) AS fused_71
    WHERE
      fused_71.t0_tag = 'identity:User'
      AND fused_71.t0_tag = 'identity:User'::text
      AND fused_71.t0_value = $3::uuid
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
  pg_def_84 AS (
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
  pg_def_85 AS (
    SELECT
      fused_86.t0_tag AS t0_tag,
      fused_86.t0_value AS t0_value,
      fused_86.t1_tag AS t1_tag,
      fused_86.t1_value AS t1_value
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
      ) AS fused_86
    WHERE
      fused_86.t0_tag = 'identity:User'
      AND fused_86.t0_tag = 'identity:User'::text
      AND fused_86.t0_value = $3::uuid
  ),
  pg_def_94 AS (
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
      ) AS fused_105
    WHERE
      fused_105.t1_tag = 'identity:User'
      AND fused_105.t1_tag = 'identity:User'::text
      AND fused_105.t1_value = $3::uuid
  ),
  pg_def_107 AS (
    SELECT
      fused_108.t0_tag AS t0_tag,
      fused_108.t0_value AS t0_value,
      fused_108.t1_tag AS t1_tag,
      fused_108.t1_value AS t1_value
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
      ) AS fused_108
    WHERE
      fused_108.t1_tag = 'identity:User'
      AND fused_108.t1_tag = 'identity:User'::text
      AND fused_108.t1_value = $3::uuid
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
                  pg_def_37 AS d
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
              ) AS fused_131
            WHERE
              fused_131.t0_tag = 'identity:User'
              AND fused_131.t2_tag = 'identity:Organization'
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
                  pg_def_37 AS d
              ) AS p132
            WHERE
              p132.t0_tag = p130.t2_tag
              AND p132.t0_value = p130.t2_value
          )
      ) AS p129
    WHERE
      p129.t0_tag = 'identity:User'::text
      AND p129.t0_value = $3::uuid
  ),
  pg_def_133 AS (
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
              fused_124.t3_tag AS t0_tag,
              fused_124.t3_value AS t0_value,
              fused_124.t5_tag AS t1_tag,
              fused_124.t5_value AS t1_value
            FROM
              (
                SELECT
                  p125.t0_tag AS t0_tag,
                  p125.t0_value AS t0_value,
                  p125.t1_tag AS t1_tag,
                  p125.t1_value AS t1_value,
                  p125.t2_tag AS t2_tag,
                  p125.t2_value AS t2_value,
                  p125.t3_tag AS t3_tag,
                  p125.t3_value AS t3_value,
                  p125.t4_tag AS t4_tag,
                  p125.t4_value AS t4_value,
                  p125.t5_tag AS t5_tag,
                  p125.t5_value AS t5_value,
                  p126.t0_tag AS t6_tag,
                  p126.t0_value AS t6_value
                FROM
                  (
                    SELECT
                      fused_127.t0_tag AS t0_tag,
                      fused_127.t0_value AS t0_value,
                      fused_127.t1_tag AS t1_tag,
                      fused_127.t1_value AS t1_value,
                      fused_127.t2_tag AS t2_tag,
                      fused_127.t2_value AS t2_value,
                      fused_127.t0_tag AS t3_tag,
                      fused_127.t0_value AS t3_value,
                      fused_127.t1_tag AS t4_tag,
                      fused_127.t1_value AS t4_value,
                      fused_127.t2_tag AS t5_tag,
                      fused_127.t2_value AS t5_value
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
                          pg_def_128 AS d
                      ) AS fused_127
                  ) AS p125
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_133 AS d
                  ) AS p126
              ) AS fused_124
            WHERE
              fused_124.t4_tag = fused_124.t6_tag
              AND fused_124.t4_value = fused_124.t6_value
              AND fused_124.t3_tag = 'identity:User'
              AND fused_124.t5_tag = 'identity:Organization'
          ) AS p123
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
                  pg_def_37 AS d
              ) AS p134
            WHERE
              p134.t0_tag = p123.t1_tag
              AND p134.t0_value = p123.t1_value
          )
      ) AS p122
    WHERE
      p122.t0_tag = 'identity:User'::text
      AND p122.t0_value = $3::uuid
  ),
  pg_def_142 AS (
    SELECT
      p143.t0_tag AS t0_tag,
      p143.t0_value AS t0_value,
      p143.t1_tag AS t1_tag,
      p143.t1_value AS t1_value,
      p143.t2_tag AS t2_tag,
      p143.t2_value AS t2_value
    FROM
      (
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
              fused_145.t0_tag AS t0_tag,
              fused_145.t0_value AS t0_value,
              fused_145.t1_tag AS t1_tag,
              fused_145.t1_value AS t1_value,
              fused_145.t2_tag AS t2_tag,
              fused_145.t2_value AS t2_value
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
              ) AS fused_145
            WHERE
              fused_145.t1_tag = 'string'
              AND fused_145.t2_tag = 'identity:Organization'
              AND fused_145.t1_tag = 'string'::text
              AND fused_145.t1_value = 'shared_templates'::text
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
                  pg_def_37 AS d
              ) AS p146
            WHERE
              p146.t0_tag = p144.t2_tag
              AND p146.t0_value = p144.t2_value
          )
      ) AS p143
    WHERE
      p143.t1_tag = 'string'::text
      AND p143.t1_value = 'shared_templates'::text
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
          ) AS p159
        WHERE
          p159.t2_tag = 'identity:Organization'
      ) AS p158
    WHERE
      EXISTS (
        SELECT
          p160.t0_tag AS t0_tag,
          p160.t0_value AS t0_value
        FROM
          (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value
            FROM
              pg_def_37 AS d
          ) AS p160
        WHERE
          p160.t0_tag = p158.t2_tag
          AND p160.t0_value = p158.t2_value
      )
  ),
  pg_def_161 AS (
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
  pg_def_169 AS (
    SELECT
      p170.t0_tag AS t0_tag,
      p170.t0_value AS t0_value,
      p170.t1_tag AS t1_tag,
      p170.t1_value AS t1_value,
      p170.t2_tag AS t2_tag,
      p170.t2_value AS t2_value
    FROM
      (
        SELECT
          p171.t0_tag AS t0_tag,
          p171.t0_value AS t0_value,
          p171.t1_tag AS t1_tag,
          p171.t1_value AS t1_value,
          p171.t2_tag AS t2_tag,
          p171.t2_value AS t2_value
        FROM
          (
            SELECT
              fused_172.t0_tag AS t0_tag,
              fused_172.t0_value AS t0_value,
              fused_172.t1_tag AS t1_tag,
              fused_172.t1_value AS t1_value,
              fused_172.t2_tag AS t2_tag,
              fused_172.t2_value AS t2_value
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
              ) AS fused_172
            WHERE
              fused_172.t1_tag = 'string'
              AND fused_172.t2_tag = 'identity:Organization'
              AND fused_172.t1_tag = 'string'::text
              AND fused_172.t1_value = 'workspaces'::text
          ) AS p171
        WHERE
          EXISTS (
            SELECT
              p173.t0_tag AS t0_tag,
              p173.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_37 AS d
              ) AS p173
            WHERE
              p173.t0_tag = p171.t2_tag
              AND p173.t0_value = p171.t2_value
          )
      ) AS p170
    WHERE
      p170.t1_tag = 'string'::text
      AND p170.t1_value = 'workspaces'::text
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
            SELECT
              fused_177.t0_tag AS t0_tag,
              fused_177.t0_value AS t0_value,
              fused_177.t2_tag AS t1_tag,
              fused_177.t2_value AS t1_value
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
                  pg_def_128 AS d
              ) AS fused_177
            WHERE
              fused_177.t0_tag = 'identity:User'
              AND fused_177.t2_tag = 'identity:Organization'
          ) AS p176
        WHERE
          EXISTS (
            SELECT
              p178.t0_tag AS t0_tag,
              p178.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_37 AS d
              ) AS p178
            WHERE
              p178.t0_tag = p176.t1_tag
              AND p178.t0_value = p176.t1_value
          )
      ) AS p175
    WHERE
      p175.t0_tag = 'identity:User'::text
      AND p175.t0_value = $3::uuid
  ),
  pg_def_186 AS (
    SELECT
      p187.t0_tag AS t0_tag,
      p187.t0_value AS t0_value,
      p187.t1_tag AS t1_tag,
      p187.t1_value AS t1_value
    FROM
      (
        SELECT
          p188.t0_tag AS t0_tag,
          p188.t0_value AS t0_value,
          p188.t1_tag AS t1_tag,
          p188.t1_value AS t1_value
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
          ) AS p188
        WHERE
          p188.t1_tag = 'identity:Organization'
      ) AS p187
    WHERE
      EXISTS (
        SELECT
          p189.t0_tag AS t0_tag,
          p189.t0_value AS t0_value
        FROM
          (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value
            FROM
              pg_def_37 AS d
          ) AS p189
        WHERE
          p189.t0_tag = p187.t1_tag
          AND p189.t0_value = p187.t1_value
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
                                pg_def_29 AS d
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
            fused_135.t6_tag AS t0_tag,
            fused_135.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'editor'::text COLLATE "C" AS t1_value,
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
                p137.t0_tag AS t6_tag,
                p137.t0_value AS t6_value,
                p137.t1_tag AS t7_tag,
                p137.t1_value AS t7_value
              FROM
                (
                  SELECT
                    fused_138.t0_tag AS t0_tag,
                    fused_138.t0_value AS t0_value,
                    fused_138.t1_tag AS t1_tag,
                    fused_138.t1_value AS t1_value,
                    fused_138.t2_tag AS t2_tag,
                    fused_138.t2_value AS t2_value,
                    fused_138.t3_tag AS t3_tag,
                    fused_138.t3_value AS t3_value,
                    fused_138.t4_tag AS t4_tag,
                    fused_138.t4_value AS t4_value,
                    fused_138.t2_tag AS t5_tag,
                    fused_138.t2_value AS t5_value
                  FROM
                    (
                      SELECT
                        p139.t0_tag AS t0_tag,
                        p139.t0_value AS t0_value,
                        p139.t1_tag AS t1_tag,
                        p139.t1_value AS t1_value,
                        p140.t0_tag AS t2_tag,
                        p140.t0_value AS t2_value,
                        p140.t1_tag AS t3_tag,
                        p140.t1_value AS t3_value,
                        p140.t2_tag AS t4_tag,
                        p140.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p141.t0_tag AS t0_tag,
                            p141.t0_value AS t0_value,
                            p141.t0_tag AS t1_tag,
                            p141.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_29 AS d
                            ) AS p141
                        ) AS p139
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_142 AS d
                        ) AS p140
                    ) AS fused_138
                  WHERE
                    fused_138.t3_tag = 'string'::text
                    AND fused_138.t3_value = 'shared_templates'::text
                    AND fused_138.t1_tag = fused_138.t4_tag
                    AND fused_138.t1_value = fused_138.t4_value
                ) AS p136
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_121 AS d
                ) AS p137
            ) AS fused_135
          WHERE
            fused_135.t1_tag = fused_135.t7_tag
            AND fused_135.t1_value = fused_135.t7_value
            AND fused_135.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_147.t8_tag AS t0_tag,
            fused_147.t8_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_147.t5_tag AS t2_tag,
            fused_147.t5_value AS t2_value
          FROM
            (
              SELECT
                p148.t0_tag AS t0_tag,
                p148.t0_value AS t0_value,
                p148.t1_tag AS t1_tag,
                p148.t1_value AS t1_value,
                p148.t2_tag AS t2_tag,
                p148.t2_value AS t2_value,
                p148.t3_tag AS t3_tag,
                p148.t3_value AS t3_value,
                p148.t4_tag AS t4_tag,
                p148.t4_value AS t4_value,
                p148.t5_tag AS t5_tag,
                p148.t5_value AS t5_value,
                p148.t6_tag AS t6_tag,
                p148.t6_value AS t6_value,
                p148.t7_tag AS t7_tag,
                p148.t7_value AS t7_value,
                p149.t0_tag AS t8_tag,
                p149.t0_value AS t8_value,
                p149.t1_tag AS t9_tag,
                p149.t1_value AS t9_value
              FROM
                (
                  SELECT
                    p150.t0_tag AS t0_tag,
                    p150.t0_value AS t0_value,
                    p150.t1_tag AS t1_tag,
                    p150.t1_value AS t1_value,
                    p150.t2_tag AS t2_tag,
                    p150.t2_value AS t2_value,
                    p150.t3_tag AS t3_tag,
                    p150.t3_value AS t3_value,
                    p150.t4_tag AS t4_tag,
                    p150.t4_value AS t4_value,
                    p150.t5_tag AS t5_tag,
                    p150.t5_value AS t5_value,
                    p150.t6_tag AS t6_tag,
                    p150.t6_value AS t6_value,
                    p150.t7_tag AS t7_tag,
                    p150.t7_value AS t7_value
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
                        p152.t0_tag AS t7_tag,
                        p152.t0_value AS t7_value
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
                            fused_153.t2_value AS t5_value,
                            fused_153.t3_tag AS t6_tag,
                            fused_153.t3_value AS t6_value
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
                                        pg_def_29 AS d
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
                            fused_153.t1_tag = fused_153.t4_tag
                            AND fused_153.t1_value = fused_153.t4_value
                        ) AS p151
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value
                          FROM
                            pg_def_161 AS d
                        ) AS p152
                    ) AS p150
                  WHERE
                    p150.t6_tag = p150.t7_tag
                    AND p150.t6_value = p150.t7_value
                ) AS p148
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_121 AS d
                ) AS p149
            ) AS fused_147
          WHERE
            fused_147.t1_tag = fused_147.t9_tag
            AND fused_147.t1_value = fused_147.t9_value
            AND fused_147.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_162.t6_tag AS t0_tag,
            fused_162.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_162.t5_tag AS t2_tag,
            fused_162.t5_value AS t2_value
          FROM
            (
              SELECT
                p163.t0_tag AS t0_tag,
                p163.t0_value AS t0_value,
                p163.t1_tag AS t1_tag,
                p163.t1_value AS t1_value,
                p163.t2_tag AS t2_tag,
                p163.t2_value AS t2_value,
                p163.t3_tag AS t3_tag,
                p163.t3_value AS t3_value,
                p163.t4_tag AS t4_tag,
                p163.t4_value AS t4_value,
                p163.t5_tag AS t5_tag,
                p163.t5_value AS t5_value,
                p164.t0_tag AS t6_tag,
                p164.t0_value AS t6_value,
                p164.t1_tag AS t7_tag,
                p164.t1_value AS t7_value
              FROM
                (
                  SELECT
                    fused_165.t0_tag AS t0_tag,
                    fused_165.t0_value AS t0_value,
                    fused_165.t1_tag AS t1_tag,
                    fused_165.t1_value AS t1_value,
                    fused_165.t2_tag AS t2_tag,
                    fused_165.t2_value AS t2_value,
                    fused_165.t3_tag AS t3_tag,
                    fused_165.t3_value AS t3_value,
                    fused_165.t4_tag AS t4_tag,
                    fused_165.t4_value AS t4_value,
                    fused_165.t2_tag AS t5_tag,
                    fused_165.t2_value AS t5_value
                  FROM
                    (
                      SELECT
                        p166.t0_tag AS t0_tag,
                        p166.t0_value AS t0_value,
                        p166.t1_tag AS t1_tag,
                        p166.t1_value AS t1_value,
                        p167.t0_tag AS t2_tag,
                        p167.t0_value AS t2_value,
                        p167.t1_tag AS t3_tag,
                        p167.t1_value AS t3_value,
                        p167.t2_tag AS t4_tag,
                        p167.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p168.t0_tag AS t0_tag,
                            p168.t0_value AS t0_value,
                            p168.t0_tag AS t1_tag,
                            p168.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_29 AS d
                            ) AS p168
                        ) AS p166
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_169 AS d
                        ) AS p167
                    ) AS fused_165
                  WHERE
                    fused_165.t3_tag = 'string'::text
                    AND fused_165.t3_value = 'workspaces'::text
                    AND fused_165.t1_tag = fused_165.t4_tag
                    AND fused_165.t1_value = fused_165.t4_value
                ) AS p163
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_174 AS d
                ) AS p164
            ) AS fused_162
          WHERE
            fused_162.t1_tag = fused_162.t7_tag
            AND fused_162.t1_value = fused_162.t7_value
            AND fused_162.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_179.t5_tag AS t0_tag,
            fused_179.t5_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_179.t4_tag AS t2_tag,
            fused_179.t4_value AS t2_value
          FROM
            (
              SELECT
                p180.t0_tag AS t0_tag,
                p180.t0_value AS t0_value,
                p180.t1_tag AS t1_tag,
                p180.t1_value AS t1_value,
                p180.t2_tag AS t2_tag,
                p180.t2_value AS t2_value,
                p180.t3_tag AS t3_tag,
                p180.t3_value AS t3_value,
                p180.t4_tag AS t4_tag,
                p180.t4_value AS t4_value,
                p181.t0_tag AS t5_tag,
                p181.t0_value AS t5_value,
                p181.t1_tag AS t6_tag,
                p181.t1_value AS t6_value
              FROM
                (
                  SELECT
                    fused_182.t0_tag AS t0_tag,
                    fused_182.t0_value AS t0_value,
                    fused_182.t1_tag AS t1_tag,
                    fused_182.t1_value AS t1_value,
                    fused_182.t2_tag AS t2_tag,
                    fused_182.t2_value AS t2_value,
                    fused_182.t3_tag AS t3_tag,
                    fused_182.t3_value AS t3_value,
                    fused_182.t2_tag AS t4_tag,
                    fused_182.t2_value AS t4_value
                  FROM
                    (
                      SELECT
                        p183.t0_tag AS t0_tag,
                        p183.t0_value AS t0_value,
                        p183.t1_tag AS t1_tag,
                        p183.t1_value AS t1_value,
                        p184.t0_tag AS t2_tag,
                        p184.t0_value AS t2_value,
                        p184.t1_tag AS t3_tag,
                        p184.t1_value AS t3_value
                      FROM
                        (
                          SELECT
                            p185.t0_tag AS t0_tag,
                            p185.t0_value AS t0_value,
                            p185.t0_tag AS t1_tag,
                            p185.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_29 AS d
                            ) AS p185
                        ) AS p183
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value
                          FROM
                            pg_def_186 AS d
                        ) AS p184
                    ) AS fused_182
                  WHERE
                    fused_182.t1_tag = fused_182.t3_tag
                    AND fused_182.t1_value = fused_182.t3_value
                ) AS p180
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_121 AS d
                ) AS p181
            ) AS fused_179
          WHERE
            fused_179.t1_tag = fused_179.t6_tag
            AND fused_179.t1_value = fused_179.t6_value
            AND fused_179.t1_tag = 'identity:Organization'
        )
      ) AS fused_51
    WHERE
      fused_51.t0_tag = 'identity:User'
      AND fused_51.t0_tag = 'identity:User'::text
      AND fused_51.t0_value = $3::uuid
  ),
  pg_def_190 AS (
    SELECT
      fused_191.t0_tag AS t0_tag,
      fused_191.t0_value AS t0_value,
      fused_191.t1_tag AS t1_tag,
      fused_191.t1_value AS t1_value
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
      ) AS fused_191
    WHERE
      fused_191.t1_tag = 'string'
      AND fused_191.t1_tag = 'string'::text
      AND fused_191.t1_value = $4::text
  ),
  pg_def_196 AS (
    SELECT
      p197.t0_tag AS t0_tag,
      p197.t0_value AS t0_value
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
      ) AS p197
    WHERE
      p197.t0_tag = 'identity:Item'
  ),
  pg_def_207 AS (
    SELECT
      p208.t0_tag AS t0_tag,
      p208.t0_value AS t0_value,
      p208.t1_tag AS t1_tag,
      p208.t1_value AS t1_value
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
      ) AS p208
    WHERE
      p208.t0_tag = 'identity:Item'
  ),
  pg_def_210 AS (
    SELECT
      fused_211.t0_tag AS t0_tag,
      fused_211.t0_value AS t0_value,
      fused_211.t1_tag AS t1_tag,
      fused_211.t1_value AS t1_value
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
      ) AS fused_211
    WHERE
      fused_211.t0_tag = 'identity:Item'
      AND fused_211.t1_tag = 'identity:User'
      AND fused_211.t1_tag = 'identity:User'::text
      AND fused_211.t1_value = $3::uuid
  ),
  pg_def_222 AS (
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
          AND fused_224.t2_tag = 'identity:Organization'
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
              pg_def_37 AS d
          ) AS p225
        WHERE
          p225.t0_tag = p223.t2_tag
          AND p225.t0_value = p223.t2_value
      )
  ),
  pg_def_233 AS (
    SELECT
      p234.t0_tag AS t0_tag,
      p234.t0_value AS t0_value,
      p234.t1_tag AS t1_tag,
      p234.t1_value AS t1_value,
      p234.t2_tag AS t2_tag,
      p234.t2_value AS t2_value
    FROM
      (
        SELECT
          p235.t0_tag AS t0_tag,
          p235.t0_value AS t0_value,
          p235.t1_tag AS t1_tag,
          p235.t1_value AS t1_value,
          p235.t2_tag AS t2_tag,
          p235.t2_value AS t2_value
        FROM
          (
            SELECT
              fused_236.t0_tag AS t0_tag,
              fused_236.t0_value AS t0_value,
              fused_236.t1_tag AS t1_tag,
              fused_236.t1_value AS t1_value,
              fused_236.t2_tag AS t2_tag,
              fused_236.t2_value AS t2_value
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
              ) AS fused_236
            WHERE
              fused_236.t0_tag = 'identity:Item'
              AND fused_236.t1_tag = 'string'
              AND fused_236.t2_tag = 'identity:Organization'
              AND fused_236.t1_tag = 'string'::text
              AND fused_236.t1_value = 'workspaces'::text
          ) AS p235
        WHERE
          EXISTS (
            SELECT
              p237.t0_tag AS t0_tag,
              p237.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_37 AS d
              ) AS p237
            WHERE
              p237.t0_tag = p235.t2_tag
              AND p237.t0_value = p235.t2_value
          )
      ) AS p234
    WHERE
      p234.t1_tag = 'string'::text
      AND p234.t1_value = 'workspaces'::text
  ),
  pg_def_245 AS (
    SELECT
      p246.t0_tag AS t0_tag,
      p246.t0_value AS t0_value,
      p246.t1_tag AS t1_tag,
      p246.t1_value AS t1_value
    FROM
      (
        SELECT
          fused_247.t0_tag AS t0_tag,
          fused_247.t0_value AS t0_value,
          fused_247.t1_tag AS t1_tag,
          fused_247.t1_value AS t1_value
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
          ) AS fused_247
        WHERE
          fused_247.t0_tag = 'identity:Item'
          AND fused_247.t1_tag = 'identity:Organization'
      ) AS p246
    WHERE
      EXISTS (
        SELECT
          p248.t0_tag AS t0_tag,
          p248.t0_value AS t0_value
        FROM
          (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value
            FROM
              pg_def_37 AS d
          ) AS p248
        WHERE
          p248.t0_tag = p246.t1_tag
          AND p248.t0_value = p246.t1_value
      )
  ),
  pg_def_198 AS (
    SELECT
      fused_199.t0_tag AS t0_tag,
      fused_199.t0_value AS t0_value,
      fused_199.t1_tag AS t1_tag,
      fused_199.t1_value AS t1_value,
      fused_199.t2_tag AS t2_tag,
      fused_199.t2_value AS t2_value
    FROM
      (
        (
          SELECT
            fused_200.t7_tag AS t0_tag,
            fused_200.t7_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_200.t2_tag AS t2_tag,
            fused_200.t2_value AS t2_value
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
                p201.t8_tag AS t8_tag,
                p201.t8_value AS t8_value,
                p202.t0_tag AS t9_tag,
                p202.t0_value AS t9_value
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
                    fused_203.t5_tag AS t5_tag,
                    fused_203.t5_value AS t5_value,
                    fused_203.t6_tag AS t6_tag,
                    fused_203.t6_value AS t6_value,
                    fused_203.t4_tag AS t7_tag,
                    fused_203.t4_value AS t7_value,
                    fused_203.t5_tag AS t8_tag,
                    fused_203.t5_value AS t8_value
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
                        p205.t0_tag AS t4_tag,
                        p205.t0_value AS t4_value,
                        p205.t1_tag AS t5_tag,
                        p205.t1_value AS t5_value,
                        p205.t2_tag AS t6_tag,
                        p205.t2_value AS t6_value
                      FROM
                        (
                          SELECT
                            fused_206.t0_tag AS t0_tag,
                            fused_206.t0_value AS t0_value,
                            fused_206.t1_tag AS t1_tag,
                            fused_206.t1_value AS t1_value,
                            fused_206.t0_tag AS t2_tag,
                            fused_206.t0_value AS t2_value,
                            fused_206.t1_tag AS t3_tag,
                            fused_206.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_207 AS d
                            ) AS fused_206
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
                            pg_def_70 AS d
                        ) AS p205
                    ) AS fused_203
                  WHERE
                    fused_203.t3_tag = fused_203.t6_tag
                    AND fused_203.t3_value = fused_203.t6_value
                ) AS p201
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_72 AS d
                ) AS p202
            ) AS fused_200
          WHERE
            fused_200.t8_tag = fused_200.t9_tag
            AND fused_200.t8_value = fused_200.t9_value
        )
        UNION ALL
        (
          SELECT
            fused_209.t1_tag AS t0_tag,
            fused_209.t1_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_209.t0_tag AS t2_tag,
            fused_209.t0_value AS t2_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value,
                d.t1_tag AS t1_tag,
                d.t1_value AS t1_value
              FROM
                pg_def_210 AS d
            ) AS fused_209
        )
        UNION ALL
        (
          SELECT
            fused_212.t8_tag AS t0_tag,
            fused_212.t8_value AS t0_value,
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
                p213.t6_tag AS t6_tag,
                p213.t6_value AS t6_value,
                p213.t7_tag AS t7_tag,
                p213.t7_value AS t7_value,
                p214.t0_tag AS t8_tag,
                p214.t0_value AS t8_value,
                p214.t1_tag AS t9_tag,
                p214.t1_value AS t9_value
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
                    p215.t6_tag AS t6_tag,
                    p215.t6_value AS t6_value,
                    p215.t7_tag AS t7_tag,
                    p215.t7_value AS t7_value
                  FROM
                    (
                      SELECT
                        p216.t0_tag AS t0_tag,
                        p216.t0_value AS t0_value,
                        p216.t1_tag AS t1_tag,
                        p216.t1_value AS t1_value,
                        p216.t2_tag AS t2_tag,
                        p216.t2_value AS t2_value,
                        p216.t3_tag AS t3_tag,
                        p216.t3_value AS t3_value,
                        p216.t4_tag AS t4_tag,
                        p216.t4_value AS t4_value,
                        p216.t5_tag AS t5_tag,
                        p216.t5_value AS t5_value,
                        p216.t6_tag AS t6_tag,
                        p216.t6_value AS t6_value,
                        p217.t0_tag AS t7_tag,
                        p217.t0_value AS t7_value
                      FROM
                        (
                          SELECT
                            fused_218.t0_tag AS t0_tag,
                            fused_218.t0_value AS t0_value,
                            fused_218.t1_tag AS t1_tag,
                            fused_218.t1_value AS t1_value,
                            fused_218.t2_tag AS t2_tag,
                            fused_218.t2_value AS t2_value,
                            fused_218.t3_tag AS t3_tag,
                            fused_218.t3_value AS t3_value,
                            fused_218.t4_tag AS t4_tag,
                            fused_218.t4_value AS t4_value,
                            fused_218.t2_tag AS t5_tag,
                            fused_218.t2_value AS t5_value,
                            fused_218.t3_tag AS t6_tag,
                            fused_218.t3_value AS t6_value
                          FROM
                            (
                              SELECT
                                p219.t0_tag AS t0_tag,
                                p219.t0_value AS t0_value,
                                p219.t1_tag AS t1_tag,
                                p219.t1_value AS t1_value,
                                p220.t0_tag AS t2_tag,
                                p220.t0_value AS t2_value,
                                p220.t1_tag AS t3_tag,
                                p220.t1_value AS t3_value,
                                p220.t2_tag AS t4_tag,
                                p220.t2_value AS t4_value
                              FROM
                                (
                                  SELECT
                                    p221.t0_tag AS t0_tag,
                                    p221.t0_value AS t0_value,
                                    p221.t0_tag AS t1_tag,
                                    p221.t0_value AS t1_value
                                  FROM
                                    (
                                      SELECT
                                        d.t0_tag AS t0_tag,
                                        d.t0_value AS t0_value
                                      FROM
                                        pg_def_29 AS d
                                    ) AS p221
                                ) AS p219
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value,
                                    d.t1_tag AS t1_tag,
                                    d.t1_value AS t1_value,
                                    d.t2_tag AS t2_tag,
                                    d.t2_value AS t2_value
                                  FROM
                                    pg_def_222 AS d
                                ) AS p220
                            ) AS fused_218
                          WHERE
                            fused_218.t1_tag = fused_218.t4_tag
                            AND fused_218.t1_value = fused_218.t4_value
                        ) AS p216
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value
                          FROM
                            pg_def_161 AS d
                        ) AS p217
                    ) AS p215
                  WHERE
                    p215.t6_tag = p215.t7_tag
                    AND p215.t6_value = p215.t7_value
                ) AS p213
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_121 AS d
                ) AS p214
            ) AS fused_212
          WHERE
            fused_212.t1_tag = fused_212.t9_tag
            AND fused_212.t1_value = fused_212.t9_value
            AND fused_212.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_226.t6_tag AS t0_tag,
            fused_226.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_226.t5_tag AS t2_tag,
            fused_226.t5_value AS t2_value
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
                p227.t5_tag AS t5_tag,
                p227.t5_value AS t5_value,
                p228.t0_tag AS t6_tag,
                p228.t0_value AS t6_value,
                p228.t1_tag AS t7_tag,
                p228.t1_value AS t7_value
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
                    fused_229.t4_tag AS t4_tag,
                    fused_229.t4_value AS t4_value,
                    fused_229.t2_tag AS t5_tag,
                    fused_229.t2_value AS t5_value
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
                        p231.t1_value AS t3_value,
                        p231.t2_tag AS t4_tag,
                        p231.t2_value AS t4_value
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
                                pg_def_29 AS d
                            ) AS p232
                        ) AS p230
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_233 AS d
                        ) AS p231
                    ) AS fused_229
                  WHERE
                    fused_229.t3_tag = 'string'::text
                    AND fused_229.t3_value = 'workspaces'::text
                    AND fused_229.t1_tag = fused_229.t4_tag
                    AND fused_229.t1_value = fused_229.t4_value
                ) AS p227
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_174 AS d
                ) AS p228
            ) AS fused_226
          WHERE
            fused_226.t1_tag = fused_226.t7_tag
            AND fused_226.t1_value = fused_226.t7_value
            AND fused_226.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_238.t5_tag AS t0_tag,
            fused_238.t5_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_238.t4_tag AS t2_tag,
            fused_238.t4_value AS t2_value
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
                p240.t0_tag AS t5_tag,
                p240.t0_value AS t5_value,
                p240.t1_tag AS t6_tag,
                p240.t1_value AS t6_value
              FROM
                (
                  SELECT
                    fused_241.t0_tag AS t0_tag,
                    fused_241.t0_value AS t0_value,
                    fused_241.t1_tag AS t1_tag,
                    fused_241.t1_value AS t1_value,
                    fused_241.t2_tag AS t2_tag,
                    fused_241.t2_value AS t2_value,
                    fused_241.t3_tag AS t3_tag,
                    fused_241.t3_value AS t3_value,
                    fused_241.t2_tag AS t4_tag,
                    fused_241.t2_value AS t4_value
                  FROM
                    (
                      SELECT
                        p242.t0_tag AS t0_tag,
                        p242.t0_value AS t0_value,
                        p242.t1_tag AS t1_tag,
                        p242.t1_value AS t1_value,
                        p243.t0_tag AS t2_tag,
                        p243.t0_value AS t2_value,
                        p243.t1_tag AS t3_tag,
                        p243.t1_value AS t3_value
                      FROM
                        (
                          SELECT
                            p244.t0_tag AS t0_tag,
                            p244.t0_value AS t0_value,
                            p244.t0_tag AS t1_tag,
                            p244.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_29 AS d
                            ) AS p244
                        ) AS p242
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value
                          FROM
                            pg_def_245 AS d
                        ) AS p243
                    ) AS fused_241
                  WHERE
                    fused_241.t1_tag = fused_241.t3_tag
                    AND fused_241.t1_value = fused_241.t3_value
                ) AS p239
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_121 AS d
                ) AS p240
            ) AS fused_238
          WHERE
            fused_238.t1_tag = fused_238.t6_tag
            AND fused_238.t1_value = fused_238.t6_value
            AND fused_238.t1_tag = 'identity:Organization'
        )
      ) AS fused_199
    WHERE
      fused_199.t0_tag = 'identity:User'
      AND fused_199.t1_tag = 'string'
      AND fused_199.t2_tag = 'identity:Item'
      AND fused_199.t1_tag = 'string'::text
      AND fused_199.t1_value = 'folder_viewer'::text
      AND fused_199.t0_tag = 'identity:User'::text
      AND fused_199.t0_value = $3::uuid
      AND fused_199.t1_tag = 'string'::text
      AND fused_199.t1_value = 'folder_viewer'::text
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
                    pg_def_190 AS d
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
            fused_192.t2_tag AS t0_tag,
            fused_192.t2_value AS t0_value,
            'string'::text AS t1_tag,
            'view'::text COLLATE "C" AS t1_value,
            fused_192.t1_tag AS t2_tag,
            fused_192.t1_value AS t2_value
          FROM
            (
              SELECT
                p193.t0_tag AS t0_tag,
                p193.t0_value AS t0_value,
                p193.t1_tag AS t1_tag,
                p193.t1_value AS t1_value,
                p194.t0_tag AS t2_tag,
                p194.t0_value AS t2_value,
                p194.t1_tag AS t3_tag,
                p194.t1_value AS t3_value,
                p194.t2_tag AS t4_tag,
                p194.t2_value AS t4_value
              FROM
                (
                  SELECT
                    p195.t0_tag AS t0_tag,
                    p195.t0_value AS t0_value,
                    p195.t0_tag AS t1_tag,
                    p195.t0_value AS t1_value
                  FROM
                    (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value
                      FROM
                        pg_def_196 AS d
                    ) AS p195
                ) AS p193
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value,
                    d.t2_tag AS t2_tag,
                    d.t2_value AS t2_value
                  FROM
                    pg_def_198 AS d
                ) AS p194
            ) AS fused_192
          WHERE
            fused_192.t3_tag = 'string'::text
            AND fused_192.t3_value = 'folder_viewer'::text
            AND fused_192.t1_tag = fused_192.t4_tag
            AND fused_192.t1_value = fused_192.t4_value
        )
      ) AS fused_40
    WHERE
      fused_40.t0_tag = 'identity:User'
      AND fused_40.t1_tag = 'string'
      AND fused_40.t2_tag = 'identity:Item'
      AND fused_40.t0_tag = 'identity:User'::text
      AND fused_40.t0_value = $3::uuid
      AND fused_40.t1_tag = 'string'::text
      AND fused_40.t1_value = $4::text
  ),
  pg_def_15 AS (
    SELECT
      fused_16.t5_tag AS t0_tag,
      fused_16.t5_value AS t0_value,
      fused_16.t9_tag AS t1_tag,
      fused_16.t9_value AS t1_value,
      fused_16.t3_tag AS t2_tag,
      fused_16.t3_value AS t2_value
    FROM
      (
        SELECT
          p17.t0_tag AS t0_tag,
          p17.t0_value AS t0_value,
          p17.t1_tag AS t1_tag,
          p17.t1_value AS t1_value,
          p17.t2_tag AS t2_tag,
          p17.t2_value AS t2_value,
          p17.t3_tag AS t3_tag,
          p17.t3_value AS t3_value,
          p17.t4_tag AS t4_tag,
          p17.t4_value AS t4_value,
          p17.t5_tag AS t5_tag,
          p17.t5_value AS t5_value,
          p17.t6_tag AS t6_tag,
          p17.t6_value AS t6_value,
          p17.t7_tag AS t7_tag,
          p17.t7_value AS t7_value,
          p18.t0_tag AS t8_tag,
          p18.t0_value AS t8_value,
          p18.t1_tag AS t9_tag,
          p18.t1_value AS t9_value,
          p18.t2_tag AS t10_tag,
          p18.t2_value AS t10_value
        FROM
          (
            SELECT
              fused_19.t0_tag AS t0_tag,
              fused_19.t0_value AS t0_value,
              fused_19.t1_tag AS t1_tag,
              fused_19.t1_value AS t1_value,
              fused_19.t2_tag AS t2_tag,
              fused_19.t2_value AS t2_value,
              fused_19.t3_tag AS t3_tag,
              fused_19.t3_value AS t3_value,
              fused_19.t4_tag AS t4_tag,
              fused_19.t4_value AS t4_value,
              fused_19.t5_tag AS t5_tag,
              fused_19.t5_value AS t5_value,
              fused_19.t6_tag AS t6_tag,
              fused_19.t6_value AS t6_value,
              fused_19.t7_tag AS t7_tag,
              fused_19.t7_value AS t7_value
            FROM
              (
                SELECT
                  p20.t0_tag AS t0_tag,
                  p20.t0_value AS t0_value,
                  p20.t1_tag AS t1_tag,
                  p20.t1_value AS t1_value,
                  p20.t2_tag AS t2_tag,
                  p20.t2_value AS t2_value,
                  p20.t3_tag AS t3_tag,
                  p20.t3_value AS t3_value,
                  p20.t4_tag AS t4_tag,
                  p20.t4_value AS t4_value,
                  p20.t5_tag AS t5_tag,
                  p20.t5_value AS t5_value,
                  p21.t0_tag AS t6_tag,
                  p21.t0_value AS t6_value,
                  p21.t1_tag AS t7_tag,
                  p21.t1_value AS t7_value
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
                      p22.t4_tag AS t4_tag,
                      p22.t4_value AS t4_value,
                      p22.t4_tag AS t5_tag,
                      p22.t4_value AS t5_value
                    FROM
                      (
                        SELECT
                          p23.t0_tag AS t0_tag,
                          p23.t0_value AS t0_value,
                          p23.t1_tag AS t1_tag,
                          p23.t1_value AS t1_value,
                          p23.t2_tag AS t2_tag,
                          p23.t2_value AS t2_value,
                          p23.t3_tag AS t3_tag,
                          p23.t3_value AS t3_value,
                          p24.t0_tag AS t4_tag,
                          p24.t0_value AS t4_value
                        FROM
                          (
                            SELECT
                              p25.t0_tag AS t0_tag,
                              p25.t0_value AS t0_value,
                              p25.t1_tag AS t1_tag,
                              p25.t1_value AS t1_value,
                              p25.t2_tag AS t2_tag,
                              p25.t2_value AS t2_value,
                              p25.t2_tag AS t3_tag,
                              p25.t2_value AS t3_value
                            FROM
                              (
                                SELECT
                                  p26.t0_tag AS t0_tag,
                                  p26.t0_value AS t0_value,
                                  p26.t1_tag AS t1_tag,
                                  p26.t1_value AS t1_value,
                                  p27.t0_tag AS t2_tag,
                                  p27.t0_value AS t2_value
                                FROM
                                  (
                                    SELECT
                                      p28.t0_tag AS t0_tag,
                                      p28.t0_value AS t0_value,
                                      p28.t0_tag AS t1_tag,
                                      p28.t0_value AS t1_value
                                    FROM
                                      (
                                        SELECT
                                          d.t0_tag AS t0_tag,
                                          d.t0_value AS t0_value
                                        FROM
                                          pg_def_29 AS d
                                      ) AS p28
                                  ) AS p26
                                  CROSS JOIN LATERAL (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value
                                    FROM
                                      pg_def_6 AS d
                                  ) AS p27
                              ) AS p25
                          ) AS p23
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value
                            FROM
                              pg_def_31 AS d
                          ) AS p24
                      ) AS p22
                  ) AS p20
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_33 AS d
                  ) AS p21
              ) AS fused_19
            WHERE
              fused_19.t3_tag = fused_19.t6_tag
              AND fused_19.t3_value = fused_19.t6_value
              AND fused_19.t1_tag = fused_19.t7_tag
              AND fused_19.t1_value = fused_19.t7_value
          ) AS p17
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
          ) AS p18
      ) AS fused_16
    WHERE
      fused_16.t5_tag = fused_16.t8_tag
      AND fused_16.t5_value = fused_16.t8_value
      AND fused_16.t3_tag = fused_16.t10_tag
      AND fused_16.t3_value = fused_16.t10_value
      AND fused_16.t1_tag = 'identity:Organization'
      AND fused_16.t5_tag = 'identity:User'
      AND fused_16.t9_tag = 'string'
      AND fused_16.t3_tag = 'identity:Item'
      AND fused_16.t5_tag = 'identity:User'::text
      AND fused_16.t5_value = $3::uuid
      AND fused_16.t9_tag = 'string'::text
      AND fused_16.t9_value = $4::text
  ),
  pg_def_260 AS (
    SELECT
      p261.t0_tag AS t0_tag,
      p261.t0_value AS t0_value
    FROM
      (
        SELECT
          'identity:Item'::text AS t0_tag,
          incoming.v0 AS t0_value
        FROM
          unnest($1::uuid[]) AS incoming (v0)
      ) AS p261
    WHERE
      p261.t0_tag = 'identity:Item'
  ),
  pg_def_262 AS (
    SELECT
      fused_263.t0_tag AS t0_tag,
      fused_263.t0_value AS t0_value
    FROM
      (
        SELECT
          'identity:User'::text AS t0_tag,
          s."user_id" AS t0_value
        FROM
          "public"."suspended_users" AS s
        WHERE
          s."user_id" IS NOT NULL
      ) AS fused_263
    WHERE
      fused_263.t0_tag = 'identity:User'
      AND fused_263.t0_tag = 'identity:User'::text
      AND fused_263.t0_value = $3::uuid
  ),
  pg_def_255 AS (
    SELECT
      fused_256.t2_tag AS t0_tag,
      fused_256.t2_value AS t0_value,
      'string'::text AS t1_tag,
      $4::text COLLATE "C" AS t1_value,
      fused_256.t1_tag AS t2_tag,
      fused_256.t1_value AS t2_value
    FROM
      (
        SELECT
          p257.t0_tag AS t0_tag,
          p257.t0_value AS t0_value,
          p257.t1_tag AS t1_tag,
          p257.t1_value AS t1_value,
          p258.t0_tag AS t2_tag,
          p258.t0_value AS t2_value
        FROM
          (
            SELECT
              p259.t0_tag AS t0_tag,
              p259.t0_value AS t0_value,
              p259.t0_tag AS t1_tag,
              p259.t0_value AS t1_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_260 AS d
              ) AS p259
          ) AS p257
          CROSS JOIN LATERAL (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value
            FROM
              pg_def_262 AS d
          ) AS p258
      ) AS fused_256
    WHERE
      fused_256.t2_tag = 'identity:User'
      AND fused_256.t2_tag = 'identity:User'
      AND 'string'::text = 'string'
      AND fused_256.t1_tag = 'identity:Item'
      AND fused_256.t2_tag = 'identity:User'::text
      AND fused_256.t2_value = $3::uuid
      AND 'string'::text = 'string'::text
      AND $4::text = $4::text
  ),
  pg_def_8 AS (
    SELECT
      fused_9.t5_tag AS t0_tag,
      fused_9.t5_value AS t0_value,
      fused_9.t6_tag AS t1_tag,
      fused_9.t6_value AS t1_value,
      fused_9.t1_tag AS t2_tag,
      fused_9.t1_value AS t2_value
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
          p10.t5_value AS t5_value,
          p10.t6_tag AS t6_tag,
          p10.t6_value AS t6_value
        FROM
          (
            SELECT
              fused_11.t0_tag AS t0_tag,
              fused_11.t0_value AS t0_value,
              fused_11.t1_tag AS t1_tag,
              fused_11.t1_value AS t1_value,
              fused_11.t2_tag AS t2_tag,
              fused_11.t2_value AS t2_value,
              fused_11.t3_tag AS t3_tag,
              fused_11.t3_value AS t3_value,
              fused_11.t4_tag AS t4_tag,
              fused_11.t4_value AS t4_value,
              fused_11.t2_tag AS t5_tag,
              fused_11.t2_value AS t5_value,
              fused_11.t3_tag AS t6_tag,
              fused_11.t3_value AS t6_value
            FROM
              (
                SELECT
                  p12.t0_tag AS t0_tag,
                  p12.t0_value AS t0_value,
                  p12.t1_tag AS t1_tag,
                  p12.t1_value AS t1_value,
                  p13.t0_tag AS t2_tag,
                  p13.t0_value AS t2_value,
                  p13.t1_tag AS t3_tag,
                  p13.t1_value AS t3_value,
                  p13.t2_tag AS t4_tag,
                  p13.t2_value AS t4_value
                FROM
                  (
                    SELECT
                      p14.t0_tag AS t0_tag,
                      p14.t0_value AS t0_value,
                      p14.t0_tag AS t1_tag,
                      p14.t0_value AS t1_value
                    FROM
                      (
                        SELECT
                          d.t0_tag AS t0_tag,
                          d.t0_value AS t0_value
                        FROM
                          pg_def_6 AS d
                      ) AS p14
                  ) AS p12
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value,
                      d.t2_tag AS t2_tag,
                      d.t2_value AS t2_value
                    FROM
                      pg_def_15 AS d
                  ) AS p13
              ) AS fused_11
            WHERE
              fused_11.t1_tag = fused_11.t4_tag
              AND fused_11.t1_value = fused_11.t4_value
          ) AS p10
        WHERE
          NOT EXISTS (
            SELECT
              p249.t0_tag AS t0_tag,
              p249.t0_value AS t0_value,
              p249.t1_tag AS t1_tag,
              p249.t1_value AS t1_value,
              p249.t2_tag AS t2_tag,
              p249.t2_value AS t2_value,
              p249.t3_tag AS t3_tag,
              p249.t3_value AS t3_value,
              p249.t4_tag AS t4_tag,
              p249.t4_value AS t4_value,
              p249.t5_tag AS t5_tag,
              p249.t5_value AS t5_value
            FROM
              (
                SELECT
                  p250.t0_tag AS t0_tag,
                  p250.t0_value AS t0_value,
                  p250.t1_tag AS t1_tag,
                  p250.t1_value AS t1_value,
                  p250.t2_tag AS t2_tag,
                  p250.t2_value AS t2_value,
                  p250.t3_tag AS t3_tag,
                  p250.t3_value AS t3_value,
                  p250.t4_tag AS t4_tag,
                  p250.t4_value AS t4_value,
                  p250.t5_tag AS t5_tag,
                  p250.t5_value AS t5_value
                FROM
                  (
                    SELECT
                      p251.t0_tag AS t0_tag,
                      p251.t0_value AS t0_value,
                      p251.t1_tag AS t1_tag,
                      p251.t1_value AS t1_value,
                      p251.t2_tag AS t2_tag,
                      p251.t2_value AS t2_value,
                      p251.t3_tag AS t3_tag,
                      p251.t3_value AS t3_value,
                      p251.t4_tag AS t4_tag,
                      p251.t4_value AS t4_value,
                      p251.t5_tag AS t5_tag,
                      p251.t5_value AS t5_value
                    FROM
                      (
                        SELECT
                          p252.t0_tag AS t0_tag,
                          p252.t0_value AS t0_value,
                          p252.t1_tag AS t1_tag,
                          p252.t1_value AS t1_value,
                          p252.t2_tag AS t2_tag,
                          p252.t2_value AS t2_value,
                          p253.t0_tag AS t3_tag,
                          p253.t0_value AS t3_value,
                          p253.t1_tag AS t4_tag,
                          p253.t1_value AS t4_value,
                          p253.t2_tag AS t5_tag,
                          p253.t2_value AS t5_value
                        FROM
                          (
                            SELECT
                              p10.t5_tag AS t0_tag,
                              p10.t5_value AS t0_value,
                              p10.t6_tag AS t1_tag,
                              p10.t6_value AS t1_value,
                              p10.t1_tag AS t2_tag,
                              p10.t1_value AS t2_value
                            FROM
                              (
                                SELECT
                                  1 AS unit
                              ) AS p254
                          ) AS p252
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value,
                              d.t2_tag AS t2_tag,
                              d.t2_value AS t2_value
                            FROM
                              pg_def_255 AS d
                          ) AS p253
                      ) AS p251
                    WHERE
                      p251.t0_tag = p251.t3_tag
                      AND p251.t0_value = p251.t3_value
                  ) AS p250
                WHERE
                  p250.t1_tag = p250.t4_tag
                  AND p250.t1_value = p250.t4_value
              ) AS p249
            WHERE
              p249.t2_tag = p249.t5_tag
              AND p249.t2_value = p249.t5_value
          )
      ) AS fused_9
    WHERE
      fused_9.t5_tag = 'identity:User'
      AND fused_9.t6_tag = 'string'
      AND fused_9.t1_tag = 'identity:Item'
      AND fused_9.t5_tag = 'identity:User'::text
      AND fused_9.t5_value = $3::uuid
      AND fused_9.t6_tag = 'string'::text
      AND fused_9.t6_value = $4::text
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
              pg_def_8 AS d
          ) AS p4
      ) AS fused_2
    WHERE
      fused_2.t1_tag = fused_2.t4_tag
      AND fused_2.t1_value = fused_2.t4_value
      AND fused_2.t2_tag = 'identity:User'
      AND fused_2.t3_tag = 'string'
      AND fused_2.t1_tag = 'identity:Item'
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
-- Parameters: ["{\"00000000-0000-0000-0000-000000000001\",\"00000000-0000-0000-0000-000000000002\",\"00000000-0000-0000-0000-000000000003\",\"00000000-0000-0000-0000-000000000004\",\"00000000-0000-0000-0000-000000000005\",\"00000000-0000-0000-0000-000000000006\",\"00000000-0000-0000-0000-000000000007\"}","{\"00000000-0000-0000-0000-000000000098\"}","00000000-0000-0000-0000-000000000091","view"]

RELEASE SAVEPOINT verdict_filter_chunk
-- Parameters: []
