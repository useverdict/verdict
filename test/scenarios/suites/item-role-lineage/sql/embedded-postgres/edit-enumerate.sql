SELECT DISTINCT
  *
FROM
  (
    WITH RECURSIVE
      pg_def_17 AS (
        SELECT DISTINCT
          'identity:Organization'::text AS t0_tag,
          incoming.v0 AS t0_value
        FROM
          unnest($3::uuid[]) AS incoming (v0)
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
          p19.t0_tag = 'identity:User'::text
          AND p19.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_23 AS (
        SELECT
          'identity:Organization'::text AS t0_tag,
          incoming.v0 AS t0_value
        FROM
          unnest($3::uuid[]) AS incoming (v0)
      ),
      pg_def_20 AS (
        SELECT
          p21.t0_tag AS t0_tag,
          p21.t0_value AS t0_value,
          p21.t1_tag AS t1_tag,
          p21.t1_value AS t1_value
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
          ) AS p21
        WHERE
          EXISTS (
            SELECT
              p22.t0_tag AS t0_tag,
              p22.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_23 AS d
              ) AS p22
            WHERE
              p22.t0_tag = p21.t1_tag
              AND p22.t0_value = p21.t1_value
          )
      ),
      pg_def_32 AS (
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
      pg_def_39 AS (
        SELECT
          p40.t0_tag AS t0_tag,
          p40.t0_value AS t0_value,
          p40.t1_tag AS t1_tag,
          p40.t1_value AS t1_value,
          p40.t2_tag AS t2_tag,
          p40.t2_value AS t2_value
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
          ) AS p40
        WHERE
          p40.t0_tag = 'identity:User'::text
          AND p40.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_41 AS (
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
      pg_def_52 AS (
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
      pg_def_53 AS (
        SELECT
          p54.t0_tag AS t0_tag,
          p54.t0_value AS t0_value,
          p54.t1_tag AS t1_tag,
          p54.t1_value AS t1_value,
          p54.t2_tag AS t2_tag,
          p54.t2_value AS t2_value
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
          ) AS p54
        WHERE
          p54.t0_tag = 'identity:User'::text
          AND p54.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_55 AS (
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
      pg_def_66 AS (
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
      pg_def_67 AS (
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
      pg_def_68 AS (
        SELECT
          p69.t0_tag AS t0_tag,
          p69.t0_value AS t0_value,
          p69.t1_tag AS t1_tag,
          p69.t1_value AS t1_value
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
          ) AS p69
        WHERE
          p69.t0_tag = 'identity:User'::text
          AND p69.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_77 AS (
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
      pg_def_78 AS (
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
      pg_def_87 AS (
        SELECT
          p88.t0_tag AS t0_tag,
          p88.t0_value AS t0_value,
          p88.t1_tag AS t1_tag,
          p88.t1_value AS t1_value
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
          ) AS p88
        WHERE
          p88.t1_tag = 'identity:User'::text
          AND p88.t1_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_90 AS (
        SELECT
          p91.t0_tag AS t0_tag,
          p91.t0_value AS t0_value,
          p91.t1_tag AS t1_tag,
          p91.t1_value AS t1_value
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
          ) AS p91
        WHERE
          p91.t1_tag = 'identity:User'::text
          AND p91.t1_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_99 AS (
        SELECT
          p100.t0_tag AS t0_tag,
          p100.t0_value AS t0_value,
          p100.t1_tag AS t1_tag,
          p100.t1_value AS t1_value,
          p100.t2_tag AS t2_tag,
          p100.t2_value AS t2_value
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
          ) AS p100
        WHERE
          EXISTS (
            SELECT
              p101.t0_tag AS t0_tag,
              p101.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_23 AS d
              ) AS p101
            WHERE
              p101.t0_tag = p100.t2_tag
              AND p101.t0_value = p100.t2_value
          )
      ),
      pg_def_109 AS (
        SELECT
          p110.t0_tag AS t0_tag,
          p110.t0_value AS t0_value,
          p110.t1_tag AS t1_tag,
          p110.t1_value AS t1_value,
          p110.t2_tag AS t2_tag,
          p110.t2_value AS t2_value
        FROM
          (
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
                      pg_def_23 AS d
                  ) AS p112
                WHERE
                  p112.t0_tag = p111.t2_tag
                  AND p112.t0_value = p111.t2_value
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
      pg_def_113 AS (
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
      pg_def_102 AS (
        SELECT
          p103.t0_tag AS t0_tag,
          p103.t0_value AS t0_value,
          p103.t1_tag AS t1_tag,
          p103.t1_value AS t1_value
        FROM
          (
            SELECT
              p104.t0_tag AS t0_tag,
              p104.t0_value AS t0_value,
              p104.t1_tag AS t1_tag,
              p104.t1_value AS t1_value
            FROM
              (
                SELECT
                  fused_105.t3_tag AS t0_tag,
                  fused_105.t3_value AS t0_value,
                  fused_105.t5_tag AS t1_tag,
                  fused_105.t5_value AS t1_value
                FROM
                  (
                    SELECT
                      p106.t0_tag AS t0_tag,
                      p106.t0_value AS t0_value,
                      p106.t1_tag AS t1_tag,
                      p106.t1_value AS t1_value,
                      p106.t2_tag AS t2_tag,
                      p106.t2_value AS t2_value,
                      p106.t3_tag AS t3_tag,
                      p106.t3_value AS t3_value,
                      p106.t4_tag AS t4_tag,
                      p106.t4_value AS t4_value,
                      p106.t5_tag AS t5_tag,
                      p106.t5_value AS t5_value,
                      p107.t0_tag AS t6_tag,
                      p107.t0_value AS t6_value
                    FROM
                      (
                        SELECT
                          fused_108.t0_tag AS t0_tag,
                          fused_108.t0_value AS t0_value,
                          fused_108.t1_tag AS t1_tag,
                          fused_108.t1_value AS t1_value,
                          fused_108.t2_tag AS t2_tag,
                          fused_108.t2_value AS t2_value,
                          fused_108.t0_tag AS t3_tag,
                          fused_108.t0_value AS t3_value,
                          fused_108.t1_tag AS t4_tag,
                          fused_108.t1_value AS t4_value,
                          fused_108.t2_tag AS t5_tag,
                          fused_108.t2_value AS t5_value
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
                              pg_def_109 AS d
                          ) AS fused_108
                      ) AS p106
                      CROSS JOIN LATERAL (
                        SELECT
                          d.t0_tag AS t0_tag,
                          d.t0_value AS t0_value
                        FROM
                          pg_def_113 AS d
                      ) AS p107
                  ) AS fused_105
                WHERE
                  fused_105.t4_tag = fused_105.t6_tag
                  AND fused_105.t4_value = fused_105.t6_value
              ) AS p104
            WHERE
              EXISTS (
                SELECT
                  p114.t0_tag AS t0_tag,
                  p114.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_23 AS d
                  ) AS p114
                WHERE
                  p114.t0_tag = p104.t1_tag
                  AND p114.t0_value = p104.t1_value
              )
          ) AS p103
        WHERE
          p103.t0_tag = 'identity:User'::text
          AND p103.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_132 AS (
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
      pg_def_140 AS (
        SELECT
          p141.t0_tag AS t0_tag,
          p141.t0_value AS t0_value,
          p141.t1_tag AS t1_tag,
          p141.t1_value AS t1_value
        FROM
          (
            SELECT
              p142.t0_tag AS t0_tag,
              p142.t0_value AS t0_value,
              p142.t1_tag AS t1_tag,
              p142.t1_value AS t1_value
            FROM
              (
                SELECT
                  fused_143.t0_tag AS t0_tag,
                  fused_143.t0_value AS t0_value,
                  fused_143.t2_tag AS t1_tag,
                  fused_143.t2_value AS t1_value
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
                      pg_def_109 AS d
                  ) AS fused_143
              ) AS p142
            WHERE
              EXISTS (
                SELECT
                  p144.t0_tag AS t0_tag,
                  p144.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_23 AS d
                  ) AS p144
                WHERE
                  p144.t0_tag = p142.t1_tag
                  AND p144.t0_value = p142.t1_value
              )
          ) AS p141
        WHERE
          p141.t0_tag = 'identity:User'::text
          AND p141.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_152 AS (
        SELECT
          p153.t0_tag AS t0_tag,
          p153.t0_value AS t0_value,
          p153.t1_tag AS t1_tag,
          p153.t1_value AS t1_value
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
          ) AS p153
        WHERE
          EXISTS (
            SELECT
              p154.t0_tag AS t0_tag,
              p154.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_23 AS d
              ) AS p154
            WHERE
              p154.t0_tag = p153.t1_tag
              AND p154.t0_value = p153.t1_value
          )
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
            (
              SELECT
                fused_35.t3_tag AS t0_tag,
                fused_35.t3_value AS t0_value,
                fused_35.t4_tag AS t1_tag,
                fused_35.t4_value AS t1_value,
                fused_35.t5_tag AS t2_tag,
                fused_35.t5_value AS t2_value
              FROM
                (
                  SELECT
                    p36.t0_tag AS t0_tag,
                    p36.t0_value AS t0_value,
                    p36.t1_tag AS t1_tag,
                    p36.t1_value AS t1_value,
                    p36.t2_tag AS t2_tag,
                    p36.t2_value AS t2_value,
                    p36.t3_tag AS t3_tag,
                    p36.t3_value AS t3_value,
                    p36.t4_tag AS t4_tag,
                    p36.t4_value AS t4_value,
                    p36.t5_tag AS t5_tag,
                    p36.t5_value AS t5_value,
                    p37.t0_tag AS t6_tag,
                    p37.t0_value AS t6_value
                  FROM
                    (
                      SELECT
                        fused_38.t0_tag AS t0_tag,
                        fused_38.t0_value AS t0_value,
                        fused_38.t1_tag AS t1_tag,
                        fused_38.t1_value AS t1_value,
                        fused_38.t2_tag AS t2_tag,
                        fused_38.t2_value AS t2_value,
                        fused_38.t0_tag AS t3_tag,
                        fused_38.t0_value AS t3_value,
                        fused_38.t1_tag AS t4_tag,
                        fused_38.t1_value AS t4_value,
                        fused_38.t2_tag AS t5_tag,
                        fused_38.t2_value AS t5_value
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
                            pg_def_39 AS d
                        ) AS fused_38
                    ) AS p36
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value
                      FROM
                        pg_def_41 AS d
                    ) AS p37
                ) AS fused_35
              WHERE
                fused_35.t4_tag = fused_35.t6_tag
                AND fused_35.t4_value = fused_35.t6_value
            )
            UNION ALL
            (
              SELECT
                fused_42.t10_tag AS t0_tag,
                fused_42.t10_value AS t0_value,
                fused_42.t4_tag AS t1_tag,
                fused_42.t4_value AS t1_value,
                fused_42.t3_tag AS t2_tag,
                fused_42.t3_value AS t2_value
              FROM
                (
                  SELECT
                    p43.t0_tag AS t0_tag,
                    p43.t0_value AS t0_value,
                    p43.t1_tag AS t1_tag,
                    p43.t1_value AS t1_value,
                    p43.t2_tag AS t2_tag,
                    p43.t2_value AS t2_value,
                    p43.t3_tag AS t3_tag,
                    p43.t3_value AS t3_value,
                    p43.t4_tag AS t4_tag,
                    p43.t4_value AS t4_value,
                    p43.t5_tag AS t5_tag,
                    p43.t5_value AS t5_value,
                    p43.t6_tag AS t6_tag,
                    p43.t6_value AS t6_value,
                    p43.t7_tag AS t7_tag,
                    p43.t7_value AS t7_value,
                    p43.t8_tag AS t8_tag,
                    p43.t8_value AS t8_value,
                    p43.t9_tag AS t9_tag,
                    p43.t9_value AS t9_value,
                    p43.t10_tag AS t10_tag,
                    p43.t10_value AS t10_value,
                    p43.t11_tag AS t11_tag,
                    p43.t11_value AS t11_value,
                    p44.t0_tag AS t12_tag,
                    p44.t0_value AS t12_value
                  FROM
                    (
                      SELECT
                        fused_45.t0_tag AS t0_tag,
                        fused_45.t0_value AS t0_value,
                        fused_45.t1_tag AS t1_tag,
                        fused_45.t1_value AS t1_value,
                        fused_45.t2_tag AS t2_tag,
                        fused_45.t2_value AS t2_value,
                        fused_45.t3_tag AS t3_tag,
                        fused_45.t3_value AS t3_value,
                        fused_45.t4_tag AS t4_tag,
                        fused_45.t4_value AS t4_value,
                        fused_45.t5_tag AS t5_tag,
                        fused_45.t5_value AS t5_value,
                        fused_45.t6_tag AS t6_tag,
                        fused_45.t6_value AS t6_value,
                        fused_45.t7_tag AS t7_tag,
                        fused_45.t7_value AS t7_value,
                        fused_45.t8_tag AS t8_tag,
                        fused_45.t8_value AS t8_value,
                        fused_45.t9_tag AS t9_tag,
                        fused_45.t9_value AS t9_value,
                        fused_45.t7_tag AS t10_tag,
                        fused_45.t7_value AS t10_value,
                        fused_45.t8_tag AS t11_tag,
                        fused_45.t8_value AS t11_value
                      FROM
                        (
                          SELECT
                            p46.t0_tag AS t0_tag,
                            p46.t0_value AS t0_value,
                            p46.t1_tag AS t1_tag,
                            p46.t1_value AS t1_value,
                            p46.t2_tag AS t2_tag,
                            p46.t2_value AS t2_value,
                            p46.t3_tag AS t3_tag,
                            p46.t3_value AS t3_value,
                            p46.t4_tag AS t4_tag,
                            p46.t4_value AS t4_value,
                            p46.t5_tag AS t5_tag,
                            p46.t5_value AS t5_value,
                            p46.t6_tag AS t6_tag,
                            p46.t6_value AS t6_value,
                            p47.t0_tag AS t7_tag,
                            p47.t0_value AS t7_value,
                            p47.t1_tag AS t8_tag,
                            p47.t1_value AS t8_value,
                            p47.t2_tag AS t9_tag,
                            p47.t2_value AS t9_value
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
                                p48.t6_value AS t6_value
                              FROM
                                (
                                  SELECT
                                    p49.t0_tag AS t0_tag,
                                    p49.t0_value AS t0_value,
                                    p49.t1_tag AS t1_tag,
                                    p49.t1_value AS t1_value,
                                    p49.t2_tag AS t2_tag,
                                    p49.t2_value AS t2_value,
                                    p49.t3_tag AS t3_tag,
                                    p49.t3_value AS t3_value,
                                    p49.t4_tag AS t4_tag,
                                    p49.t4_value AS t4_value,
                                    p49.t5_tag AS t5_tag,
                                    p49.t5_value AS t5_value,
                                    p50.t0_tag AS t6_tag,
                                    p50.t0_value AS t6_value
                                  FROM
                                    (
                                      SELECT
                                        fused_51.t0_tag AS t0_tag,
                                        fused_51.t0_value AS t0_value,
                                        fused_51.t1_tag AS t1_tag,
                                        fused_51.t1_value AS t1_value,
                                        fused_51.t2_tag AS t2_tag,
                                        fused_51.t2_value AS t2_value,
                                        fused_51.t0_tag AS t3_tag,
                                        fused_51.t0_value AS t3_value,
                                        fused_51.t1_tag AS t4_tag,
                                        fused_51.t1_value AS t4_value,
                                        fused_51.t2_tag AS t5_tag,
                                        fused_51.t2_value AS t5_value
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
                                            pg_def_52 AS d
                                        ) AS fused_51
                                    ) AS p49
                                    CROSS JOIN LATERAL (
                                      SELECT
                                        d.t0_tag AS t0_tag,
                                        d.t0_value AS t0_value
                                      FROM
                                        pg_def_41 AS d
                                    ) AS p50
                                ) AS p48
                              WHERE
                                p48.t4_tag = p48.t6_tag
                                AND p48.t4_value = p48.t6_value
                            ) AS p46
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_53 AS d
                            ) AS p47
                        ) AS fused_45
                      WHERE
                        fused_45.t5_tag = fused_45.t9_tag
                        AND fused_45.t5_value = fused_45.t9_value
                    ) AS p43
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value
                      FROM
                        pg_def_55 AS d
                    ) AS p44
                ) AS fused_42
              WHERE
                fused_42.t11_tag = fused_42.t12_tag
                AND fused_42.t11_value = fused_42.t12_value
            )
            UNION ALL
            (
              SELECT
                fused_56.t10_tag AS t0_tag,
                fused_56.t10_value AS t0_value,
                fused_56.t4_tag AS t1_tag,
                fused_56.t4_value AS t1_value,
                fused_56.t3_tag AS t2_tag,
                fused_56.t3_value AS t2_value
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
                    p57.t7_tag AS t7_tag,
                    p57.t7_value AS t7_value,
                    p57.t8_tag AS t8_tag,
                    p57.t8_value AS t8_value,
                    p57.t9_tag AS t9_tag,
                    p57.t9_value AS t9_value,
                    p58.t0_tag AS t10_tag,
                    p58.t0_value AS t10_value,
                    p58.t1_tag AS t11_tag,
                    p58.t1_value AS t11_value
                  FROM
                    (
                      SELECT
                        fused_59.t0_tag AS t0_tag,
                        fused_59.t0_value AS t0_value,
                        fused_59.t1_tag AS t1_tag,
                        fused_59.t1_value AS t1_value,
                        fused_59.t2_tag AS t2_tag,
                        fused_59.t2_value AS t2_value,
                        fused_59.t3_tag AS t3_tag,
                        fused_59.t3_value AS t3_value,
                        fused_59.t4_tag AS t4_tag,
                        fused_59.t4_value AS t4_value,
                        fused_59.t5_tag AS t5_tag,
                        fused_59.t5_value AS t5_value,
                        fused_59.t6_tag AS t6_tag,
                        fused_59.t6_value AS t6_value,
                        fused_59.t7_tag AS t7_tag,
                        fused_59.t7_value AS t7_value,
                        fused_59.t8_tag AS t8_tag,
                        fused_59.t8_value AS t8_value,
                        fused_59.t7_tag AS t9_tag,
                        fused_59.t7_value AS t9_value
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
                            p61.t0_tag AS t7_tag,
                            p61.t0_value AS t7_value,
                            p61.t1_tag AS t8_tag,
                            p61.t1_value AS t8_value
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
                                p62.t6_value AS t6_value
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
                                    p64.t0_tag AS t6_tag,
                                    p64.t0_value AS t6_value
                                  FROM
                                    (
                                      SELECT
                                        fused_65.t0_tag AS t0_tag,
                                        fused_65.t0_value AS t0_value,
                                        fused_65.t1_tag AS t1_tag,
                                        fused_65.t1_value AS t1_value,
                                        fused_65.t2_tag AS t2_tag,
                                        fused_65.t2_value AS t2_value,
                                        fused_65.t0_tag AS t3_tag,
                                        fused_65.t0_value AS t3_value,
                                        fused_65.t1_tag AS t4_tag,
                                        fused_65.t1_value AS t4_value,
                                        fused_65.t2_tag AS t5_tag,
                                        fused_65.t2_value AS t5_value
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
                                            pg_def_66 AS d
                                        ) AS fused_65
                                    ) AS p63
                                    CROSS JOIN LATERAL (
                                      SELECT
                                        d.t0_tag AS t0_tag,
                                        d.t0_value AS t0_value
                                      FROM
                                        pg_def_41 AS d
                                    ) AS p64
                                ) AS p62
                              WHERE
                                p62.t4_tag = p62.t6_tag
                                AND p62.t4_value = p62.t6_value
                            ) AS p60
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_67 AS d
                            ) AS p61
                        ) AS fused_59
                      WHERE
                        fused_59.t5_tag = fused_59.t8_tag
                        AND fused_59.t5_value = fused_59.t8_value
                    ) AS p57
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_68 AS d
                    ) AS p58
                ) AS fused_56
              WHERE
                fused_56.t9_tag = fused_56.t11_tag
                AND fused_56.t9_value = fused_56.t11_value
            )
            UNION ALL
            (
              SELECT
                fused_70.t7_tag AS t0_tag,
                fused_70.t7_value AS t0_value,
                'string'::text AS t1_tag,
                'editor'::text COLLATE "C" AS t1_value,
                fused_70.t2_tag AS t2_tag,
                fused_70.t2_value AS t2_value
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
                    p71.t7_tag AS t7_tag,
                    p71.t7_value AS t7_value,
                    p71.t8_tag AS t8_tag,
                    p71.t8_value AS t8_value,
                    p72.t0_tag AS t9_tag,
                    p72.t0_value AS t9_value
                  FROM
                    (
                      SELECT
                        fused_73.t0_tag AS t0_tag,
                        fused_73.t0_value AS t0_value,
                        fused_73.t1_tag AS t1_tag,
                        fused_73.t1_value AS t1_value,
                        fused_73.t2_tag AS t2_tag,
                        fused_73.t2_value AS t2_value,
                        fused_73.t3_tag AS t3_tag,
                        fused_73.t3_value AS t3_value,
                        fused_73.t4_tag AS t4_tag,
                        fused_73.t4_value AS t4_value,
                        fused_73.t5_tag AS t5_tag,
                        fused_73.t5_value AS t5_value,
                        fused_73.t6_tag AS t6_tag,
                        fused_73.t6_value AS t6_value,
                        fused_73.t4_tag AS t7_tag,
                        fused_73.t4_value AS t7_value,
                        fused_73.t5_tag AS t8_tag,
                        fused_73.t5_value AS t8_value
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
                            p75.t0_tag AS t4_tag,
                            p75.t0_value AS t4_value,
                            p75.t1_tag AS t5_tag,
                            p75.t1_value AS t5_value,
                            p75.t2_tag AS t6_tag,
                            p75.t2_value AS t6_value
                          FROM
                            (
                              SELECT
                                fused_76.t0_tag AS t0_tag,
                                fused_76.t0_value AS t0_value,
                                fused_76.t1_tag AS t1_tag,
                                fused_76.t1_value AS t1_value,
                                fused_76.t0_tag AS t2_tag,
                                fused_76.t0_value AS t2_value,
                                fused_76.t1_tag AS t3_tag,
                                fused_76.t1_value AS t3_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value,
                                    d.t1_tag AS t1_tag,
                                    d.t1_value AS t1_value
                                  FROM
                                    pg_def_77 AS d
                                ) AS fused_76
                            ) AS p74
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_53 AS d
                            ) AS p75
                        ) AS fused_73
                      WHERE
                        fused_73.t3_tag = fused_73.t6_tag
                        AND fused_73.t3_value = fused_73.t6_value
                    ) AS p71
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value
                      FROM
                        pg_def_78 AS d
                    ) AS p72
                ) AS fused_70
              WHERE
                fused_70.t8_tag = fused_70.t9_tag
                AND fused_70.t8_value = fused_70.t9_value
            )
            UNION ALL
            (
              SELECT
                fused_79.t7_tag AS t0_tag,
                fused_79.t7_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_79.t2_tag AS t2_tag,
                fused_79.t2_value AS t2_value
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
                    p80.t6_tag AS t6_tag,
                    p80.t6_value AS t6_value,
                    p80.t7_tag AS t7_tag,
                    p80.t7_value AS t7_value,
                    p80.t8_tag AS t8_tag,
                    p80.t8_value AS t8_value,
                    p81.t0_tag AS t9_tag,
                    p81.t0_value AS t9_value
                  FROM
                    (
                      SELECT
                        fused_82.t0_tag AS t0_tag,
                        fused_82.t0_value AS t0_value,
                        fused_82.t1_tag AS t1_tag,
                        fused_82.t1_value AS t1_value,
                        fused_82.t2_tag AS t2_tag,
                        fused_82.t2_value AS t2_value,
                        fused_82.t3_tag AS t3_tag,
                        fused_82.t3_value AS t3_value,
                        fused_82.t4_tag AS t4_tag,
                        fused_82.t4_value AS t4_value,
                        fused_82.t5_tag AS t5_tag,
                        fused_82.t5_value AS t5_value,
                        fused_82.t6_tag AS t6_tag,
                        fused_82.t6_value AS t6_value,
                        fused_82.t4_tag AS t7_tag,
                        fused_82.t4_value AS t7_value,
                        fused_82.t5_tag AS t8_tag,
                        fused_82.t5_value AS t8_value
                      FROM
                        (
                          SELECT
                            p83.t0_tag AS t0_tag,
                            p83.t0_value AS t0_value,
                            p83.t1_tag AS t1_tag,
                            p83.t1_value AS t1_value,
                            p83.t2_tag AS t2_tag,
                            p83.t2_value AS t2_value,
                            p83.t3_tag AS t3_tag,
                            p83.t3_value AS t3_value,
                            p84.t0_tag AS t4_tag,
                            p84.t0_value AS t4_value,
                            p84.t1_tag AS t5_tag,
                            p84.t1_value AS t5_value,
                            p84.t2_tag AS t6_tag,
                            p84.t2_value AS t6_value
                          FROM
                            (
                              SELECT
                                fused_85.t0_tag AS t0_tag,
                                fused_85.t0_value AS t0_value,
                                fused_85.t1_tag AS t1_tag,
                                fused_85.t1_value AS t1_value,
                                fused_85.t0_tag AS t2_tag,
                                fused_85.t0_value AS t2_value,
                                fused_85.t1_tag AS t3_tag,
                                fused_85.t1_value AS t3_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value,
                                    d.t1_tag AS t1_tag,
                                    d.t1_value AS t1_value
                                  FROM
                                    pg_def_77 AS d
                                ) AS fused_85
                            ) AS p83
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_53 AS d
                            ) AS p84
                        ) AS fused_82
                      WHERE
                        fused_82.t3_tag = fused_82.t6_tag
                        AND fused_82.t3_value = fused_82.t6_value
                    ) AS p80
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value
                      FROM
                        pg_def_55 AS d
                    ) AS p81
                ) AS fused_79
              WHERE
                fused_79.t8_tag = fused_79.t9_tag
                AND fused_79.t8_value = fused_79.t9_value
            )
            UNION ALL
            (
              SELECT
                fused_86.t1_tag AS t0_tag,
                fused_86.t1_value AS t0_value,
                'string'::text AS t1_tag,
                'editor'::text COLLATE "C" AS t1_value,
                fused_86.t0_tag AS t2_tag,
                fused_86.t0_value AS t2_value
              FROM
                (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_87 AS d
                ) AS fused_86
            )
            UNION ALL
            (
              SELECT
                fused_89.t1_tag AS t0_tag,
                fused_89.t1_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_89.t0_tag AS t2_tag,
                fused_89.t0_value AS t2_value
              FROM
                (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_90 AS d
                ) AS fused_89
            )
            UNION ALL
            (
              SELECT
                fused_92.t6_tag AS t0_tag,
                fused_92.t6_value AS t0_value,
                'string'::text AS t1_tag,
                'viewer'::text COLLATE "C" AS t1_value,
                fused_92.t5_tag AS t2_tag,
                fused_92.t5_value AS t2_value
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
                    p94.t0_tag AS t6_tag,
                    p94.t0_value AS t6_value,
                    p94.t1_tag AS t7_tag,
                    p94.t1_value AS t7_value
                  FROM
                    (
                      SELECT
                        fused_95.t0_tag AS t0_tag,
                        fused_95.t0_value AS t0_value,
                        fused_95.t1_tag AS t1_tag,
                        fused_95.t1_value AS t1_value,
                        fused_95.t2_tag AS t2_tag,
                        fused_95.t2_value AS t2_value,
                        fused_95.t3_tag AS t3_tag,
                        fused_95.t3_value AS t3_value,
                        fused_95.t4_tag AS t4_tag,
                        fused_95.t4_value AS t4_value,
                        fused_95.t2_tag AS t5_tag,
                        fused_95.t2_value AS t5_value
                      FROM
                        (
                          SELECT
                            p96.t0_tag AS t0_tag,
                            p96.t0_value AS t0_value,
                            p96.t1_tag AS t1_tag,
                            p96.t1_value AS t1_value,
                            p97.t0_tag AS t2_tag,
                            p97.t0_value AS t2_value,
                            p97.t1_tag AS t3_tag,
                            p97.t1_value AS t3_value,
                            p97.t2_tag AS t4_tag,
                            p97.t2_value AS t4_value
                          FROM
                            (
                              SELECT
                                p98.t0_tag AS t0_tag,
                                p98.t0_value AS t0_value,
                                p98.t0_tag AS t1_tag,
                                p98.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_17 AS d
                                ) AS p98
                            ) AS p96
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_99 AS d
                            ) AS p97
                        ) AS fused_95
                      WHERE
                        fused_95.t3_tag = 'string'::text
                        AND fused_95.t3_value = 'org_files'::text
                        AND fused_95.t1_tag = fused_95.t4_tag
                        AND fused_95.t1_value = fused_95.t4_value
                    ) AS p93
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_102 AS d
                    ) AS p94
                ) AS fused_92
              WHERE
                fused_92.t1_tag = fused_92.t7_tag
                AND fused_92.t1_value = fused_92.t7_value
                AND fused_92.t1_tag = 'identity:Organization'
            )
            UNION ALL
            (
              SELECT
                fused_115.t6_tag AS t0_tag,
                fused_115.t6_value AS t0_value,
                'string'::text AS t1_tag,
                'editor'::text COLLATE "C" AS t1_value,
                fused_115.t5_tag AS t2_tag,
                fused_115.t5_value AS t2_value
              FROM
                (
                  SELECT
                    p116.t0_tag AS t0_tag,
                    p116.t0_value AS t0_value,
                    p116.t1_tag AS t1_tag,
                    p116.t1_value AS t1_value,
                    p116.t2_tag AS t2_tag,
                    p116.t2_value AS t2_value,
                    p116.t3_tag AS t3_tag,
                    p116.t3_value AS t3_value,
                    p116.t4_tag AS t4_tag,
                    p116.t4_value AS t4_value,
                    p116.t5_tag AS t5_tag,
                    p116.t5_value AS t5_value,
                    p117.t0_tag AS t6_tag,
                    p117.t0_value AS t6_value,
                    p117.t1_tag AS t7_tag,
                    p117.t1_value AS t7_value
                  FROM
                    (
                      SELECT
                        fused_118.t0_tag AS t0_tag,
                        fused_118.t0_value AS t0_value,
                        fused_118.t1_tag AS t1_tag,
                        fused_118.t1_value AS t1_value,
                        fused_118.t2_tag AS t2_tag,
                        fused_118.t2_value AS t2_value,
                        fused_118.t3_tag AS t3_tag,
                        fused_118.t3_value AS t3_value,
                        fused_118.t4_tag AS t4_tag,
                        fused_118.t4_value AS t4_value,
                        fused_118.t2_tag AS t5_tag,
                        fused_118.t2_value AS t5_value
                      FROM
                        (
                          SELECT
                            p119.t0_tag AS t0_tag,
                            p119.t0_value AS t0_value,
                            p119.t1_tag AS t1_tag,
                            p119.t1_value AS t1_value,
                            p120.t0_tag AS t2_tag,
                            p120.t0_value AS t2_value,
                            p120.t1_tag AS t3_tag,
                            p120.t1_value AS t3_value,
                            p120.t2_tag AS t4_tag,
                            p120.t2_value AS t4_value
                          FROM
                            (
                              SELECT
                                p121.t0_tag AS t0_tag,
                                p121.t0_value AS t0_value,
                                p121.t0_tag AS t1_tag,
                                p121.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_17 AS d
                                ) AS p121
                            ) AS p119
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_99 AS d
                            ) AS p120
                        ) AS fused_118
                      WHERE
                        fused_118.t3_tag = 'string'::text
                        AND fused_118.t3_value = 'shared_templates'::text
                        AND fused_118.t1_tag = fused_118.t4_tag
                        AND fused_118.t1_value = fused_118.t4_value
                    ) AS p116
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_102 AS d
                    ) AS p117
                ) AS fused_115
              WHERE
                fused_115.t1_tag = fused_115.t7_tag
                AND fused_115.t1_value = fused_115.t7_value
                AND fused_115.t1_tag = 'identity:Organization'
            )
            UNION ALL
            (
              SELECT
                fused_122.t8_tag AS t0_tag,
                fused_122.t8_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_122.t5_tag AS t2_tag,
                fused_122.t5_value AS t2_value
              FROM
                (
                  SELECT
                    p123.t0_tag AS t0_tag,
                    p123.t0_value AS t0_value,
                    p123.t1_tag AS t1_tag,
                    p123.t1_value AS t1_value,
                    p123.t2_tag AS t2_tag,
                    p123.t2_value AS t2_value,
                    p123.t3_tag AS t3_tag,
                    p123.t3_value AS t3_value,
                    p123.t4_tag AS t4_tag,
                    p123.t4_value AS t4_value,
                    p123.t5_tag AS t5_tag,
                    p123.t5_value AS t5_value,
                    p123.t6_tag AS t6_tag,
                    p123.t6_value AS t6_value,
                    p123.t7_tag AS t7_tag,
                    p123.t7_value AS t7_value,
                    p124.t0_tag AS t8_tag,
                    p124.t0_value AS t8_value,
                    p124.t1_tag AS t9_tag,
                    p124.t1_value AS t9_value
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
                        p125.t6_tag AS t6_tag,
                        p125.t6_value AS t6_value,
                        p125.t7_tag AS t7_tag,
                        p125.t7_value AS t7_value
                      FROM
                        (
                          SELECT
                            p126.t0_tag AS t0_tag,
                            p126.t0_value AS t0_value,
                            p126.t1_tag AS t1_tag,
                            p126.t1_value AS t1_value,
                            p126.t2_tag AS t2_tag,
                            p126.t2_value AS t2_value,
                            p126.t3_tag AS t3_tag,
                            p126.t3_value AS t3_value,
                            p126.t4_tag AS t4_tag,
                            p126.t4_value AS t4_value,
                            p126.t5_tag AS t5_tag,
                            p126.t5_value AS t5_value,
                            p126.t6_tag AS t6_tag,
                            p126.t6_value AS t6_value,
                            p127.t0_tag AS t7_tag,
                            p127.t0_value AS t7_value
                          FROM
                            (
                              SELECT
                                fused_128.t0_tag AS t0_tag,
                                fused_128.t0_value AS t0_value,
                                fused_128.t1_tag AS t1_tag,
                                fused_128.t1_value AS t1_value,
                                fused_128.t2_tag AS t2_tag,
                                fused_128.t2_value AS t2_value,
                                fused_128.t3_tag AS t3_tag,
                                fused_128.t3_value AS t3_value,
                                fused_128.t4_tag AS t4_tag,
                                fused_128.t4_value AS t4_value,
                                fused_128.t2_tag AS t5_tag,
                                fused_128.t2_value AS t5_value,
                                fused_128.t3_tag AS t6_tag,
                                fused_128.t3_value AS t6_value
                              FROM
                                (
                                  SELECT
                                    p129.t0_tag AS t0_tag,
                                    p129.t0_value AS t0_value,
                                    p129.t1_tag AS t1_tag,
                                    p129.t1_value AS t1_value,
                                    p130.t0_tag AS t2_tag,
                                    p130.t0_value AS t2_value,
                                    p130.t1_tag AS t3_tag,
                                    p130.t1_value AS t3_value,
                                    p130.t2_tag AS t4_tag,
                                    p130.t2_value AS t4_value
                                  FROM
                                    (
                                      SELECT
                                        p131.t0_tag AS t0_tag,
                                        p131.t0_value AS t0_value,
                                        p131.t0_tag AS t1_tag,
                                        p131.t0_value AS t1_value
                                      FROM
                                        (
                                          SELECT
                                            d.t0_tag AS t0_tag,
                                            d.t0_value AS t0_value
                                          FROM
                                            pg_def_17 AS d
                                        ) AS p131
                                    ) AS p129
                                    CROSS JOIN LATERAL (
                                      SELECT
                                        d.t0_tag AS t0_tag,
                                        d.t0_value AS t0_value,
                                        d.t1_tag AS t1_tag,
                                        d.t1_value AS t1_value,
                                        d.t2_tag AS t2_tag,
                                        d.t2_value AS t2_value
                                      FROM
                                        pg_def_99 AS d
                                    ) AS p130
                                ) AS fused_128
                              WHERE
                                fused_128.t1_tag = fused_128.t4_tag
                                AND fused_128.t1_value = fused_128.t4_value
                            ) AS p126
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_132 AS d
                            ) AS p127
                        ) AS p125
                      WHERE
                        p125.t6_tag = p125.t7_tag
                        AND p125.t6_value = p125.t7_value
                    ) AS p123
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_102 AS d
                    ) AS p124
                ) AS fused_122
              WHERE
                fused_122.t1_tag = fused_122.t9_tag
                AND fused_122.t1_value = fused_122.t9_value
                AND fused_122.t1_tag = 'identity:Organization'
            )
            UNION ALL
            (
              SELECT
                fused_133.t6_tag AS t0_tag,
                fused_133.t6_value AS t0_value,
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
                    p135.t0_tag AS t6_tag,
                    p135.t0_value AS t6_value,
                    p135.t1_tag AS t7_tag,
                    p135.t1_value AS t7_value
                  FROM
                    (
                      SELECT
                        fused_136.t0_tag AS t0_tag,
                        fused_136.t0_value AS t0_value,
                        fused_136.t1_tag AS t1_tag,
                        fused_136.t1_value AS t1_value,
                        fused_136.t2_tag AS t2_tag,
                        fused_136.t2_value AS t2_value,
                        fused_136.t3_tag AS t3_tag,
                        fused_136.t3_value AS t3_value,
                        fused_136.t4_tag AS t4_tag,
                        fused_136.t4_value AS t4_value,
                        fused_136.t2_tag AS t5_tag,
                        fused_136.t2_value AS t5_value
                      FROM
                        (
                          SELECT
                            p137.t0_tag AS t0_tag,
                            p137.t0_value AS t0_value,
                            p137.t1_tag AS t1_tag,
                            p137.t1_value AS t1_value,
                            p138.t0_tag AS t2_tag,
                            p138.t0_value AS t2_value,
                            p138.t1_tag AS t3_tag,
                            p138.t1_value AS t3_value,
                            p138.t2_tag AS t4_tag,
                            p138.t2_value AS t4_value
                          FROM
                            (
                              SELECT
                                p139.t0_tag AS t0_tag,
                                p139.t0_value AS t0_value,
                                p139.t0_tag AS t1_tag,
                                p139.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_17 AS d
                                ) AS p139
                            ) AS p137
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value,
                                d.t2_tag AS t2_tag,
                                d.t2_value AS t2_value
                              FROM
                                pg_def_99 AS d
                            ) AS p138
                        ) AS fused_136
                      WHERE
                        fused_136.t3_tag = 'string'::text
                        AND fused_136.t3_value = 'workspaces'::text
                        AND fused_136.t1_tag = fused_136.t4_tag
                        AND fused_136.t1_value = fused_136.t4_value
                    ) AS p134
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_140 AS d
                    ) AS p135
                ) AS fused_133
              WHERE
                fused_133.t1_tag = fused_133.t7_tag
                AND fused_133.t1_value = fused_133.t7_value
                AND fused_133.t1_tag = 'identity:Organization'
            )
            UNION ALL
            (
              SELECT
                fused_145.t5_tag AS t0_tag,
                fused_145.t5_value AS t0_value,
                'string'::text AS t1_tag,
                'folder_viewer'::text COLLATE "C" AS t1_value,
                fused_145.t4_tag AS t2_tag,
                fused_145.t4_value AS t2_value
              FROM
                (
                  SELECT
                    p146.t0_tag AS t0_tag,
                    p146.t0_value AS t0_value,
                    p146.t1_tag AS t1_tag,
                    p146.t1_value AS t1_value,
                    p146.t2_tag AS t2_tag,
                    p146.t2_value AS t2_value,
                    p146.t3_tag AS t3_tag,
                    p146.t3_value AS t3_value,
                    p146.t4_tag AS t4_tag,
                    p146.t4_value AS t4_value,
                    p147.t0_tag AS t5_tag,
                    p147.t0_value AS t5_value,
                    p147.t1_tag AS t6_tag,
                    p147.t1_value AS t6_value
                  FROM
                    (
                      SELECT
                        fused_148.t0_tag AS t0_tag,
                        fused_148.t0_value AS t0_value,
                        fused_148.t1_tag AS t1_tag,
                        fused_148.t1_value AS t1_value,
                        fused_148.t2_tag AS t2_tag,
                        fused_148.t2_value AS t2_value,
                        fused_148.t3_tag AS t3_tag,
                        fused_148.t3_value AS t3_value,
                        fused_148.t2_tag AS t4_tag,
                        fused_148.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p149.t0_tag AS t0_tag,
                            p149.t0_value AS t0_value,
                            p149.t1_tag AS t1_tag,
                            p149.t1_value AS t1_value,
                            p150.t0_tag AS t2_tag,
                            p150.t0_value AS t2_value,
                            p150.t1_tag AS t3_tag,
                            p150.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                p151.t0_tag AS t0_tag,
                                p151.t0_value AS t0_value,
                                p151.t0_tag AS t1_tag,
                                p151.t0_value AS t1_value
                              FROM
                                (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_17 AS d
                                ) AS p151
                            ) AS p149
                            CROSS JOIN LATERAL (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_152 AS d
                            ) AS p150
                        ) AS fused_148
                      WHERE
                        fused_148.t1_tag = fused_148.t3_tag
                        AND fused_148.t1_value = fused_148.t3_value
                    ) AS p146
                    CROSS JOIN LATERAL (
                      SELECT
                        d.t0_tag AS t0_tag,
                        d.t0_value AS t0_value,
                        d.t1_tag AS t1_tag,
                        d.t1_value AS t1_value
                      FROM
                        pg_def_102 AS d
                    ) AS p147
                ) AS fused_145
              WHERE
                fused_145.t1_tag = fused_145.t6_tag
                AND fused_145.t1_value = fused_145.t6_value
                AND fused_145.t1_tag = 'identity:Organization'
            )
          ) AS p34
        WHERE
          p34.t0_tag = 'identity:User'::text
          AND p34.t0_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
      ),
      pg_def_155 AS (
        SELECT
          'string'::text AS t0_tag,
          'editor'::text COLLATE "C" AS t0_value,
          'string'::text AS t1_tag,
          'edit'::text COLLATE "C" AS t1_value
        FROM
          (
            SELECT
              1 AS unit
          ) AS fused_156
        WHERE
          'string'::text = 'string'::text
          AND 'edit'::text = $2::text
      ),
      pg_def_24 AS (
        SELECT
          fused_25.t7_tag AS t0_tag,
          fused_25.t7_value AS t0_value,
          fused_25.t10_tag AS t1_tag,
          fused_25.t10_value AS t1_value,
          fused_25.t2_tag AS t2_tag,
          fused_25.t2_value AS t2_value
        FROM
          (
            SELECT
              p26.t0_tag AS t0_tag,
              p26.t0_value AS t0_value,
              p26.t1_tag AS t1_tag,
              p26.t1_value AS t1_value,
              p26.t2_tag AS t2_tag,
              p26.t2_value AS t2_value,
              p26.t3_tag AS t3_tag,
              p26.t3_value AS t3_value,
              p26.t4_tag AS t4_tag,
              p26.t4_value AS t4_value,
              p26.t5_tag AS t5_tag,
              p26.t5_value AS t5_value,
              p26.t6_tag AS t6_tag,
              p26.t6_value AS t6_value,
              p26.t7_tag AS t7_tag,
              p26.t7_value AS t7_value,
              p26.t8_tag AS t8_tag,
              p26.t8_value AS t8_value,
              p27.t0_tag AS t9_tag,
              p27.t0_value AS t9_value,
              p27.t1_tag AS t10_tag,
              p27.t1_value AS t10_value
            FROM
              (
                SELECT
                  fused_28.t0_tag AS t0_tag,
                  fused_28.t0_value AS t0_value,
                  fused_28.t1_tag AS t1_tag,
                  fused_28.t1_value AS t1_value,
                  fused_28.t2_tag AS t2_tag,
                  fused_28.t2_value AS t2_value,
                  fused_28.t3_tag AS t3_tag,
                  fused_28.t3_value AS t3_value,
                  fused_28.t4_tag AS t4_tag,
                  fused_28.t4_value AS t4_value,
                  fused_28.t5_tag AS t5_tag,
                  fused_28.t5_value AS t5_value,
                  fused_28.t6_tag AS t6_tag,
                  fused_28.t6_value AS t6_value,
                  fused_28.t4_tag AS t7_tag,
                  fused_28.t4_value AS t7_value,
                  fused_28.t5_tag AS t8_tag,
                  fused_28.t5_value AS t8_value
                FROM
                  (
                    SELECT
                      p29.t0_tag AS t0_tag,
                      p29.t0_value AS t0_value,
                      p29.t1_tag AS t1_tag,
                      p29.t1_value AS t1_value,
                      p29.t2_tag AS t2_tag,
                      p29.t2_value AS t2_value,
                      p29.t3_tag AS t3_tag,
                      p29.t3_value AS t3_value,
                      p30.t0_tag AS t4_tag,
                      p30.t0_value AS t4_value,
                      p30.t1_tag AS t5_tag,
                      p30.t1_value AS t5_value,
                      p30.t2_tag AS t6_tag,
                      p30.t2_value AS t6_value
                    FROM
                      (
                        SELECT
                          fused_31.t0_tag AS t0_tag,
                          fused_31.t0_value AS t0_value,
                          fused_31.t1_tag AS t1_tag,
                          fused_31.t1_value AS t1_value,
                          fused_31.t0_tag AS t2_tag,
                          fused_31.t0_value AS t2_value,
                          fused_31.t1_tag AS t3_tag,
                          fused_31.t1_value AS t3_value
                        FROM
                          (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value
                            FROM
                              pg_def_32 AS d
                          ) AS fused_31
                      ) AS p29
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
                      ) AS p30
                  ) AS fused_28
                WHERE
                  fused_28.t3_tag = fused_28.t6_tag
                  AND fused_28.t3_value = fused_28.t6_value
              ) AS p26
              CROSS JOIN LATERAL (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value,
                  d.t1_tag AS t1_tag,
                  d.t1_value AS t1_value
                FROM
                  pg_def_155 AS d
              ) AS p27
          ) AS fused_25
        WHERE
          fused_25.t8_tag = fused_25.t9_tag
          AND fused_25.t8_value = fused_25.t9_value
          AND fused_25.t7_tag = 'identity:User'
          AND fused_25.t10_tag = 'string'
          AND fused_25.t2_tag = 'identity:Item'
          AND fused_25.t7_tag = 'identity:User'::text
          AND fused_25.t7_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
          AND fused_25.t10_tag = 'string'::text
          AND fused_25.t10_value = $2::text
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
                                  pg_def_18 AS d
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
                          pg_def_20 AS d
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
                  pg_def_24 AS d
              ) AS p9
          ) AS fused_7
        WHERE
          fused_7.t3_tag = fused_7.t7_tag
          AND fused_7.t3_value = fused_7.t7_value
          AND fused_7.t6_tag = fused_7.t9_tag
          AND fused_7.t6_value = fused_7.t9_value
          AND fused_7.t1_tag = 'identity:Organization'
          AND fused_7.t3_tag = 'identity:User'::text
          AND fused_7.t3_value = (
            CASE
              WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
            END
          )
          AND fused_7.t8_tag = 'string'::text
          AND fused_7.t8_value = $2::text
      ),
      pg_def_170 AS (
        SELECT
          p171.t0_tag AS t0_tag,
          p171.t0_value AS t0_value
        FROM
          (
            SELECT
              'identity:User'::text AS t0_tag,
              s."user_id" AS t0_value
            FROM
              "public"."suspended_users" AS s
            WHERE
              s."user_id" IS NOT NULL
          ) AS p171
        WHERE
          p171.t0_tag = 'identity:User'::text
          AND p171.t0_value = (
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
                  p157.t5_tag AS t5_tag,
                  p157.t5_value AS t5_value
                FROM
                  (
                    SELECT
                      p158.t0_tag AS t0_tag,
                      p158.t0_value AS t0_value,
                      p158.t1_tag AS t1_tag,
                      p158.t1_value AS t1_value,
                      p158.t2_tag AS t2_tag,
                      p158.t2_value AS t2_value,
                      p158.t7_tag AS t3_tag,
                      p158.t7_value AS t3_value,
                      p158.t8_tag AS t4_tag,
                      p158.t8_value AS t4_value,
                      p158.t9_tag AS t5_tag,
                      p158.t9_value AS t5_value
                    FROM
                      (
                        SELECT
                          p159.t0_tag AS t0_tag,
                          p159.t0_value AS t0_value,
                          p159.t1_tag AS t1_tag,
                          p159.t1_value AS t1_value,
                          p159.t2_tag AS t2_tag,
                          p159.t2_value AS t2_value,
                          p159.t3_tag AS t3_tag,
                          p159.t3_value AS t3_value,
                          p159.t4_tag AS t4_tag,
                          p159.t4_value AS t4_value,
                          p159.t5_tag AS t5_tag,
                          p159.t5_value AS t5_value,
                          p159.t6_tag AS t6_tag,
                          p159.t6_value AS t6_value,
                          p159.t7_tag AS t7_tag,
                          p159.t7_value AS t7_value,
                          p159.t8_tag AS t8_tag,
                          p159.t8_value AS t8_value,
                          p159.t5_tag AS t9_tag,
                          p159.t5_value AS t9_value
                        FROM
                          (
                            SELECT
                              p160.t0_tag AS t0_tag,
                              p160.t0_value AS t0_value,
                              p160.t1_tag AS t1_tag,
                              p160.t1_value AS t1_value,
                              p160.t2_tag AS t2_tag,
                              p160.t2_value AS t2_value,
                              p160.t3_tag AS t3_tag,
                              p160.t3_value AS t3_value,
                              p160.t4_tag AS t4_tag,
                              p160.t4_value AS t4_value,
                              p160.t5_tag AS t5_tag,
                              p160.t5_value AS t5_value,
                              p160.t6_tag AS t6_tag,
                              p160.t6_value AS t6_value,
                              p160.t7_tag AS t7_tag,
                              p160.t7_value AS t7_value,
                              p160.t4_tag AS t8_tag,
                              p160.t4_value AS t8_value
                            FROM
                              (
                                SELECT
                                  p161.t0_tag AS t0_tag,
                                  p161.t0_value AS t0_value,
                                  p161.t1_tag AS t1_tag,
                                  p161.t1_value AS t1_value,
                                  p161.t2_tag AS t2_tag,
                                  p161.t2_value AS t2_value,
                                  p161.t3_tag AS t3_tag,
                                  p161.t3_value AS t3_value,
                                  p161.t4_tag AS t4_tag,
                                  p161.t4_value AS t4_value,
                                  p161.t5_tag AS t5_tag,
                                  p161.t5_value AS t5_value,
                                  p161.t6_tag AS t6_tag,
                                  p161.t6_value AS t6_value,
                                  p161.t3_tag AS t7_tag,
                                  p161.t3_value AS t7_value
                                FROM
                                  (
                                    SELECT
                                      p162.t0_tag AS t0_tag,
                                      p162.t0_value AS t0_value,
                                      p162.t1_tag AS t1_tag,
                                      p162.t1_value AS t1_value,
                                      p162.t2_tag AS t2_tag,
                                      p162.t2_value AS t2_value,
                                      p162.t3_tag AS t3_tag,
                                      p162.t3_value AS t3_value,
                                      p162.t4_tag AS t4_tag,
                                      p162.t4_value AS t4_value,
                                      p162.t5_tag AS t5_tag,
                                      p162.t5_value AS t5_value,
                                      p162.t6_tag AS t6_tag,
                                      p162.t6_value AS t6_value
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
                                          p163.t6_tag AS t6_tag,
                                          p163.t6_value AS t6_value
                                        FROM
                                          (
                                            SELECT
                                              p164.t0_tag AS t0_tag,
                                              p164.t0_value AS t0_value,
                                              p164.t1_tag AS t1_tag,
                                              p164.t1_value AS t1_value,
                                              p164.t2_tag AS t2_tag,
                                              p164.t2_value AS t2_value,
                                              p164.t3_tag AS t3_tag,
                                              p164.t3_value AS t3_value,
                                              p164.t4_tag AS t4_tag,
                                              p164.t4_value AS t4_value,
                                              p164.t5_tag AS t5_tag,
                                              p164.t5_value AS t5_value,
                                              p165.t0_tag AS t6_tag,
                                              p165.t0_value AS t6_value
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
                                                  p166.t2_tag AS t5_tag,
                                                  p166.t2_value AS t5_value
                                                FROM
                                                  (
                                                    SELECT
                                                      p167.t0_tag AS t0_tag,
                                                      p167.t0_value AS t0_value,
                                                      p167.t1_tag AS t1_tag,
                                                      p167.t1_value AS t1_value,
                                                      p167.t2_tag AS t2_tag,
                                                      p167.t2_value AS t2_value,
                                                      p167.t3_tag AS t3_tag,
                                                      p167.t3_value AS t3_value,
                                                      p167.t1_tag AS t4_tag,
                                                      p167.t1_value AS t4_value
                                                    FROM
                                                      (
                                                        SELECT
                                                          p168.t0_tag AS t0_tag,
                                                          p168.t0_value AS t0_value,
                                                          p168.t1_tag AS t1_tag,
                                                          p168.t1_value AS t1_value,
                                                          p168.t2_tag AS t2_tag,
                                                          p168.t2_value AS t2_value,
                                                          p168.t0_tag AS t3_tag,
                                                          p168.t0_value AS t3_value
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
                                                              ) AS p169
                                                          ) AS p168
                                                      ) AS p167
                                                  ) AS p166
                                              ) AS p164
                                              CROSS JOIN LATERAL (
                                                SELECT
                                                  d.t0_tag AS t0_tag,
                                                  d.t0_value AS t0_value
                                                FROM
                                                  pg_def_170 AS d
                                              ) AS p165
                                          ) AS p163
                                        WHERE
                                          p163.t3_tag = p163.t6_tag
                                          AND p163.t6_value = (
                                            CASE
                                              WHEN p163.t3_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN p163.t3_value::uuid
                                            END
                                          )
                                      ) AS p162
                                    WHERE
                                      p162.t3_tag = 'identity:User'
                                  ) AS p161
                              ) AS p160
                          ) AS p159
                      ) AS p158
                  ) AS p157
              )
          ) AS fused_0
        WHERE
          fused_0.t5_tag = 'identity:Item'
      ) AS result
  ) AS "verdict_distinct_bindings"
-- Parameters: ["00000000-0000-0000-0000-000000000091","edit","{\"00000000-0000-0000-0000-000000000098\"}"]
