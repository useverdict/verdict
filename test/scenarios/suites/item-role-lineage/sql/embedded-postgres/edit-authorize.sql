WITH RECURSIVE
  pg_def_24 AS (
    SELECT
      'identity:Organization'::text AS t0_tag,
      incoming.v0 AS t0_value
    FROM
      unnest($1::uuid[]) AS incoming (v0)
  ),
  pg_def_25 AS (
    SELECT
      p26.t0_tag AS t0_tag,
      p26.t0_value AS t0_value
    FROM
      (
        SELECT
          'identity:User'::text AS t0_tag,
          s."user_id" AS t0_value
        FROM
          "public"."active_users" AS s
        WHERE
          s."user_id" IS NOT NULL
      ) AS p26
    WHERE
      p26.t0_tag = 'identity:User'::text
      AND p26.t0_value = $2::uuid
  ),
  pg_def_27 AS (
    SELECT
      p28.t0_tag AS t0_tag,
      p28.t0_value AS t0_value,
      p28.t1_tag AS t1_tag,
      p28.t1_value AS t1_value
    FROM
      (
        SELECT
          p29.t0_tag AS t0_tag,
          p29.t0_value AS t0_value,
          p29.t1_tag AS t1_tag,
          p29.t1_value AS t1_value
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
          ) AS p29
        WHERE
          EXISTS (
            SELECT
              p30.t0_tag AS t0_tag,
              p30.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_24 AS d
              ) AS p30
            WHERE
              p30.t0_tag = p29.t1_tag
              AND p30.t0_value = p29.t1_value
          )
      ) AS p28
    WHERE
      p28.t0_tag = 'identity:Item'::text
      AND p28.t0_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
  ),
  pg_def_43 AS (
    SELECT
      p44.t0_tag AS t0_tag,
      p44.t0_value AS t0_value,
      p44.t1_tag AS t1_tag,
      p44.t1_value AS t1_value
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
      ) AS p44
    WHERE
      p44.t0_tag = 'identity:Item'::text
      AND p44.t0_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
  ),
  pg_def_51 AS (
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
      ) AS p52
    WHERE
      p52.t0_tag = 'identity:User'::text
      AND p52.t0_value = $2::uuid
  ),
  pg_def_53 AS (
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
  pg_def_64 AS (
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
  pg_def_65 AS (
    SELECT
      p66.t0_tag AS t0_tag,
      p66.t0_value AS t0_value,
      p66.t1_tag AS t1_tag,
      p66.t1_value AS t1_value,
      p66.t2_tag AS t2_tag,
      p66.t2_value AS t2_value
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
      ) AS p66
    WHERE
      p66.t0_tag = 'identity:User'::text
      AND p66.t0_value = $2::uuid
  ),
  pg_def_67 AS (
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
  pg_def_78 AS (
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
  pg_def_79 AS (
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
  pg_def_80 AS (
    SELECT
      p81.t0_tag AS t0_tag,
      p81.t0_value AS t0_value,
      p81.t1_tag AS t1_tag,
      p81.t1_value AS t1_value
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
      ) AS p81
    WHERE
      p81.t0_tag = 'identity:User'::text
      AND p81.t0_value = $2::uuid
  ),
  pg_def_89 AS (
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
  pg_def_90 AS (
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
  pg_def_99 AS (
    SELECT
      p100.t0_tag AS t0_tag,
      p100.t0_value AS t0_value,
      p100.t1_tag AS t1_tag,
      p100.t1_value AS t1_value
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
      ) AS p100
    WHERE
      p100.t1_tag = 'identity:User'::text
      AND p100.t1_value = $2::uuid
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
          'identity:Item'::text AS t0_tag,
          s."item_id" AS t0_value,
          'identity:User'::text AS t1_tag,
          s."user_id" AS t1_value
        FROM
          "public"."archive_root_folders" AS s
        WHERE
          s."item_id" IS NOT NULL
          AND s."user_id" IS NOT NULL
      ) AS p103
    WHERE
      p103.t1_tag = 'identity:User'::text
      AND p103.t1_value = $2::uuid
  ),
  pg_def_111 AS (
    SELECT
      p112.t0_tag AS t0_tag,
      p112.t0_value AS t0_value,
      p112.t1_tag AS t1_tag,
      p112.t1_value AS t1_value,
      p112.t2_tag AS t2_tag,
      p112.t2_value AS t2_value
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
      ) AS p112
    WHERE
      EXISTS (
        SELECT
          p113.t0_tag AS t0_tag,
          p113.t0_value AS t0_value
        FROM
          (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value
            FROM
              pg_def_24 AS d
          ) AS p113
        WHERE
          p113.t0_tag = p112.t2_tag
          AND p113.t0_value = p112.t2_value
      )
  ),
  pg_def_122 AS (
    SELECT
      p123.t0_tag AS t0_tag,
      p123.t0_value AS t0_value,
      p123.t1_tag AS t1_tag,
      p123.t1_value AS t1_value,
      p123.t2_tag AS t2_tag,
      p123.t2_value AS t2_value
    FROM
      (
        SELECT
          p124.t0_tag AS t0_tag,
          p124.t0_value AS t0_value,
          p124.t1_tag AS t1_tag,
          p124.t1_value AS t1_value,
          p124.t2_tag AS t2_tag,
          p124.t2_value AS t2_value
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
          ) AS p124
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
                  pg_def_24 AS d
              ) AS p125
            WHERE
              p125.t0_tag = p124.t2_tag
              AND p125.t0_value = p124.t2_value
          )
      ) AS p123
    WHERE
      p123.t0_tag = 'identity:User'::text
      AND p123.t0_value = $2::uuid
  ),
  pg_def_126 AS (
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
  pg_def_114 AS (
    SELECT
      p115.t0_tag AS t0_tag,
      p115.t0_value AS t0_value,
      p115.t1_tag AS t1_tag,
      p115.t1_value AS t1_value
    FROM
      (
        SELECT
          p116.t0_tag AS t0_tag,
          p116.t0_value AS t0_value,
          p116.t1_tag AS t1_tag,
          p116.t1_value AS t1_value
        FROM
          (
            SELECT
              p117.t0_tag AS t0_tag,
              p117.t0_value AS t0_value,
              p117.t1_tag AS t1_tag,
              p117.t1_value AS t1_value
            FROM
              (
                SELECT
                  fused_118.t3_tag AS t0_tag,
                  fused_118.t3_value AS t0_value,
                  fused_118.t5_tag AS t1_tag,
                  fused_118.t5_value AS t1_value
                FROM
                  (
                    SELECT
                      p119.t0_tag AS t0_tag,
                      p119.t0_value AS t0_value,
                      p119.t1_tag AS t1_tag,
                      p119.t1_value AS t1_value,
                      p119.t2_tag AS t2_tag,
                      p119.t2_value AS t2_value,
                      p119.t3_tag AS t3_tag,
                      p119.t3_value AS t3_value,
                      p119.t4_tag AS t4_tag,
                      p119.t4_value AS t4_value,
                      p119.t5_tag AS t5_tag,
                      p119.t5_value AS t5_value,
                      p120.t0_tag AS t6_tag,
                      p120.t0_value AS t6_value
                    FROM
                      (
                        SELECT
                          fused_121.t0_tag AS t0_tag,
                          fused_121.t0_value AS t0_value,
                          fused_121.t1_tag AS t1_tag,
                          fused_121.t1_value AS t1_value,
                          fused_121.t2_tag AS t2_tag,
                          fused_121.t2_value AS t2_value,
                          fused_121.t0_tag AS t3_tag,
                          fused_121.t0_value AS t3_value,
                          fused_121.t1_tag AS t4_tag,
                          fused_121.t1_value AS t4_value,
                          fused_121.t2_tag AS t5_tag,
                          fused_121.t2_value AS t5_value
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
                              pg_def_122 AS d
                          ) AS fused_121
                      ) AS p119
                      CROSS JOIN LATERAL (
                        SELECT
                          d.t0_tag AS t0_tag,
                          d.t0_value AS t0_value
                        FROM
                          pg_def_126 AS d
                      ) AS p120
                  ) AS fused_118
                WHERE
                  fused_118.t4_tag = fused_118.t6_tag
                  AND fused_118.t4_value = fused_118.t6_value
              ) AS p117
          ) AS p116
        WHERE
          EXISTS (
            SELECT
              p127.t0_tag AS t0_tag,
              p127.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_24 AS d
              ) AS p127
            WHERE
              p127.t0_tag = p116.t1_tag
              AND p127.t0_value = p116.t1_value
          )
      ) AS p115
    WHERE
      p115.t0_tag = 'identity:User'::text
      AND p115.t0_value = $2::uuid
  ),
  pg_def_145 AS (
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
  pg_def_153 AS (
    SELECT
      p154.t0_tag AS t0_tag,
      p154.t0_value AS t0_value,
      p154.t1_tag AS t1_tag,
      p154.t1_value AS t1_value
    FROM
      (
        SELECT
          p155.t0_tag AS t0_tag,
          p155.t0_value AS t0_value,
          p155.t1_tag AS t1_tag,
          p155.t1_value AS t1_value
        FROM
          (
            SELECT
              p156.t0_tag AS t0_tag,
              p156.t0_value AS t0_value,
              p156.t1_tag AS t1_tag,
              p156.t1_value AS t1_value
            FROM
              (
                SELECT
                  fused_157.t0_tag AS t0_tag,
                  fused_157.t0_value AS t0_value,
                  fused_157.t2_tag AS t1_tag,
                  fused_157.t2_value AS t1_value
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
                      pg_def_122 AS d
                  ) AS fused_157
              ) AS p156
          ) AS p155
        WHERE
          EXISTS (
            SELECT
              p158.t0_tag AS t0_tag,
              p158.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_24 AS d
              ) AS p158
            WHERE
              p158.t0_tag = p155.t1_tag
              AND p158.t0_value = p155.t1_value
          )
      ) AS p154
    WHERE
      p154.t0_tag = 'identity:User'::text
      AND p154.t0_value = $2::uuid
  ),
  pg_def_166 AS (
    SELECT
      p167.t0_tag AS t0_tag,
      p167.t0_value AS t0_value,
      p167.t1_tag AS t1_tag,
      p167.t1_value AS t1_value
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
      ) AS p167
    WHERE
      EXISTS (
        SELECT
          p168.t0_tag AS t0_tag,
          p168.t0_value AS t0_value
        FROM
          (
            SELECT
              d.t0_tag AS t0_tag,
              d.t0_value AS t0_value
            FROM
              pg_def_24 AS d
          ) AS p168
        WHERE
          p168.t0_tag = p167.t1_tag
          AND p168.t0_value = p167.t1_value
      )
  ),
  pg_def_45 AS (
    SELECT
      p46.t0_tag AS t0_tag,
      p46.t0_value AS t0_value,
      p46.t1_tag AS t1_tag,
      p46.t1_value AS t1_value,
      p46.t2_tag AS t2_tag,
      p46.t2_value AS t2_value
    FROM
      (
        (
          SELECT
            fused_47.t3_tag AS t0_tag,
            fused_47.t3_value AS t0_value,
            fused_47.t4_tag AS t1_tag,
            fused_47.t4_value AS t1_value,
            fused_47.t5_tag AS t2_tag,
            fused_47.t5_value AS t2_value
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
                p49.t0_tag AS t6_tag,
                p49.t0_value AS t6_value
              FROM
                (
                  SELECT
                    fused_50.t0_tag AS t0_tag,
                    fused_50.t0_value AS t0_value,
                    fused_50.t1_tag AS t1_tag,
                    fused_50.t1_value AS t1_value,
                    fused_50.t2_tag AS t2_tag,
                    fused_50.t2_value AS t2_value,
                    fused_50.t0_tag AS t3_tag,
                    fused_50.t0_value AS t3_value,
                    fused_50.t1_tag AS t4_tag,
                    fused_50.t1_value AS t4_value,
                    fused_50.t2_tag AS t5_tag,
                    fused_50.t2_value AS t5_value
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
                        pg_def_51 AS d
                    ) AS fused_50
                ) AS p48
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_53 AS d
                ) AS p49
            ) AS fused_47
          WHERE
            fused_47.t4_tag = fused_47.t6_tag
            AND fused_47.t4_value = fused_47.t6_value
        )
        UNION ALL
        (
          SELECT
            fused_54.t10_tag AS t0_tag,
            fused_54.t10_value AS t0_value,
            fused_54.t4_tag AS t1_tag,
            fused_54.t4_value AS t1_value,
            fused_54.t3_tag AS t2_tag,
            fused_54.t3_value AS t2_value
          FROM
            (
              SELECT
                p55.t0_tag AS t0_tag,
                p55.t0_value AS t0_value,
                p55.t1_tag AS t1_tag,
                p55.t1_value AS t1_value,
                p55.t2_tag AS t2_tag,
                p55.t2_value AS t2_value,
                p55.t3_tag AS t3_tag,
                p55.t3_value AS t3_value,
                p55.t4_tag AS t4_tag,
                p55.t4_value AS t4_value,
                p55.t5_tag AS t5_tag,
                p55.t5_value AS t5_value,
                p55.t6_tag AS t6_tag,
                p55.t6_value AS t6_value,
                p55.t7_tag AS t7_tag,
                p55.t7_value AS t7_value,
                p55.t8_tag AS t8_tag,
                p55.t8_value AS t8_value,
                p55.t9_tag AS t9_tag,
                p55.t9_value AS t9_value,
                p55.t10_tag AS t10_tag,
                p55.t10_value AS t10_value,
                p55.t11_tag AS t11_tag,
                p55.t11_value AS t11_value,
                p56.t0_tag AS t12_tag,
                p56.t0_value AS t12_value
              FROM
                (
                  SELECT
                    fused_57.t0_tag AS t0_tag,
                    fused_57.t0_value AS t0_value,
                    fused_57.t1_tag AS t1_tag,
                    fused_57.t1_value AS t1_value,
                    fused_57.t2_tag AS t2_tag,
                    fused_57.t2_value AS t2_value,
                    fused_57.t3_tag AS t3_tag,
                    fused_57.t3_value AS t3_value,
                    fused_57.t4_tag AS t4_tag,
                    fused_57.t4_value AS t4_value,
                    fused_57.t5_tag AS t5_tag,
                    fused_57.t5_value AS t5_value,
                    fused_57.t6_tag AS t6_tag,
                    fused_57.t6_value AS t6_value,
                    fused_57.t7_tag AS t7_tag,
                    fused_57.t7_value AS t7_value,
                    fused_57.t8_tag AS t8_tag,
                    fused_57.t8_value AS t8_value,
                    fused_57.t9_tag AS t9_tag,
                    fused_57.t9_value AS t9_value,
                    fused_57.t7_tag AS t10_tag,
                    fused_57.t7_value AS t10_value,
                    fused_57.t8_tag AS t11_tag,
                    fused_57.t8_value AS t11_value
                  FROM
                    (
                      SELECT
                        p58.t0_tag AS t0_tag,
                        p58.t0_value AS t0_value,
                        p58.t1_tag AS t1_tag,
                        p58.t1_value AS t1_value,
                        p58.t2_tag AS t2_tag,
                        p58.t2_value AS t2_value,
                        p58.t3_tag AS t3_tag,
                        p58.t3_value AS t3_value,
                        p58.t4_tag AS t4_tag,
                        p58.t4_value AS t4_value,
                        p58.t5_tag AS t5_tag,
                        p58.t5_value AS t5_value,
                        p58.t6_tag AS t6_tag,
                        p58.t6_value AS t6_value,
                        p59.t0_tag AS t7_tag,
                        p59.t0_value AS t7_value,
                        p59.t1_tag AS t8_tag,
                        p59.t1_value AS t8_value,
                        p59.t2_tag AS t9_tag,
                        p59.t2_value AS t9_value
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
                            p60.t6_value AS t6_value
                          FROM
                            (
                              SELECT
                                p61.t0_tag AS t0_tag,
                                p61.t0_value AS t0_value,
                                p61.t1_tag AS t1_tag,
                                p61.t1_value AS t1_value,
                                p61.t2_tag AS t2_tag,
                                p61.t2_value AS t2_value,
                                p61.t3_tag AS t3_tag,
                                p61.t3_value AS t3_value,
                                p61.t4_tag AS t4_tag,
                                p61.t4_value AS t4_value,
                                p61.t5_tag AS t5_tag,
                                p61.t5_value AS t5_value,
                                p62.t0_tag AS t6_tag,
                                p62.t0_value AS t6_value
                              FROM
                                (
                                  SELECT
                                    fused_63.t0_tag AS t0_tag,
                                    fused_63.t0_value AS t0_value,
                                    fused_63.t1_tag AS t1_tag,
                                    fused_63.t1_value AS t1_value,
                                    fused_63.t2_tag AS t2_tag,
                                    fused_63.t2_value AS t2_value,
                                    fused_63.t0_tag AS t3_tag,
                                    fused_63.t0_value AS t3_value,
                                    fused_63.t1_tag AS t4_tag,
                                    fused_63.t1_value AS t4_value,
                                    fused_63.t2_tag AS t5_tag,
                                    fused_63.t2_value AS t5_value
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
                                        pg_def_64 AS d
                                    ) AS fused_63
                                ) AS p61
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_53 AS d
                                ) AS p62
                            ) AS p60
                          WHERE
                            p60.t4_tag = p60.t6_tag
                            AND p60.t4_value = p60.t6_value
                        ) AS p58
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_65 AS d
                        ) AS p59
                    ) AS fused_57
                  WHERE
                    fused_57.t5_tag = fused_57.t9_tag
                    AND fused_57.t5_value = fused_57.t9_value
                ) AS p55
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_67 AS d
                ) AS p56
            ) AS fused_54
          WHERE
            fused_54.t11_tag = fused_54.t12_tag
            AND fused_54.t11_value = fused_54.t12_value
        )
        UNION ALL
        (
          SELECT
            fused_68.t10_tag AS t0_tag,
            fused_68.t10_value AS t0_value,
            fused_68.t4_tag AS t1_tag,
            fused_68.t4_value AS t1_value,
            fused_68.t3_tag AS t2_tag,
            fused_68.t3_value AS t2_value
          FROM
            (
              SELECT
                p69.t0_tag AS t0_tag,
                p69.t0_value AS t0_value,
                p69.t1_tag AS t1_tag,
                p69.t1_value AS t1_value,
                p69.t2_tag AS t2_tag,
                p69.t2_value AS t2_value,
                p69.t3_tag AS t3_tag,
                p69.t3_value AS t3_value,
                p69.t4_tag AS t4_tag,
                p69.t4_value AS t4_value,
                p69.t5_tag AS t5_tag,
                p69.t5_value AS t5_value,
                p69.t6_tag AS t6_tag,
                p69.t6_value AS t6_value,
                p69.t7_tag AS t7_tag,
                p69.t7_value AS t7_value,
                p69.t8_tag AS t8_tag,
                p69.t8_value AS t8_value,
                p69.t9_tag AS t9_tag,
                p69.t9_value AS t9_value,
                p70.t0_tag AS t10_tag,
                p70.t0_value AS t10_value,
                p70.t1_tag AS t11_tag,
                p70.t1_value AS t11_value
              FROM
                (
                  SELECT
                    fused_71.t0_tag AS t0_tag,
                    fused_71.t0_value AS t0_value,
                    fused_71.t1_tag AS t1_tag,
                    fused_71.t1_value AS t1_value,
                    fused_71.t2_tag AS t2_tag,
                    fused_71.t2_value AS t2_value,
                    fused_71.t3_tag AS t3_tag,
                    fused_71.t3_value AS t3_value,
                    fused_71.t4_tag AS t4_tag,
                    fused_71.t4_value AS t4_value,
                    fused_71.t5_tag AS t5_tag,
                    fused_71.t5_value AS t5_value,
                    fused_71.t6_tag AS t6_tag,
                    fused_71.t6_value AS t6_value,
                    fused_71.t7_tag AS t7_tag,
                    fused_71.t7_value AS t7_value,
                    fused_71.t8_tag AS t8_tag,
                    fused_71.t8_value AS t8_value,
                    fused_71.t7_tag AS t9_tag,
                    fused_71.t7_value AS t9_value
                  FROM
                    (
                      SELECT
                        p72.t0_tag AS t0_tag,
                        p72.t0_value AS t0_value,
                        p72.t1_tag AS t1_tag,
                        p72.t1_value AS t1_value,
                        p72.t2_tag AS t2_tag,
                        p72.t2_value AS t2_value,
                        p72.t3_tag AS t3_tag,
                        p72.t3_value AS t3_value,
                        p72.t4_tag AS t4_tag,
                        p72.t4_value AS t4_value,
                        p72.t5_tag AS t5_tag,
                        p72.t5_value AS t5_value,
                        p72.t6_tag AS t6_tag,
                        p72.t6_value AS t6_value,
                        p73.t0_tag AS t7_tag,
                        p73.t0_value AS t7_value,
                        p73.t1_tag AS t8_tag,
                        p73.t1_value AS t8_value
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
                            p74.t6_value AS t6_value
                          FROM
                            (
                              SELECT
                                p75.t0_tag AS t0_tag,
                                p75.t0_value AS t0_value,
                                p75.t1_tag AS t1_tag,
                                p75.t1_value AS t1_value,
                                p75.t2_tag AS t2_tag,
                                p75.t2_value AS t2_value,
                                p75.t3_tag AS t3_tag,
                                p75.t3_value AS t3_value,
                                p75.t4_tag AS t4_tag,
                                p75.t4_value AS t4_value,
                                p75.t5_tag AS t5_tag,
                                p75.t5_value AS t5_value,
                                p76.t0_tag AS t6_tag,
                                p76.t0_value AS t6_value
                              FROM
                                (
                                  SELECT
                                    fused_77.t0_tag AS t0_tag,
                                    fused_77.t0_value AS t0_value,
                                    fused_77.t1_tag AS t1_tag,
                                    fused_77.t1_value AS t1_value,
                                    fused_77.t2_tag AS t2_tag,
                                    fused_77.t2_value AS t2_value,
                                    fused_77.t0_tag AS t3_tag,
                                    fused_77.t0_value AS t3_value,
                                    fused_77.t1_tag AS t4_tag,
                                    fused_77.t1_value AS t4_value,
                                    fused_77.t2_tag AS t5_tag,
                                    fused_77.t2_value AS t5_value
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
                                        pg_def_78 AS d
                                    ) AS fused_77
                                ) AS p75
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_53 AS d
                                ) AS p76
                            ) AS p74
                          WHERE
                            p74.t4_tag = p74.t6_tag
                            AND p74.t4_value = p74.t6_value
                        ) AS p72
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value
                          FROM
                            pg_def_79 AS d
                        ) AS p73
                    ) AS fused_71
                  WHERE
                    fused_71.t5_tag = fused_71.t8_tag
                    AND fused_71.t5_value = fused_71.t8_value
                ) AS p69
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_80 AS d
                ) AS p70
            ) AS fused_68
          WHERE
            fused_68.t9_tag = fused_68.t11_tag
            AND fused_68.t9_value = fused_68.t11_value
        )
        UNION ALL
        (
          SELECT
            fused_82.t7_tag AS t0_tag,
            fused_82.t7_value AS t0_value,
            'string'::text AS t1_tag,
            'editor'::text COLLATE "C" AS t1_value,
            fused_82.t2_tag AS t2_tag,
            fused_82.t2_value AS t2_value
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
                p83.t4_tag AS t4_tag,
                p83.t4_value AS t4_value,
                p83.t5_tag AS t5_tag,
                p83.t5_value AS t5_value,
                p83.t6_tag AS t6_tag,
                p83.t6_value AS t6_value,
                p83.t7_tag AS t7_tag,
                p83.t7_value AS t7_value,
                p83.t8_tag AS t8_tag,
                p83.t8_value AS t8_value,
                p84.t0_tag AS t9_tag,
                p84.t0_value AS t9_value
              FROM
                (
                  SELECT
                    fused_85.t0_tag AS t0_tag,
                    fused_85.t0_value AS t0_value,
                    fused_85.t1_tag AS t1_tag,
                    fused_85.t1_value AS t1_value,
                    fused_85.t2_tag AS t2_tag,
                    fused_85.t2_value AS t2_value,
                    fused_85.t3_tag AS t3_tag,
                    fused_85.t3_value AS t3_value,
                    fused_85.t4_tag AS t4_tag,
                    fused_85.t4_value AS t4_value,
                    fused_85.t5_tag AS t5_tag,
                    fused_85.t5_value AS t5_value,
                    fused_85.t6_tag AS t6_tag,
                    fused_85.t6_value AS t6_value,
                    fused_85.t4_tag AS t7_tag,
                    fused_85.t4_value AS t7_value,
                    fused_85.t5_tag AS t8_tag,
                    fused_85.t5_value AS t8_value
                  FROM
                    (
                      SELECT
                        p86.t0_tag AS t0_tag,
                        p86.t0_value AS t0_value,
                        p86.t1_tag AS t1_tag,
                        p86.t1_value AS t1_value,
                        p86.t2_tag AS t2_tag,
                        p86.t2_value AS t2_value,
                        p86.t3_tag AS t3_tag,
                        p86.t3_value AS t3_value,
                        p87.t0_tag AS t4_tag,
                        p87.t0_value AS t4_value,
                        p87.t1_tag AS t5_tag,
                        p87.t1_value AS t5_value,
                        p87.t2_tag AS t6_tag,
                        p87.t2_value AS t6_value
                      FROM
                        (
                          SELECT
                            fused_88.t0_tag AS t0_tag,
                            fused_88.t0_value AS t0_value,
                            fused_88.t1_tag AS t1_tag,
                            fused_88.t1_value AS t1_value,
                            fused_88.t0_tag AS t2_tag,
                            fused_88.t0_value AS t2_value,
                            fused_88.t1_tag AS t3_tag,
                            fused_88.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_89 AS d
                            ) AS fused_88
                        ) AS p86
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_65 AS d
                        ) AS p87
                    ) AS fused_85
                  WHERE
                    fused_85.t3_tag = fused_85.t6_tag
                    AND fused_85.t3_value = fused_85.t6_value
                ) AS p83
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_90 AS d
                ) AS p84
            ) AS fused_82
          WHERE
            fused_82.t8_tag = fused_82.t9_tag
            AND fused_82.t8_value = fused_82.t9_value
        )
        UNION ALL
        (
          SELECT
            fused_91.t7_tag AS t0_tag,
            fused_91.t7_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_91.t2_tag AS t2_tag,
            fused_91.t2_value AS t2_value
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
                p92.t7_value AS t7_value,
                p92.t8_tag AS t8_tag,
                p92.t8_value AS t8_value,
                p93.t0_tag AS t9_tag,
                p93.t0_value AS t9_value
              FROM
                (
                  SELECT
                    fused_94.t0_tag AS t0_tag,
                    fused_94.t0_value AS t0_value,
                    fused_94.t1_tag AS t1_tag,
                    fused_94.t1_value AS t1_value,
                    fused_94.t2_tag AS t2_tag,
                    fused_94.t2_value AS t2_value,
                    fused_94.t3_tag AS t3_tag,
                    fused_94.t3_value AS t3_value,
                    fused_94.t4_tag AS t4_tag,
                    fused_94.t4_value AS t4_value,
                    fused_94.t5_tag AS t5_tag,
                    fused_94.t5_value AS t5_value,
                    fused_94.t6_tag AS t6_tag,
                    fused_94.t6_value AS t6_value,
                    fused_94.t4_tag AS t7_tag,
                    fused_94.t4_value AS t7_value,
                    fused_94.t5_tag AS t8_tag,
                    fused_94.t5_value AS t8_value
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
                        p96.t0_tag AS t4_tag,
                        p96.t0_value AS t4_value,
                        p96.t1_tag AS t5_tag,
                        p96.t1_value AS t5_value,
                        p96.t2_tag AS t6_tag,
                        p96.t2_value AS t6_value
                      FROM
                        (
                          SELECT
                            fused_97.t0_tag AS t0_tag,
                            fused_97.t0_value AS t0_value,
                            fused_97.t1_tag AS t1_tag,
                            fused_97.t1_value AS t1_value,
                            fused_97.t0_tag AS t2_tag,
                            fused_97.t0_value AS t2_value,
                            fused_97.t1_tag AS t3_tag,
                            fused_97.t1_value AS t3_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_89 AS d
                            ) AS fused_97
                        ) AS p95
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_65 AS d
                        ) AS p96
                    ) AS fused_94
                  WHERE
                    fused_94.t3_tag = fused_94.t6_tag
                    AND fused_94.t3_value = fused_94.t6_value
                ) AS p92
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_67 AS d
                ) AS p93
            ) AS fused_91
          WHERE
            fused_91.t8_tag = fused_91.t9_tag
            AND fused_91.t8_value = fused_91.t9_value
        )
        UNION ALL
        (
          SELECT
            fused_98.t1_tag AS t0_tag,
            fused_98.t1_value AS t0_value,
            'string'::text AS t1_tag,
            'editor'::text COLLATE "C" AS t1_value,
            fused_98.t0_tag AS t2_tag,
            fused_98.t0_value AS t2_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value,
                d.t1_tag AS t1_tag,
                d.t1_value AS t1_value
              FROM
                pg_def_99 AS d
            ) AS fused_98
        )
        UNION ALL
        (
          SELECT
            fused_101.t1_tag AS t0_tag,
            fused_101.t1_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_101.t0_tag AS t2_tag,
            fused_101.t0_value AS t2_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value,
                d.t1_tag AS t1_tag,
                d.t1_value AS t1_value
              FROM
                pg_def_102 AS d
            ) AS fused_101
        )
        UNION ALL
        (
          SELECT
            fused_104.t6_tag AS t0_tag,
            fused_104.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'viewer'::text COLLATE "C" AS t1_value,
            fused_104.t5_tag AS t2_tag,
            fused_104.t5_value AS t2_value
          FROM
            (
              SELECT
                p105.t0_tag AS t0_tag,
                p105.t0_value AS t0_value,
                p105.t1_tag AS t1_tag,
                p105.t1_value AS t1_value,
                p105.t2_tag AS t2_tag,
                p105.t2_value AS t2_value,
                p105.t3_tag AS t3_tag,
                p105.t3_value AS t3_value,
                p105.t4_tag AS t4_tag,
                p105.t4_value AS t4_value,
                p105.t5_tag AS t5_tag,
                p105.t5_value AS t5_value,
                p106.t0_tag AS t6_tag,
                p106.t0_value AS t6_value,
                p106.t1_tag AS t7_tag,
                p106.t1_value AS t7_value
              FROM
                (
                  SELECT
                    fused_107.t0_tag AS t0_tag,
                    fused_107.t0_value AS t0_value,
                    fused_107.t1_tag AS t1_tag,
                    fused_107.t1_value AS t1_value,
                    fused_107.t2_tag AS t2_tag,
                    fused_107.t2_value AS t2_value,
                    fused_107.t3_tag AS t3_tag,
                    fused_107.t3_value AS t3_value,
                    fused_107.t4_tag AS t4_tag,
                    fused_107.t4_value AS t4_value,
                    fused_107.t2_tag AS t5_tag,
                    fused_107.t2_value AS t5_value
                  FROM
                    (
                      SELECT
                        p108.t0_tag AS t0_tag,
                        p108.t0_value AS t0_value,
                        p108.t1_tag AS t1_tag,
                        p108.t1_value AS t1_value,
                        p109.t0_tag AS t2_tag,
                        p109.t0_value AS t2_value,
                        p109.t1_tag AS t3_tag,
                        p109.t1_value AS t3_value,
                        p109.t2_tag AS t4_tag,
                        p109.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p110.t0_tag AS t0_tag,
                            p110.t0_value AS t0_value,
                            p110.t0_tag AS t1_tag,
                            p110.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_24 AS d
                            ) AS p110
                        ) AS p108
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_111 AS d
                        ) AS p109
                    ) AS fused_107
                  WHERE
                    fused_107.t3_tag = 'string'::text
                    AND fused_107.t3_value = 'org_files'::text
                    AND fused_107.t1_tag = fused_107.t4_tag
                    AND fused_107.t1_value = fused_107.t4_value
                ) AS p105
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_114 AS d
                ) AS p106
            ) AS fused_104
          WHERE
            fused_104.t1_tag = fused_104.t7_tag
            AND fused_104.t1_value = fused_104.t7_value
            AND fused_104.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_128.t6_tag AS t0_tag,
            fused_128.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'editor'::text COLLATE "C" AS t1_value,
            fused_128.t5_tag AS t2_tag,
            fused_128.t5_value AS t2_value
          FROM
            (
              SELECT
                p129.t0_tag AS t0_tag,
                p129.t0_value AS t0_value,
                p129.t1_tag AS t1_tag,
                p129.t1_value AS t1_value,
                p129.t2_tag AS t2_tag,
                p129.t2_value AS t2_value,
                p129.t3_tag AS t3_tag,
                p129.t3_value AS t3_value,
                p129.t4_tag AS t4_tag,
                p129.t4_value AS t4_value,
                p129.t5_tag AS t5_tag,
                p129.t5_value AS t5_value,
                p130.t0_tag AS t6_tag,
                p130.t0_value AS t6_value,
                p130.t1_tag AS t7_tag,
                p130.t1_value AS t7_value
              FROM
                (
                  SELECT
                    fused_131.t0_tag AS t0_tag,
                    fused_131.t0_value AS t0_value,
                    fused_131.t1_tag AS t1_tag,
                    fused_131.t1_value AS t1_value,
                    fused_131.t2_tag AS t2_tag,
                    fused_131.t2_value AS t2_value,
                    fused_131.t3_tag AS t3_tag,
                    fused_131.t3_value AS t3_value,
                    fused_131.t4_tag AS t4_tag,
                    fused_131.t4_value AS t4_value,
                    fused_131.t2_tag AS t5_tag,
                    fused_131.t2_value AS t5_value
                  FROM
                    (
                      SELECT
                        p132.t0_tag AS t0_tag,
                        p132.t0_value AS t0_value,
                        p132.t1_tag AS t1_tag,
                        p132.t1_value AS t1_value,
                        p133.t0_tag AS t2_tag,
                        p133.t0_value AS t2_value,
                        p133.t1_tag AS t3_tag,
                        p133.t1_value AS t3_value,
                        p133.t2_tag AS t4_tag,
                        p133.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p134.t0_tag AS t0_tag,
                            p134.t0_value AS t0_value,
                            p134.t0_tag AS t1_tag,
                            p134.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_24 AS d
                            ) AS p134
                        ) AS p132
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_111 AS d
                        ) AS p133
                    ) AS fused_131
                  WHERE
                    fused_131.t3_tag = 'string'::text
                    AND fused_131.t3_value = 'shared_templates'::text
                    AND fused_131.t1_tag = fused_131.t4_tag
                    AND fused_131.t1_value = fused_131.t4_value
                ) AS p129
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_114 AS d
                ) AS p130
            ) AS fused_128
          WHERE
            fused_128.t1_tag = fused_128.t7_tag
            AND fused_128.t1_value = fused_128.t7_value
            AND fused_128.t1_tag = 'identity:Organization'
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
                                        pg_def_24 AS d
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
                                    pg_def_111 AS d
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
                            pg_def_145 AS d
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
                    pg_def_114 AS d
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
            fused_146.t6_tag AS t0_tag,
            fused_146.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_146.t5_tag AS t2_tag,
            fused_146.t5_value AS t2_value
          FROM
            (
              SELECT
                p147.t0_tag AS t0_tag,
                p147.t0_value AS t0_value,
                p147.t1_tag AS t1_tag,
                p147.t1_value AS t1_value,
                p147.t2_tag AS t2_tag,
                p147.t2_value AS t2_value,
                p147.t3_tag AS t3_tag,
                p147.t3_value AS t3_value,
                p147.t4_tag AS t4_tag,
                p147.t4_value AS t4_value,
                p147.t5_tag AS t5_tag,
                p147.t5_value AS t5_value,
                p148.t0_tag AS t6_tag,
                p148.t0_value AS t6_value,
                p148.t1_tag AS t7_tag,
                p148.t1_value AS t7_value
              FROM
                (
                  SELECT
                    fused_149.t0_tag AS t0_tag,
                    fused_149.t0_value AS t0_value,
                    fused_149.t1_tag AS t1_tag,
                    fused_149.t1_value AS t1_value,
                    fused_149.t2_tag AS t2_tag,
                    fused_149.t2_value AS t2_value,
                    fused_149.t3_tag AS t3_tag,
                    fused_149.t3_value AS t3_value,
                    fused_149.t4_tag AS t4_tag,
                    fused_149.t4_value AS t4_value,
                    fused_149.t2_tag AS t5_tag,
                    fused_149.t2_value AS t5_value
                  FROM
                    (
                      SELECT
                        p150.t0_tag AS t0_tag,
                        p150.t0_value AS t0_value,
                        p150.t1_tag AS t1_tag,
                        p150.t1_value AS t1_value,
                        p151.t0_tag AS t2_tag,
                        p151.t0_value AS t2_value,
                        p151.t1_tag AS t3_tag,
                        p151.t1_value AS t3_value,
                        p151.t2_tag AS t4_tag,
                        p151.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p152.t0_tag AS t0_tag,
                            p152.t0_value AS t0_value,
                            p152.t0_tag AS t1_tag,
                            p152.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_24 AS d
                            ) AS p152
                        ) AS p150
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_111 AS d
                        ) AS p151
                    ) AS fused_149
                  WHERE
                    fused_149.t3_tag = 'string'::text
                    AND fused_149.t3_value = 'workspaces'::text
                    AND fused_149.t1_tag = fused_149.t4_tag
                    AND fused_149.t1_value = fused_149.t4_value
                ) AS p147
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_153 AS d
                ) AS p148
            ) AS fused_146
          WHERE
            fused_146.t1_tag = fused_146.t7_tag
            AND fused_146.t1_value = fused_146.t7_value
            AND fused_146.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_159.t5_tag AS t0_tag,
            fused_159.t5_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_159.t4_tag AS t2_tag,
            fused_159.t4_value AS t2_value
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
                p161.t0_tag AS t5_tag,
                p161.t0_value AS t5_value,
                p161.t1_tag AS t6_tag,
                p161.t1_value AS t6_value
              FROM
                (
                  SELECT
                    fused_162.t0_tag AS t0_tag,
                    fused_162.t0_value AS t0_value,
                    fused_162.t1_tag AS t1_tag,
                    fused_162.t1_value AS t1_value,
                    fused_162.t2_tag AS t2_tag,
                    fused_162.t2_value AS t2_value,
                    fused_162.t3_tag AS t3_tag,
                    fused_162.t3_value AS t3_value,
                    fused_162.t2_tag AS t4_tag,
                    fused_162.t2_value AS t4_value
                  FROM
                    (
                      SELECT
                        p163.t0_tag AS t0_tag,
                        p163.t0_value AS t0_value,
                        p163.t1_tag AS t1_tag,
                        p163.t1_value AS t1_value,
                        p164.t0_tag AS t2_tag,
                        p164.t0_value AS t2_value,
                        p164.t1_tag AS t3_tag,
                        p164.t1_value AS t3_value
                      FROM
                        (
                          SELECT
                            p165.t0_tag AS t0_tag,
                            p165.t0_value AS t0_value,
                            p165.t0_tag AS t1_tag,
                            p165.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_24 AS d
                            ) AS p165
                        ) AS p163
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value
                          FROM
                            pg_def_166 AS d
                        ) AS p164
                    ) AS fused_162
                  WHERE
                    fused_162.t1_tag = fused_162.t3_tag
                    AND fused_162.t1_value = fused_162.t3_value
                ) AS p160
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_114 AS d
                ) AS p161
            ) AS fused_159
          WHERE
            fused_159.t1_tag = fused_159.t6_tag
            AND fused_159.t1_value = fused_159.t6_value
            AND fused_159.t1_tag = 'identity:Organization'
        )
      ) AS p46
    WHERE
      p46.t0_tag = 'identity:User'::text
      AND p46.t0_value = $2::uuid
  ),
  pg_def_169 AS (
    SELECT
      p170.t0_tag AS t0_tag,
      p170.t0_value AS t0_value,
      p170.t1_tag AS t1_tag,
      p170.t1_value AS t1_value
    FROM
      (
        SELECT
          p171.t0_tag AS t0_tag,
          p171.t0_value AS t0_value,
          p171.t1_tag AS t1_tag,
          p171.t1_value AS t1_value
        FROM
          (
            SELECT
              'string'::text AS t0_tag,
              'editor'::text COLLATE "C" AS t0_value,
              'string'::text AS t1_tag,
              'edit'::text COLLATE "C" AS t1_value
            FROM
              (
                SELECT
                  1 AS unit
              ) AS p172
          ) AS p171
      ) AS p170
    WHERE
      p170.t1_tag = 'string'::text
      AND p170.t1_value = $4::text
  ),
  pg_def_31 AS (
    SELECT
      p32.t0_tag AS t0_tag,
      p32.t0_value AS t0_value,
      p32.t1_tag AS t1_tag,
      p32.t1_value AS t1_value,
      p32.t2_tag AS t2_tag,
      p32.t2_value AS t2_value
    FROM
      (
        SELECT
          p33.t0_tag AS t0_tag,
          p33.t0_value AS t0_value,
          p33.t1_tag AS t1_tag,
          p33.t1_value AS t1_value,
          p33.t2_tag AS t2_tag,
          p33.t2_value AS t2_value
        FROM
          (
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
                                      pg_def_45 AS d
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
                              pg_def_169 AS d
                          ) AS p38
                      ) AS fused_36
                    WHERE
                      fused_36.t8_tag = fused_36.t9_tag
                      AND fused_36.t8_value = fused_36.t9_value
                      AND fused_36.t7_tag = 'identity:User'
                      AND fused_36.t10_tag = 'string'
                      AND fused_36.t2_tag = 'identity:Item'
                  ) AS p35
              ) AS p34
            WHERE
              p34.t0_tag = 'identity:User'::text
              AND p34.t0_value = $2::uuid
          ) AS p33
        WHERE
          p33.t1_tag = 'string'::text
          AND p33.t1_value = $4::text
      ) AS p32
    WHERE
      p32.t2_tag = 'identity:Item'::text
      AND p32.t2_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
  ),
  pg_def_9 AS (
    SELECT
      p10.t0_tag AS t0_tag,
      p10.t0_value AS t0_value,
      p10.t1_tag AS t1_tag,
      p10.t1_value AS t1_value,
      p10.t2_tag AS t2_tag,
      p10.t2_value AS t2_value
    FROM
      (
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
                      fused_14.t3_tag AS t0_tag,
                      fused_14.t3_value AS t0_value,
                      fused_14.t8_tag AS t1_tag,
                      fused_14.t8_value AS t1_value,
                      fused_14.t6_tag AS t2_tag,
                      fused_14.t6_value AS t2_value
                    FROM
                      (
                        SELECT
                          p15.t0_tag AS t0_tag,
                          p15.t0_value AS t0_value,
                          p15.t1_tag AS t1_tag,
                          p15.t1_value AS t1_value,
                          p15.t2_tag AS t2_tag,
                          p15.t2_value AS t2_value,
                          p15.t3_tag AS t3_tag,
                          p15.t3_value AS t3_value,
                          p15.t4_tag AS t4_tag,
                          p15.t4_value AS t4_value,
                          p15.t5_tag AS t5_tag,
                          p15.t5_value AS t5_value,
                          p15.t6_tag AS t6_tag,
                          p15.t6_value AS t6_value,
                          p16.t0_tag AS t7_tag,
                          p16.t0_value AS t7_value,
                          p16.t1_tag AS t8_tag,
                          p16.t1_value AS t8_value,
                          p16.t2_tag AS t9_tag,
                          p16.t2_value AS t9_value
                        FROM
                          (
                            SELECT
                              fused_17.t0_tag AS t0_tag,
                              fused_17.t0_value AS t0_value,
                              fused_17.t1_tag AS t1_tag,
                              fused_17.t1_value AS t1_value,
                              fused_17.t2_tag AS t2_tag,
                              fused_17.t2_value AS t2_value,
                              fused_17.t3_tag AS t3_tag,
                              fused_17.t3_value AS t3_value,
                              fused_17.t4_tag AS t4_tag,
                              fused_17.t4_value AS t4_value,
                              fused_17.t5_tag AS t5_tag,
                              fused_17.t5_value AS t5_value,
                              fused_17.t4_tag AS t6_tag,
                              fused_17.t4_value AS t6_value
                            FROM
                              (
                                SELECT
                                  p18.t0_tag AS t0_tag,
                                  p18.t0_value AS t0_value,
                                  p18.t1_tag AS t1_tag,
                                  p18.t1_value AS t1_value,
                                  p18.t2_tag AS t2_tag,
                                  p18.t2_value AS t2_value,
                                  p18.t3_tag AS t3_tag,
                                  p18.t3_value AS t3_value,
                                  p19.t0_tag AS t4_tag,
                                  p19.t0_value AS t4_value,
                                  p19.t1_tag AS t5_tag,
                                  p19.t1_value AS t5_value
                                FROM
                                  (
                                    SELECT
                                      p20.t0_tag AS t0_tag,
                                      p20.t0_value AS t0_value,
                                      p20.t1_tag AS t1_tag,
                                      p20.t1_value AS t1_value,
                                      p20.t2_tag AS t2_tag,
                                      p20.t2_value AS t2_value,
                                      p20.t2_tag AS t3_tag,
                                      p20.t2_value AS t3_value
                                    FROM
                                      (
                                        SELECT
                                          p21.t0_tag AS t0_tag,
                                          p21.t0_value AS t0_value,
                                          p21.t1_tag AS t1_tag,
                                          p21.t1_value AS t1_value,
                                          p22.t0_tag AS t2_tag,
                                          p22.t0_value AS t2_value
                                        FROM
                                          (
                                            SELECT
                                              p23.t0_tag AS t0_tag,
                                              p23.t0_value AS t0_value,
                                              p23.t0_tag AS t1_tag,
                                              p23.t0_value AS t1_value
                                            FROM
                                              (
                                                SELECT
                                                  d.t0_tag AS t0_tag,
                                                  d.t0_value AS t0_value
                                                FROM
                                                  pg_def_24 AS d
                                              ) AS p23
                                          ) AS p21
                                          CROSS JOIN LATERAL (
                                            SELECT
                                              d.t0_tag AS t0_tag,
                                              d.t0_value AS t0_value
                                            FROM
                                              pg_def_25 AS d
                                          ) AS p22
                                      ) AS p20
                                  ) AS p18
                                  CROSS JOIN LATERAL (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value,
                                      d.t1_tag AS t1_tag,
                                      d.t1_value AS t1_value
                                    FROM
                                      pg_def_27 AS d
                                  ) AS p19
                              ) AS fused_17
                            WHERE
                              fused_17.t1_tag = fused_17.t5_tag
                              AND fused_17.t1_value = fused_17.t5_value
                          ) AS p15
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value,
                              d.t2_tag AS t2_tag,
                              d.t2_value AS t2_value
                            FROM
                              pg_def_31 AS d
                          ) AS p16
                      ) AS fused_14
                    WHERE
                      fused_14.t3_tag = fused_14.t7_tag
                      AND fused_14.t3_value = fused_14.t7_value
                      AND fused_14.t6_tag = fused_14.t9_tag
                      AND fused_14.t6_value = fused_14.t9_value
                      AND fused_14.t1_tag = 'identity:Organization'
                  ) AS p13
              ) AS p12
            WHERE
              p12.t0_tag = 'identity:User'::text
              AND p12.t0_value = $2::uuid
          ) AS p11
        WHERE
          p11.t1_tag = 'string'::text
          AND p11.t1_value = $4::text
      ) AS p10
    WHERE
      p10.t2_tag = 'identity:Item'::text
      AND p10.t2_value = (
        CASE
          WHEN $3::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $3::text::uuid
        END
      )
  ),
  pg_def_185 AS (
    SELECT
      p186.t0_tag AS t0_tag,
      p186.t0_value AS t0_value
    FROM
      (
        SELECT
          'identity:User'::text AS t0_tag,
          s."user_id" AS t0_value
        FROM
          "public"."suspended_users" AS s
        WHERE
          s."user_id" IS NOT NULL
      ) AS p186
    WHERE
      p186.t0_tag = 'identity:User'::text
      AND p186.t0_value = $2::uuid
  ),
  pg_def_179 AS (
    SELECT
      p180.t0_tag AS t0_tag,
      p180.t0_value AS t0_value,
      p180.t1_tag AS t1_tag,
      p180.t1_value AS t1_value,
      p180.t2_tag AS t2_tag,
      p180.t2_value AS t2_value
    FROM
      (
        SELECT
          p181.t0_tag AS t0_tag,
          p181.t0_value AS t0_value,
          p181.t1_tag AS t1_tag,
          p181.t1_value AS t1_value,
          p181.t2_tag AS t2_tag,
          p181.t2_value AS t2_value
        FROM
          (
            SELECT
              p182.t0_tag AS t0_tag,
              p182.t0_value AS t0_value,
              p182.t1_tag AS t1_tag,
              p182.t1_value AS t1_value,
              p182.t2_tag AS t2_tag,
              p182.t2_value AS t2_value
            FROM
              (
                SELECT
                  p183.t0_tag AS t0_tag,
                  p183.t0_value AS t0_value,
                  p183.t1_tag AS t1_tag,
                  p183.t1_value AS t1_value,
                  p183.t2_tag AS t2_tag,
                  p183.t2_value AS t2_value
                FROM
                  (
                    SELECT
                      fused_184.t0_tag AS t0_tag,
                      fused_184.t0_value AS t0_value,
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
                          pg_def_185 AS d
                      ) AS fused_184
                    WHERE
                      fused_184.t0_tag = 'identity:User'
                  ) AS p183
              ) AS p182
            WHERE
              p182.t0_tag = 'identity:User'::text
              AND p182.t0_value = $2::uuid
          ) AS p181
        WHERE
          p181.t1_tag = 'string'::text
          AND p181.t1_value = $4::text
      ) AS p180
    WHERE
      p180.t2_tag = 'identity:Item'::text
      AND p180.t2_value = $3::text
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
                      p6.t3_tag AS t0_tag,
                      p6.t3_value AS t0_value,
                      p6.t4_tag AS t1_tag,
                      p6.t4_value AS t1_value,
                      p6.t5_tag AS t2_tag,
                      p6.t5_value AS t2_value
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
                          p7.t5_value AS t5_value
                        FROM
                          (
                            SELECT
                              fused_8.t0_tag AS t0_tag,
                              fused_8.t0_value AS t0_value,
                              fused_8.t1_tag AS t1_tag,
                              fused_8.t1_value AS t1_value,
                              fused_8.t2_tag AS t2_tag,
                              fused_8.t2_value AS t2_value,
                              fused_8.t0_tag AS t3_tag,
                              fused_8.t0_value AS t3_value,
                              fused_8.t1_tag AS t4_tag,
                              fused_8.t1_value AS t4_value,
                              fused_8.t2_tag AS t5_tag,
                              fused_8.t2_value AS t5_value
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
                                  pg_def_9 AS d
                              ) AS fused_8
                          ) AS p7
                        WHERE
                          NOT EXISTS (
                            SELECT
                              p173.t0_tag AS t0_tag,
                              p173.t0_value AS t0_value,
                              p173.t1_tag AS t1_tag,
                              p173.t1_value AS t1_value,
                              p173.t2_tag AS t2_tag,
                              p173.t2_value AS t2_value,
                              p173.t3_tag AS t3_tag,
                              p173.t3_value AS t3_value,
                              p173.t4_tag AS t4_tag,
                              p173.t4_value AS t4_value,
                              p173.t5_tag AS t5_tag,
                              p173.t5_value AS t5_value
                            FROM
                              (
                                SELECT
                                  p174.t0_tag AS t0_tag,
                                  p174.t0_value AS t0_value,
                                  p174.t1_tag AS t1_tag,
                                  p174.t1_value AS t1_value,
                                  p174.t2_tag AS t2_tag,
                                  p174.t2_value AS t2_value,
                                  p174.t3_tag AS t3_tag,
                                  p174.t3_value AS t3_value,
                                  p174.t4_tag AS t4_tag,
                                  p174.t4_value AS t4_value,
                                  p174.t5_tag AS t5_tag,
                                  p174.t5_value AS t5_value
                                FROM
                                  (
                                    SELECT
                                      p175.t0_tag AS t0_tag,
                                      p175.t0_value AS t0_value,
                                      p175.t1_tag AS t1_tag,
                                      p175.t1_value AS t1_value,
                                      p175.t2_tag AS t2_tag,
                                      p175.t2_value AS t2_value,
                                      p175.t3_tag AS t3_tag,
                                      p175.t3_value AS t3_value,
                                      p175.t4_tag AS t4_tag,
                                      p175.t4_value AS t4_value,
                                      p175.t5_tag AS t5_tag,
                                      p175.t5_value AS t5_value
                                    FROM
                                      (
                                        SELECT
                                          p176.t0_tag AS t0_tag,
                                          p176.t0_value AS t0_value,
                                          p176.t1_tag AS t1_tag,
                                          p176.t1_value AS t1_value,
                                          p176.t2_tag AS t2_tag,
                                          p176.t2_value AS t2_value,
                                          p177.t0_tag AS t3_tag,
                                          p177.t0_value AS t3_value,
                                          p177.t1_tag AS t4_tag,
                                          p177.t1_value AS t4_value,
                                          p177.t2_tag AS t5_tag,
                                          p177.t2_value AS t5_value
                                        FROM
                                          (
                                            SELECT
                                              p7.t3_tag AS t0_tag,
                                              p7.t3_value AS t0_value,
                                              p7.t4_tag AS t1_tag,
                                              p7.t4_value AS t1_value,
                                              p7.t5_tag AS t2_tag,
                                              p7.t5_value AS t2_value
                                            FROM
                                              (
                                                SELECT
                                                  1 AS unit
                                              ) AS p178
                                          ) AS p176
                                          CROSS JOIN LATERAL (
                                            SELECT
                                              d.t0_tag AS t0_tag,
                                              d.t0_value AS t0_value,
                                              d.t1_tag AS t1_tag,
                                              d.t1_value AS t1_value,
                                              d.t2_tag AS t2_tag,
                                              d.t2_value AS t2_value
                                            FROM
                                              pg_def_179 AS d
                                          ) AS p177
                                      ) AS p175
                                    WHERE
                                      p175.t0_tag = p175.t3_tag
                                      AND p175.t0_value = p175.t3_value
                                  ) AS p174
                                WHERE
                                  p174.t1_tag = p174.t4_tag
                                  AND p174.t1_value = p174.t4_value
                              ) AS p173
                            WHERE
                              p173.t2_tag = p173.t5_tag
                              AND p173.t2_value = (
                                CASE
                                  WHEN p173.t5_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN p173.t5_value::uuid
                                END
                              )
                          )
                      ) AS p6
                  ) AS p5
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
-- Parameters: ["{\"00000000-0000-0000-0000-000000000098\"}","00000000-0000-0000-0000-000000000091","00000000-0000-0000-0000-000000000004","edit"]
