"i"."id" IN (
  WITH RECURSIVE
    pg_def_26 AS (
      SELECT
        p27.t0_tag AS t0_tag,
        p27.t0_value AS t0_value
      FROM
        (
          SELECT
            'identity:Organization'::text AS t0_tag,
            incoming.v0 AS t0_value
          FROM
            unnest($3::uuid[]) AS incoming (v0)
        ) AS p27
      WHERE
        p27.t0_tag = 'identity:Organization'
    ),
    pg_def_28 AS (
      SELECT
        fused_29.t0_tag AS t0_tag,
        fused_29.t0_value AS t0_value
      FROM
        (
          SELECT
            'identity:User'::text AS t0_tag,
            s."user_id" AS t0_value
          FROM
            "public"."active_users" AS s
          WHERE
            s."user_id" IS NOT NULL
        ) AS fused_29
      WHERE
        fused_29.t0_tag = 'identity:User'
        AND fused_29.t0_tag = 'identity:User'::text
        AND fused_29.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_30 AS (
      SELECT
        p31.t0_tag AS t0_tag,
        p31.t0_value AS t0_value,
        p31.t1_tag AS t1_tag,
        p31.t1_value AS t1_value
      FROM
        (
          SELECT
            fused_32.t0_tag AS t0_tag,
            fused_32.t0_value AS t0_value,
            fused_32.t1_tag AS t1_tag,
            fused_32.t1_value AS t1_value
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
            ) AS fused_32
          WHERE
            fused_32.t0_tag = 'identity:Item'
            AND fused_32.t1_tag = 'identity:Organization'
        ) AS p31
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
                pg_def_26 AS d
            ) AS p33
          WHERE
            p33.t0_tag = p31.t1_tag
            AND p33.t0_value = p31.t1_value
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
        p44.t0_tag = 'identity:Item'
    ),
    pg_def_51 AS (
      SELECT
        fused_52.t0_tag AS t0_tag,
        fused_52.t0_value AS t0_value,
        fused_52.t1_tag AS t1_tag,
        fused_52.t1_value AS t1_value,
        fused_52.t2_tag AS t2_tag,
        fused_52.t2_value AS t2_value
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
        ) AS fused_52
      WHERE
        fused_52.t0_tag = 'identity:User'
        AND fused_52.t0_tag = 'identity:User'::text
        AND fused_52.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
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
        fused_66.t0_tag AS t0_tag,
        fused_66.t0_value AS t0_value,
        fused_66.t1_tag AS t1_tag,
        fused_66.t1_value AS t1_value,
        fused_66.t2_tag AS t2_tag,
        fused_66.t2_value AS t2_value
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
        ) AS fused_66
      WHERE
        fused_66.t0_tag = 'identity:User'
        AND fused_66.t0_tag = 'identity:User'::text
        AND fused_66.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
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
        fused_81.t0_tag AS t0_tag,
        fused_81.t0_value AS t0_value,
        fused_81.t1_tag AS t1_tag,
        fused_81.t1_value AS t1_value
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
        ) AS fused_81
      WHERE
        fused_81.t0_tag = 'identity:User'
        AND fused_81.t0_tag = 'identity:User'::text
        AND fused_81.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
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
        fused_100.t0_tag AS t0_tag,
        fused_100.t0_value AS t0_value,
        fused_100.t1_tag AS t1_tag,
        fused_100.t1_value AS t1_value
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
        ) AS fused_100
      WHERE
        fused_100.t1_tag = 'identity:User'
        AND fused_100.t1_tag = 'identity:User'::text
        AND fused_100.t1_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_102 AS (
      SELECT
        fused_103.t0_tag AS t0_tag,
        fused_103.t0_value AS t0_value,
        fused_103.t1_tag AS t1_tag,
        fused_103.t1_value AS t1_value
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
        ) AS fused_103
      WHERE
        fused_103.t1_tag = 'identity:User'
        AND fused_103.t1_tag = 'identity:User'::text
        AND fused_103.t1_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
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
            p113.t0_tag AS t0_tag,
            p113.t0_value AS t0_value,
            p113.t1_tag AS t1_tag,
            p113.t1_value AS t1_value,
            p113.t2_tag AS t2_tag,
            p113.t2_value AS t2_value
          FROM
            (
              SELECT
                fused_114.t0_tag AS t0_tag,
                fused_114.t0_value AS t0_value,
                fused_114.t1_tag AS t1_tag,
                fused_114.t1_value AS t1_value,
                fused_114.t2_tag AS t2_tag,
                fused_114.t2_value AS t2_value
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
                ) AS fused_114
              WHERE
                fused_114.t1_tag = 'string'
                AND fused_114.t2_tag = 'identity:Organization'
                AND fused_114.t1_tag = 'string'::text
                AND fused_114.t1_value = 'org_files'::text
            ) AS p113
          WHERE
            EXISTS (
              SELECT
                p115.t0_tag AS t0_tag,
                p115.t0_value AS t0_value
              FROM
                (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_26 AS d
                ) AS p115
              WHERE
                p115.t0_tag = p113.t2_tag
                AND p115.t0_value = p113.t2_value
            )
        ) AS p112
      WHERE
        p112.t1_tag = 'string'::text
        AND p112.t1_value = 'org_files'::text
    ),
    pg_def_126 AS (
      SELECT
        p127.t0_tag AS t0_tag,
        p127.t0_value AS t0_value,
        p127.t1_tag AS t1_tag,
        p127.t1_value AS t1_value,
        p127.t2_tag AS t2_tag,
        p127.t2_value AS t2_value
      FROM
        (
          SELECT
            p128.t0_tag AS t0_tag,
            p128.t0_value AS t0_value,
            p128.t1_tag AS t1_tag,
            p128.t1_value AS t1_value,
            p128.t2_tag AS t2_tag,
            p128.t2_value AS t2_value
          FROM
            (
              SELECT
                fused_129.t0_tag AS t0_tag,
                fused_129.t0_value AS t0_value,
                fused_129.t1_tag AS t1_tag,
                fused_129.t1_value AS t1_value,
                fused_129.t2_tag AS t2_tag,
                fused_129.t2_value AS t2_value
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
                ) AS fused_129
              WHERE
                fused_129.t0_tag = 'identity:User'
                AND fused_129.t2_tag = 'identity:Organization'
            ) AS p128
          WHERE
            EXISTS (
              SELECT
                p130.t0_tag AS t0_tag,
                p130.t0_value AS t0_value
              FROM
                (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_26 AS d
                ) AS p130
              WHERE
                p130.t0_tag = p128.t2_tag
                AND p130.t0_value = p128.t2_value
            )
        ) AS p127
      WHERE
        p127.t0_tag = 'identity:User'::text
        AND p127.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_131 AS (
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
    pg_def_116 AS (
      SELECT
        p117.t0_tag AS t0_tag,
        p117.t0_value AS t0_value,
        p117.t1_tag AS t1_tag,
        p117.t1_value AS t1_value
      FROM
        (
          SELECT
            p118.t0_tag AS t0_tag,
            p118.t0_value AS t0_value,
            p118.t1_tag AS t1_tag,
            p118.t1_value AS t1_value
          FROM
            (
              SELECT
                p119.t0_tag AS t0_tag,
                p119.t0_value AS t0_value,
                p119.t1_tag AS t1_tag,
                p119.t1_value AS t1_value
              FROM
                (
                  SELECT
                    p120.t0_tag AS t0_tag,
                    p120.t0_value AS t0_value,
                    p120.t1_tag AS t1_tag,
                    p120.t1_value AS t1_value
                  FROM
                    (
                      SELECT
                        p121.t0_tag AS t0_tag,
                        p121.t0_value AS t0_value,
                        p121.t1_tag AS t1_tag,
                        p121.t1_value AS t1_value
                      FROM
                        (
                          SELECT
                            fused_122.t3_tag AS t0_tag,
                            fused_122.t3_value AS t0_value,
                            fused_122.t5_tag AS t1_tag,
                            fused_122.t5_value AS t1_value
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
                                p124.t0_tag AS t6_tag,
                                p124.t0_value AS t6_value
                              FROM
                                (
                                  SELECT
                                    fused_125.t0_tag AS t0_tag,
                                    fused_125.t0_value AS t0_value,
                                    fused_125.t1_tag AS t1_tag,
                                    fused_125.t1_value AS t1_value,
                                    fused_125.t2_tag AS t2_tag,
                                    fused_125.t2_value AS t2_value,
                                    fused_125.t0_tag AS t3_tag,
                                    fused_125.t0_value AS t3_value,
                                    fused_125.t1_tag AS t4_tag,
                                    fused_125.t1_value AS t4_value,
                                    fused_125.t2_tag AS t5_tag,
                                    fused_125.t2_value AS t5_value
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
                                        pg_def_126 AS d
                                    ) AS fused_125
                                ) AS p123
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value
                                  FROM
                                    pg_def_131 AS d
                                ) AS p124
                            ) AS fused_122
                          WHERE
                            fused_122.t4_tag = fused_122.t6_tag
                            AND fused_122.t4_value = fused_122.t6_value
                        ) AS p121
                    ) AS p120
                  WHERE
                    p120.t0_tag = 'identity:User'
                ) AS p119
              WHERE
                p119.t1_tag = 'identity:Organization'
            ) AS p118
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
                    pg_def_26 AS d
                ) AS p132
              WHERE
                p132.t0_tag = p118.t1_tag
                AND p132.t0_value = p118.t1_value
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
    pg_def_140 AS (
      SELECT
        p141.t0_tag AS t0_tag,
        p141.t0_value AS t0_value,
        p141.t1_tag AS t1_tag,
        p141.t1_value AS t1_value,
        p141.t2_tag AS t2_tag,
        p141.t2_value AS t2_value
      FROM
        (
          SELECT
            p142.t0_tag AS t0_tag,
            p142.t0_value AS t0_value,
            p142.t1_tag AS t1_tag,
            p142.t1_value AS t1_value,
            p142.t2_tag AS t2_tag,
            p142.t2_value AS t2_value
          FROM
            (
              SELECT
                fused_143.t0_tag AS t0_tag,
                fused_143.t0_value AS t0_value,
                fused_143.t1_tag AS t1_tag,
                fused_143.t1_value AS t1_value,
                fused_143.t2_tag AS t2_tag,
                fused_143.t2_value AS t2_value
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
                ) AS fused_143
              WHERE
                fused_143.t1_tag = 'string'
                AND fused_143.t2_tag = 'identity:Organization'
                AND fused_143.t1_tag = 'string'::text
                AND fused_143.t1_value = 'shared_templates'::text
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
                    pg_def_26 AS d
                ) AS p144
              WHERE
                p144.t0_tag = p142.t2_tag
                AND p144.t0_value = p142.t2_value
            )
        ) AS p141
      WHERE
        p141.t1_tag = 'string'::text
        AND p141.t1_value = 'shared_templates'::text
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
            ) AS p157
          WHERE
            p157.t2_tag = 'identity:Organization'
        ) AS p156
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
                pg_def_26 AS d
            ) AS p158
          WHERE
            p158.t0_tag = p156.t2_tag
            AND p158.t0_value = p156.t2_value
        )
    ),
    pg_def_159 AS (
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
    pg_def_167 AS (
      SELECT
        p168.t0_tag AS t0_tag,
        p168.t0_value AS t0_value,
        p168.t1_tag AS t1_tag,
        p168.t1_value AS t1_value,
        p168.t2_tag AS t2_tag,
        p168.t2_value AS t2_value
      FROM
        (
          SELECT
            p169.t0_tag AS t0_tag,
            p169.t0_value AS t0_value,
            p169.t1_tag AS t1_tag,
            p169.t1_value AS t1_value,
            p169.t2_tag AS t2_tag,
            p169.t2_value AS t2_value
          FROM
            (
              SELECT
                fused_170.t0_tag AS t0_tag,
                fused_170.t0_value AS t0_value,
                fused_170.t1_tag AS t1_tag,
                fused_170.t1_value AS t1_value,
                fused_170.t2_tag AS t2_tag,
                fused_170.t2_value AS t2_value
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
                ) AS fused_170
              WHERE
                fused_170.t1_tag = 'string'
                AND fused_170.t2_tag = 'identity:Organization'
                AND fused_170.t1_tag = 'string'::text
                AND fused_170.t1_value = 'workspaces'::text
            ) AS p169
          WHERE
            EXISTS (
              SELECT
                p171.t0_tag AS t0_tag,
                p171.t0_value AS t0_value
              FROM
                (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_26 AS d
                ) AS p171
              WHERE
                p171.t0_tag = p169.t2_tag
                AND p171.t0_value = p169.t2_value
            )
        ) AS p168
      WHERE
        p168.t1_tag = 'string'::text
        AND p168.t1_value = 'workspaces'::text
    ),
    pg_def_172 AS (
      SELECT
        p173.t0_tag AS t0_tag,
        p173.t0_value AS t0_value,
        p173.t1_tag AS t1_tag,
        p173.t1_value AS t1_value
      FROM
        (
          SELECT
            p174.t0_tag AS t0_tag,
            p174.t0_value AS t0_value,
            p174.t1_tag AS t1_tag,
            p174.t1_value AS t1_value
          FROM
            (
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
                        p177.t0_tag AS t0_tag,
                        p177.t0_value AS t0_value,
                        p177.t1_tag AS t1_tag,
                        p177.t1_value AS t1_value
                      FROM
                        (
                          SELECT
                            fused_178.t0_tag AS t0_tag,
                            fused_178.t0_value AS t0_value,
                            fused_178.t2_tag AS t1_tag,
                            fused_178.t2_value AS t1_value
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
                                pg_def_126 AS d
                            ) AS fused_178
                        ) AS p177
                    ) AS p176
                  WHERE
                    p176.t0_tag = 'identity:User'
                ) AS p175
              WHERE
                p175.t1_tag = 'identity:Organization'
            ) AS p174
          WHERE
            EXISTS (
              SELECT
                p179.t0_tag AS t0_tag,
                p179.t0_value AS t0_value
              FROM
                (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_26 AS d
                ) AS p179
              WHERE
                p179.t0_tag = p174.t1_tag
                AND p179.t0_value = p174.t1_value
            )
        ) AS p173
      WHERE
        p173.t0_tag = 'identity:User'::text
        AND p173.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_187 AS (
      SELECT
        p188.t0_tag AS t0_tag,
        p188.t0_value AS t0_value,
        p188.t1_tag AS t1_tag,
        p188.t1_value AS t1_value
      FROM
        (
          SELECT
            p189.t0_tag AS t0_tag,
            p189.t0_value AS t0_value,
            p189.t1_tag AS t1_tag,
            p189.t1_value AS t1_value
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
            ) AS p189
          WHERE
            p189.t1_tag = 'identity:Organization'
        ) AS p188
      WHERE
        EXISTS (
          SELECT
            p190.t0_tag AS t0_tag,
            p190.t0_value AS t0_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value
              FROM
                pg_def_26 AS d
            ) AS p190
          WHERE
            p190.t0_tag = p188.t1_tag
            AND p190.t0_value = p188.t1_value
        )
    ),
    pg_def_45 AS (
      SELECT
        fused_46.t0_tag AS t0_tag,
        fused_46.t0_value AS t0_value,
        fused_46.t1_tag AS t1_tag,
        fused_46.t1_value AS t1_value,
        fused_46.t2_tag AS t2_tag,
        fused_46.t2_value AS t2_value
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
                                  pg_def_26 AS d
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
                      pg_def_116 AS d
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
              fused_133.t6_tag AS t0_tag,
              fused_133.t6_value AS t0_value,
              'string'::text AS t1_tag,
              'editor'::text COLLATE "C" AS t1_value,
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
                                  pg_def_26 AS d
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
                              pg_def_140 AS d
                          ) AS p138
                      ) AS fused_136
                    WHERE
                      fused_136.t3_tag = 'string'::text
                      AND fused_136.t3_value = 'shared_templates'::text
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
                      pg_def_116 AS d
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
              fused_145.t8_tag AS t0_tag,
              fused_145.t8_value AS t0_value,
              'string'::text AS t1_tag,
              'folder_viewer'::text COLLATE "C" AS t1_value,
              fused_145.t5_tag AS t2_tag,
              fused_145.t5_value AS t2_value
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
                  p146.t5_tag AS t5_tag,
                  p146.t5_value AS t5_value,
                  p146.t6_tag AS t6_tag,
                  p146.t6_value AS t6_value,
                  p146.t7_tag AS t7_tag,
                  p146.t7_value AS t7_value,
                  p147.t0_tag AS t8_tag,
                  p147.t0_value AS t8_value,
                  p147.t1_tag AS t9_tag,
                  p147.t1_value AS t9_value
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
                      p148.t7_value AS t7_value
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
                          p149.t6_tag AS t6_tag,
                          p149.t6_value AS t6_value,
                          p150.t0_tag AS t7_tag,
                          p150.t0_value AS t7_value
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
                              fused_151.t2_value AS t5_value,
                              fused_151.t3_tag AS t6_tag,
                              fused_151.t3_value AS t6_value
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
                                          pg_def_26 AS d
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
                              fused_151.t1_tag = fused_151.t4_tag
                              AND fused_151.t1_value = fused_151.t4_value
                          ) AS p149
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value
                            FROM
                              pg_def_159 AS d
                          ) AS p150
                      ) AS p148
                    WHERE
                      p148.t6_tag = p148.t7_tag
                      AND p148.t6_value = p148.t7_value
                  ) AS p146
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_116 AS d
                  ) AS p147
              ) AS fused_145
            WHERE
              fused_145.t1_tag = fused_145.t9_tag
              AND fused_145.t1_value = fused_145.t9_value
              AND fused_145.t1_tag = 'identity:Organization'
          )
          UNION ALL
          (
            SELECT
              fused_160.t6_tag AS t0_tag,
              fused_160.t6_value AS t0_value,
              'string'::text AS t1_tag,
              'folder_viewer'::text COLLATE "C" AS t1_value,
              fused_160.t5_tag AS t2_tag,
              fused_160.t5_value AS t2_value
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
                  p162.t0_tag AS t6_tag,
                  p162.t0_value AS t6_value,
                  p162.t1_tag AS t7_tag,
                  p162.t1_value AS t7_value
                FROM
                  (
                    SELECT
                      fused_163.t0_tag AS t0_tag,
                      fused_163.t0_value AS t0_value,
                      fused_163.t1_tag AS t1_tag,
                      fused_163.t1_value AS t1_value,
                      fused_163.t2_tag AS t2_tag,
                      fused_163.t2_value AS t2_value,
                      fused_163.t3_tag AS t3_tag,
                      fused_163.t3_value AS t3_value,
                      fused_163.t4_tag AS t4_tag,
                      fused_163.t4_value AS t4_value,
                      fused_163.t2_tag AS t5_tag,
                      fused_163.t2_value AS t5_value
                    FROM
                      (
                        SELECT
                          p164.t0_tag AS t0_tag,
                          p164.t0_value AS t0_value,
                          p164.t1_tag AS t1_tag,
                          p164.t1_value AS t1_value,
                          p165.t0_tag AS t2_tag,
                          p165.t0_value AS t2_value,
                          p165.t1_tag AS t3_tag,
                          p165.t1_value AS t3_value,
                          p165.t2_tag AS t4_tag,
                          p165.t2_value AS t4_value
                        FROM
                          (
                            SELECT
                              p166.t0_tag AS t0_tag,
                              p166.t0_value AS t0_value,
                              p166.t0_tag AS t1_tag,
                              p166.t0_value AS t1_value
                            FROM
                              (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value
                                FROM
                                  pg_def_26 AS d
                              ) AS p166
                          ) AS p164
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value,
                              d.t2_tag AS t2_tag,
                              d.t2_value AS t2_value
                            FROM
                              pg_def_167 AS d
                          ) AS p165
                      ) AS fused_163
                    WHERE
                      fused_163.t3_tag = 'string'::text
                      AND fused_163.t3_value = 'workspaces'::text
                      AND fused_163.t1_tag = fused_163.t4_tag
                      AND fused_163.t1_value = fused_163.t4_value
                  ) AS p161
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_172 AS d
                  ) AS p162
              ) AS fused_160
            WHERE
              fused_160.t1_tag = fused_160.t7_tag
              AND fused_160.t1_value = fused_160.t7_value
              AND fused_160.t1_tag = 'identity:Organization'
          )
          UNION ALL
          (
            SELECT
              fused_180.t5_tag AS t0_tag,
              fused_180.t5_value AS t0_value,
              'string'::text AS t1_tag,
              'folder_viewer'::text COLLATE "C" AS t1_value,
              fused_180.t4_tag AS t2_tag,
              fused_180.t4_value AS t2_value
            FROM
              (
                SELECT
                  p181.t0_tag AS t0_tag,
                  p181.t0_value AS t0_value,
                  p181.t1_tag AS t1_tag,
                  p181.t1_value AS t1_value,
                  p181.t2_tag AS t2_tag,
                  p181.t2_value AS t2_value,
                  p181.t3_tag AS t3_tag,
                  p181.t3_value AS t3_value,
                  p181.t4_tag AS t4_tag,
                  p181.t4_value AS t4_value,
                  p182.t0_tag AS t5_tag,
                  p182.t0_value AS t5_value,
                  p182.t1_tag AS t6_tag,
                  p182.t1_value AS t6_value
                FROM
                  (
                    SELECT
                      fused_183.t0_tag AS t0_tag,
                      fused_183.t0_value AS t0_value,
                      fused_183.t1_tag AS t1_tag,
                      fused_183.t1_value AS t1_value,
                      fused_183.t2_tag AS t2_tag,
                      fused_183.t2_value AS t2_value,
                      fused_183.t3_tag AS t3_tag,
                      fused_183.t3_value AS t3_value,
                      fused_183.t2_tag AS t4_tag,
                      fused_183.t2_value AS t4_value
                    FROM
                      (
                        SELECT
                          p184.t0_tag AS t0_tag,
                          p184.t0_value AS t0_value,
                          p184.t1_tag AS t1_tag,
                          p184.t1_value AS t1_value,
                          p185.t0_tag AS t2_tag,
                          p185.t0_value AS t2_value,
                          p185.t1_tag AS t3_tag,
                          p185.t1_value AS t3_value
                        FROM
                          (
                            SELECT
                              p186.t0_tag AS t0_tag,
                              p186.t0_value AS t0_value,
                              p186.t0_tag AS t1_tag,
                              p186.t0_value AS t1_value
                            FROM
                              (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value
                                FROM
                                  pg_def_26 AS d
                              ) AS p186
                          ) AS p184
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value
                            FROM
                              pg_def_187 AS d
                          ) AS p185
                      ) AS fused_183
                    WHERE
                      fused_183.t1_tag = fused_183.t3_tag
                      AND fused_183.t1_value = fused_183.t3_value
                  ) AS p181
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_116 AS d
                  ) AS p182
              ) AS fused_180
            WHERE
              fused_180.t1_tag = fused_180.t6_tag
              AND fused_180.t1_value = fused_180.t6_value
              AND fused_180.t1_tag = 'identity:Organization'
          )
        ) AS fused_46
      WHERE
        fused_46.t0_tag = 'identity:User'
        AND fused_46.t0_tag = 'identity:User'::text
        AND fused_46.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_191 AS (
      SELECT
        fused_192.t0_tag AS t0_tag,
        fused_192.t0_value AS t0_value,
        fused_192.t1_tag AS t1_tag,
        fused_192.t1_value AS t1_value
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
        ) AS fused_192
      WHERE
        fused_192.t1_tag = 'string'
        AND fused_192.t1_tag = 'string'::text
        AND fused_192.t1_value = $2::text
    ),
    pg_def_197 AS (
      SELECT
        p198.t0_tag AS t0_tag,
        p198.t0_value AS t0_value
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
        ) AS p198
      WHERE
        p198.t0_tag = 'identity:Item'
    ),
    pg_def_208 AS (
      SELECT
        p209.t0_tag AS t0_tag,
        p209.t0_value AS t0_value,
        p209.t1_tag AS t1_tag,
        p209.t1_value AS t1_value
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
        ) AS p209
      WHERE
        p209.t0_tag = 'identity:Item'
    ),
    pg_def_211 AS (
      SELECT
        fused_212.t0_tag AS t0_tag,
        fused_212.t0_value AS t0_value,
        fused_212.t1_tag AS t1_tag,
        fused_212.t1_value AS t1_value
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
        ) AS fused_212
      WHERE
        fused_212.t0_tag = 'identity:Item'
        AND fused_212.t1_tag = 'identity:User'
        AND fused_212.t1_tag = 'identity:User'::text
        AND fused_212.t1_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_223 AS (
      SELECT
        p224.t0_tag AS t0_tag,
        p224.t0_value AS t0_value,
        p224.t1_tag AS t1_tag,
        p224.t1_value AS t1_value,
        p224.t2_tag AS t2_tag,
        p224.t2_value AS t2_value
      FROM
        (
          SELECT
            fused_225.t0_tag AS t0_tag,
            fused_225.t0_value AS t0_value,
            fused_225.t1_tag AS t1_tag,
            fused_225.t1_value AS t1_value,
            fused_225.t2_tag AS t2_tag,
            fused_225.t2_value AS t2_value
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
            ) AS fused_225
          WHERE
            fused_225.t0_tag = 'identity:Item'
            AND fused_225.t2_tag = 'identity:Organization'
        ) AS p224
      WHERE
        EXISTS (
          SELECT
            p226.t0_tag AS t0_tag,
            p226.t0_value AS t0_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value
              FROM
                pg_def_26 AS d
            ) AS p226
          WHERE
            p226.t0_tag = p224.t2_tag
            AND p226.t0_value = p224.t2_value
        )
    ),
    pg_def_234 AS (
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
            p236.t0_tag AS t0_tag,
            p236.t0_value AS t0_value,
            p236.t1_tag AS t1_tag,
            p236.t1_value AS t1_value,
            p236.t2_tag AS t2_tag,
            p236.t2_value AS t2_value
          FROM
            (
              SELECT
                fused_237.t0_tag AS t0_tag,
                fused_237.t0_value AS t0_value,
                fused_237.t1_tag AS t1_tag,
                fused_237.t1_value AS t1_value,
                fused_237.t2_tag AS t2_tag,
                fused_237.t2_value AS t2_value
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
                ) AS fused_237
              WHERE
                fused_237.t0_tag = 'identity:Item'
                AND fused_237.t1_tag = 'string'
                AND fused_237.t2_tag = 'identity:Organization'
                AND fused_237.t1_tag = 'string'::text
                AND fused_237.t1_value = 'workspaces'::text
            ) AS p236
          WHERE
            EXISTS (
              SELECT
                p238.t0_tag AS t0_tag,
                p238.t0_value AS t0_value
              FROM
                (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_26 AS d
                ) AS p238
              WHERE
                p238.t0_tag = p236.t2_tag
                AND p238.t0_value = p236.t2_value
            )
        ) AS p235
      WHERE
        p235.t1_tag = 'string'::text
        AND p235.t1_value = 'workspaces'::text
    ),
    pg_def_246 AS (
      SELECT
        p247.t0_tag AS t0_tag,
        p247.t0_value AS t0_value,
        p247.t1_tag AS t1_tag,
        p247.t1_value AS t1_value
      FROM
        (
          SELECT
            fused_248.t0_tag AS t0_tag,
            fused_248.t0_value AS t0_value,
            fused_248.t1_tag AS t1_tag,
            fused_248.t1_value AS t1_value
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
            ) AS fused_248
          WHERE
            fused_248.t0_tag = 'identity:Item'
            AND fused_248.t1_tag = 'identity:Organization'
        ) AS p247
      WHERE
        EXISTS (
          SELECT
            p249.t0_tag AS t0_tag,
            p249.t0_value AS t0_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value
              FROM
                pg_def_26 AS d
            ) AS p249
          WHERE
            p249.t0_tag = p247.t1_tag
            AND p249.t0_value = p247.t1_value
        )
    ),
    pg_def_199 AS (
      SELECT
        fused_200.t0_tag AS t0_tag,
        fused_200.t0_value AS t0_value,
        fused_200.t1_tag AS t1_tag,
        fused_200.t1_value AS t1_value,
        fused_200.t2_tag AS t2_tag,
        fused_200.t2_value AS t2_value
      FROM
        (
          (
            SELECT
              fused_201.t7_tag AS t0_tag,
              fused_201.t7_value AS t0_value,
              'string'::text AS t1_tag,
              'folder_viewer'::text COLLATE "C" AS t1_value,
              fused_201.t2_tag AS t2_tag,
              fused_201.t2_value AS t2_value
            FROM
              (
                SELECT
                  p202.t0_tag AS t0_tag,
                  p202.t0_value AS t0_value,
                  p202.t1_tag AS t1_tag,
                  p202.t1_value AS t1_value,
                  p202.t2_tag AS t2_tag,
                  p202.t2_value AS t2_value,
                  p202.t3_tag AS t3_tag,
                  p202.t3_value AS t3_value,
                  p202.t4_tag AS t4_tag,
                  p202.t4_value AS t4_value,
                  p202.t5_tag AS t5_tag,
                  p202.t5_value AS t5_value,
                  p202.t6_tag AS t6_tag,
                  p202.t6_value AS t6_value,
                  p202.t7_tag AS t7_tag,
                  p202.t7_value AS t7_value,
                  p202.t8_tag AS t8_tag,
                  p202.t8_value AS t8_value,
                  p203.t0_tag AS t9_tag,
                  p203.t0_value AS t9_value
                FROM
                  (
                    SELECT
                      fused_204.t0_tag AS t0_tag,
                      fused_204.t0_value AS t0_value,
                      fused_204.t1_tag AS t1_tag,
                      fused_204.t1_value AS t1_value,
                      fused_204.t2_tag AS t2_tag,
                      fused_204.t2_value AS t2_value,
                      fused_204.t3_tag AS t3_tag,
                      fused_204.t3_value AS t3_value,
                      fused_204.t4_tag AS t4_tag,
                      fused_204.t4_value AS t4_value,
                      fused_204.t5_tag AS t5_tag,
                      fused_204.t5_value AS t5_value,
                      fused_204.t6_tag AS t6_tag,
                      fused_204.t6_value AS t6_value,
                      fused_204.t4_tag AS t7_tag,
                      fused_204.t4_value AS t7_value,
                      fused_204.t5_tag AS t8_tag,
                      fused_204.t5_value AS t8_value
                    FROM
                      (
                        SELECT
                          p205.t0_tag AS t0_tag,
                          p205.t0_value AS t0_value,
                          p205.t1_tag AS t1_tag,
                          p205.t1_value AS t1_value,
                          p205.t2_tag AS t2_tag,
                          p205.t2_value AS t2_value,
                          p205.t3_tag AS t3_tag,
                          p205.t3_value AS t3_value,
                          p206.t0_tag AS t4_tag,
                          p206.t0_value AS t4_value,
                          p206.t1_tag AS t5_tag,
                          p206.t1_value AS t5_value,
                          p206.t2_tag AS t6_tag,
                          p206.t2_value AS t6_value
                        FROM
                          (
                            SELECT
                              fused_207.t0_tag AS t0_tag,
                              fused_207.t0_value AS t0_value,
                              fused_207.t1_tag AS t1_tag,
                              fused_207.t1_value AS t1_value,
                              fused_207.t0_tag AS t2_tag,
                              fused_207.t0_value AS t2_value,
                              fused_207.t1_tag AS t3_tag,
                              fused_207.t1_value AS t3_value
                            FROM
                              (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value,
                                  d.t1_tag AS t1_tag,
                                  d.t1_value AS t1_value
                                FROM
                                  pg_def_208 AS d
                              ) AS fused_207
                          ) AS p205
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
                          ) AS p206
                      ) AS fused_204
                    WHERE
                      fused_204.t3_tag = fused_204.t6_tag
                      AND fused_204.t3_value = fused_204.t6_value
                  ) AS p202
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_67 AS d
                  ) AS p203
              ) AS fused_201
            WHERE
              fused_201.t8_tag = fused_201.t9_tag
              AND fused_201.t8_value = fused_201.t9_value
          )
          UNION ALL
          (
            SELECT
              fused_210.t1_tag AS t0_tag,
              fused_210.t1_value AS t0_value,
              'string'::text AS t1_tag,
              'folder_viewer'::text COLLATE "C" AS t1_value,
              fused_210.t0_tag AS t2_tag,
              fused_210.t0_value AS t2_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value,
                  d.t1_tag AS t1_tag,
                  d.t1_value AS t1_value
                FROM
                  pg_def_211 AS d
              ) AS fused_210
          )
          UNION ALL
          (
            SELECT
              fused_213.t8_tag AS t0_tag,
              fused_213.t8_value AS t0_value,
              'string'::text AS t1_tag,
              'folder_viewer'::text COLLATE "C" AS t1_value,
              fused_213.t5_tag AS t2_tag,
              fused_213.t5_value AS t2_value
            FROM
              (
                SELECT
                  p214.t0_tag AS t0_tag,
                  p214.t0_value AS t0_value,
                  p214.t1_tag AS t1_tag,
                  p214.t1_value AS t1_value,
                  p214.t2_tag AS t2_tag,
                  p214.t2_value AS t2_value,
                  p214.t3_tag AS t3_tag,
                  p214.t3_value AS t3_value,
                  p214.t4_tag AS t4_tag,
                  p214.t4_value AS t4_value,
                  p214.t5_tag AS t5_tag,
                  p214.t5_value AS t5_value,
                  p214.t6_tag AS t6_tag,
                  p214.t6_value AS t6_value,
                  p214.t7_tag AS t7_tag,
                  p214.t7_value AS t7_value,
                  p215.t0_tag AS t8_tag,
                  p215.t0_value AS t8_value,
                  p215.t1_tag AS t9_tag,
                  p215.t1_value AS t9_value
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
                      p216.t7_tag AS t7_tag,
                      p216.t7_value AS t7_value
                    FROM
                      (
                        SELECT
                          p217.t0_tag AS t0_tag,
                          p217.t0_value AS t0_value,
                          p217.t1_tag AS t1_tag,
                          p217.t1_value AS t1_value,
                          p217.t2_tag AS t2_tag,
                          p217.t2_value AS t2_value,
                          p217.t3_tag AS t3_tag,
                          p217.t3_value AS t3_value,
                          p217.t4_tag AS t4_tag,
                          p217.t4_value AS t4_value,
                          p217.t5_tag AS t5_tag,
                          p217.t5_value AS t5_value,
                          p217.t6_tag AS t6_tag,
                          p217.t6_value AS t6_value,
                          p218.t0_tag AS t7_tag,
                          p218.t0_value AS t7_value
                        FROM
                          (
                            SELECT
                              fused_219.t0_tag AS t0_tag,
                              fused_219.t0_value AS t0_value,
                              fused_219.t1_tag AS t1_tag,
                              fused_219.t1_value AS t1_value,
                              fused_219.t2_tag AS t2_tag,
                              fused_219.t2_value AS t2_value,
                              fused_219.t3_tag AS t3_tag,
                              fused_219.t3_value AS t3_value,
                              fused_219.t4_tag AS t4_tag,
                              fused_219.t4_value AS t4_value,
                              fused_219.t2_tag AS t5_tag,
                              fused_219.t2_value AS t5_value,
                              fused_219.t3_tag AS t6_tag,
                              fused_219.t3_value AS t6_value
                            FROM
                              (
                                SELECT
                                  p220.t0_tag AS t0_tag,
                                  p220.t0_value AS t0_value,
                                  p220.t1_tag AS t1_tag,
                                  p220.t1_value AS t1_value,
                                  p221.t0_tag AS t2_tag,
                                  p221.t0_value AS t2_value,
                                  p221.t1_tag AS t3_tag,
                                  p221.t1_value AS t3_value,
                                  p221.t2_tag AS t4_tag,
                                  p221.t2_value AS t4_value
                                FROM
                                  (
                                    SELECT
                                      p222.t0_tag AS t0_tag,
                                      p222.t0_value AS t0_value,
                                      p222.t0_tag AS t1_tag,
                                      p222.t0_value AS t1_value
                                    FROM
                                      (
                                        SELECT
                                          d.t0_tag AS t0_tag,
                                          d.t0_value AS t0_value
                                        FROM
                                          pg_def_26 AS d
                                      ) AS p222
                                  ) AS p220
                                  CROSS JOIN LATERAL (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value,
                                      d.t1_tag AS t1_tag,
                                      d.t1_value AS t1_value,
                                      d.t2_tag AS t2_tag,
                                      d.t2_value AS t2_value
                                    FROM
                                      pg_def_223 AS d
                                  ) AS p221
                              ) AS fused_219
                            WHERE
                              fused_219.t1_tag = fused_219.t4_tag
                              AND fused_219.t1_value = fused_219.t4_value
                          ) AS p217
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value
                            FROM
                              pg_def_159 AS d
                          ) AS p218
                      ) AS p216
                    WHERE
                      p216.t6_tag = p216.t7_tag
                      AND p216.t6_value = p216.t7_value
                  ) AS p214
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_116 AS d
                  ) AS p215
              ) AS fused_213
            WHERE
              fused_213.t1_tag = fused_213.t9_tag
              AND fused_213.t1_value = fused_213.t9_value
              AND fused_213.t1_tag = 'identity:Organization'
          )
          UNION ALL
          (
            SELECT
              fused_227.t6_tag AS t0_tag,
              fused_227.t6_value AS t0_value,
              'string'::text AS t1_tag,
              'folder_viewer'::text COLLATE "C" AS t1_value,
              fused_227.t5_tag AS t2_tag,
              fused_227.t5_value AS t2_value
            FROM
              (
                SELECT
                  p228.t0_tag AS t0_tag,
                  p228.t0_value AS t0_value,
                  p228.t1_tag AS t1_tag,
                  p228.t1_value AS t1_value,
                  p228.t2_tag AS t2_tag,
                  p228.t2_value AS t2_value,
                  p228.t3_tag AS t3_tag,
                  p228.t3_value AS t3_value,
                  p228.t4_tag AS t4_tag,
                  p228.t4_value AS t4_value,
                  p228.t5_tag AS t5_tag,
                  p228.t5_value AS t5_value,
                  p229.t0_tag AS t6_tag,
                  p229.t0_value AS t6_value,
                  p229.t1_tag AS t7_tag,
                  p229.t1_value AS t7_value
                FROM
                  (
                    SELECT
                      fused_230.t0_tag AS t0_tag,
                      fused_230.t0_value AS t0_value,
                      fused_230.t1_tag AS t1_tag,
                      fused_230.t1_value AS t1_value,
                      fused_230.t2_tag AS t2_tag,
                      fused_230.t2_value AS t2_value,
                      fused_230.t3_tag AS t3_tag,
                      fused_230.t3_value AS t3_value,
                      fused_230.t4_tag AS t4_tag,
                      fused_230.t4_value AS t4_value,
                      fused_230.t2_tag AS t5_tag,
                      fused_230.t2_value AS t5_value
                    FROM
                      (
                        SELECT
                          p231.t0_tag AS t0_tag,
                          p231.t0_value AS t0_value,
                          p231.t1_tag AS t1_tag,
                          p231.t1_value AS t1_value,
                          p232.t0_tag AS t2_tag,
                          p232.t0_value AS t2_value,
                          p232.t1_tag AS t3_tag,
                          p232.t1_value AS t3_value,
                          p232.t2_tag AS t4_tag,
                          p232.t2_value AS t4_value
                        FROM
                          (
                            SELECT
                              p233.t0_tag AS t0_tag,
                              p233.t0_value AS t0_value,
                              p233.t0_tag AS t1_tag,
                              p233.t0_value AS t1_value
                            FROM
                              (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value
                                FROM
                                  pg_def_26 AS d
                              ) AS p233
                          ) AS p231
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value,
                              d.t2_tag AS t2_tag,
                              d.t2_value AS t2_value
                            FROM
                              pg_def_234 AS d
                          ) AS p232
                      ) AS fused_230
                    WHERE
                      fused_230.t3_tag = 'string'::text
                      AND fused_230.t3_value = 'workspaces'::text
                      AND fused_230.t1_tag = fused_230.t4_tag
                      AND fused_230.t1_value = fused_230.t4_value
                  ) AS p228
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_172 AS d
                  ) AS p229
              ) AS fused_227
            WHERE
              fused_227.t1_tag = fused_227.t7_tag
              AND fused_227.t1_value = fused_227.t7_value
              AND fused_227.t1_tag = 'identity:Organization'
          )
          UNION ALL
          (
            SELECT
              fused_239.t5_tag AS t0_tag,
              fused_239.t5_value AS t0_value,
              'string'::text AS t1_tag,
              'folder_viewer'::text COLLATE "C" AS t1_value,
              fused_239.t4_tag AS t2_tag,
              fused_239.t4_value AS t2_value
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
                  p241.t0_tag AS t5_tag,
                  p241.t0_value AS t5_value,
                  p241.t1_tag AS t6_tag,
                  p241.t1_value AS t6_value
                FROM
                  (
                    SELECT
                      fused_242.t0_tag AS t0_tag,
                      fused_242.t0_value AS t0_value,
                      fused_242.t1_tag AS t1_tag,
                      fused_242.t1_value AS t1_value,
                      fused_242.t2_tag AS t2_tag,
                      fused_242.t2_value AS t2_value,
                      fused_242.t3_tag AS t3_tag,
                      fused_242.t3_value AS t3_value,
                      fused_242.t2_tag AS t4_tag,
                      fused_242.t2_value AS t4_value
                    FROM
                      (
                        SELECT
                          p243.t0_tag AS t0_tag,
                          p243.t0_value AS t0_value,
                          p243.t1_tag AS t1_tag,
                          p243.t1_value AS t1_value,
                          p244.t0_tag AS t2_tag,
                          p244.t0_value AS t2_value,
                          p244.t1_tag AS t3_tag,
                          p244.t1_value AS t3_value
                        FROM
                          (
                            SELECT
                              p245.t0_tag AS t0_tag,
                              p245.t0_value AS t0_value,
                              p245.t0_tag AS t1_tag,
                              p245.t0_value AS t1_value
                            FROM
                              (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value
                                FROM
                                  pg_def_26 AS d
                              ) AS p245
                          ) AS p243
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value
                            FROM
                              pg_def_246 AS d
                          ) AS p244
                      ) AS fused_242
                    WHERE
                      fused_242.t1_tag = fused_242.t3_tag
                      AND fused_242.t1_value = fused_242.t3_value
                  ) AS p240
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_116 AS d
                  ) AS p241
              ) AS fused_239
            WHERE
              fused_239.t1_tag = fused_239.t6_tag
              AND fused_239.t1_value = fused_239.t6_value
              AND fused_239.t1_tag = 'identity:Organization'
          )
        ) AS fused_200
      WHERE
        fused_200.t0_tag = 'identity:User'
        AND fused_200.t1_tag = 'string'
        AND fused_200.t2_tag = 'identity:Item'
        AND fused_200.t1_tag = 'string'::text
        AND fused_200.t1_value = 'folder_viewer'::text
        AND fused_200.t0_tag = 'identity:User'::text
        AND fused_200.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
        AND fused_200.t1_tag = 'string'::text
        AND fused_200.t1_value = 'folder_viewer'::text
    ),
    pg_def_34 AS (
      SELECT
        fused_35.t0_tag AS t0_tag,
        fused_35.t0_value AS t0_value,
        fused_35.t1_tag AS t1_tag,
        fused_35.t1_value AS t1_value,
        fused_35.t2_tag AS t2_tag,
        fused_35.t2_value AS t2_value
      FROM
        (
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
                      pg_def_191 AS d
                  ) AS p38
              ) AS fused_36
            WHERE
              fused_36.t8_tag = fused_36.t9_tag
              AND fused_36.t8_value = fused_36.t9_value
              AND fused_36.t7_tag = 'identity:User'
              AND fused_36.t10_tag = 'string'
              AND fused_36.t2_tag = 'identity:Item'
          )
          UNION ALL
          (
            SELECT
              fused_193.t2_tag AS t0_tag,
              fused_193.t2_value AS t0_value,
              'string'::text AS t1_tag,
              'view'::text COLLATE "C" AS t1_value,
              fused_193.t1_tag AS t2_tag,
              fused_193.t1_value AS t2_value
            FROM
              (
                SELECT
                  p194.t0_tag AS t0_tag,
                  p194.t0_value AS t0_value,
                  p194.t1_tag AS t1_tag,
                  p194.t1_value AS t1_value,
                  p195.t0_tag AS t2_tag,
                  p195.t0_value AS t2_value,
                  p195.t1_tag AS t3_tag,
                  p195.t1_value AS t3_value,
                  p195.t2_tag AS t4_tag,
                  p195.t2_value AS t4_value
                FROM
                  (
                    SELECT
                      p196.t0_tag AS t0_tag,
                      p196.t0_value AS t0_value,
                      p196.t0_tag AS t1_tag,
                      p196.t0_value AS t1_value
                    FROM
                      (
                        SELECT
                          d.t0_tag AS t0_tag,
                          d.t0_value AS t0_value
                        FROM
                          pg_def_197 AS d
                      ) AS p196
                  ) AS p194
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value,
                      d.t2_tag AS t2_tag,
                      d.t2_value AS t2_value
                    FROM
                      pg_def_199 AS d
                  ) AS p195
              ) AS fused_193
            WHERE
              fused_193.t3_tag = 'string'::text
              AND fused_193.t3_value = 'folder_viewer'::text
              AND fused_193.t1_tag = fused_193.t4_tag
              AND fused_193.t1_value = fused_193.t4_value
          )
        ) AS fused_35
      WHERE
        fused_35.t0_tag = 'identity:User'
        AND fused_35.t1_tag = 'string'
        AND fused_35.t2_tag = 'identity:Item'
        AND fused_35.t0_tag = 'identity:User'::text
        AND fused_35.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
        AND fused_35.t1_tag = 'string'::text
        AND fused_35.t1_value = $2::text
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
                                fused_16.t3_tag AS t0_tag,
                                fused_16.t3_value AS t0_value,
                                fused_16.t8_tag AS t1_tag,
                                fused_16.t8_value AS t1_value,
                                fused_16.t6_tag AS t2_tag,
                                fused_16.t6_value AS t2_value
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
                                    p18.t0_tag AS t7_tag,
                                    p18.t0_value AS t7_value,
                                    p18.t1_tag AS t8_tag,
                                    p18.t1_value AS t8_value,
                                    p18.t2_tag AS t9_tag,
                                    p18.t2_value AS t9_value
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
                                        fused_19.t4_tag AS t6_tag,
                                        fused_19.t4_value AS t6_value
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
                                            p21.t0_tag AS t4_tag,
                                            p21.t0_value AS t4_value,
                                            p21.t1_tag AS t5_tag,
                                            p21.t1_value AS t5_value
                                          FROM
                                            (
                                              SELECT
                                                p22.t0_tag AS t0_tag,
                                                p22.t0_value AS t0_value,
                                                p22.t1_tag AS t1_tag,
                                                p22.t1_value AS t1_value,
                                                p22.t2_tag AS t2_tag,
                                                p22.t2_value AS t2_value,
                                                p22.t2_tag AS t3_tag,
                                                p22.t2_value AS t3_value
                                              FROM
                                                (
                                                  SELECT
                                                    p23.t0_tag AS t0_tag,
                                                    p23.t0_value AS t0_value,
                                                    p23.t1_tag AS t1_tag,
                                                    p23.t1_value AS t1_value,
                                                    p24.t0_tag AS t2_tag,
                                                    p24.t0_value AS t2_value
                                                  FROM
                                                    (
                                                      SELECT
                                                        p25.t0_tag AS t0_tag,
                                                        p25.t0_value AS t0_value,
                                                        p25.t0_tag AS t1_tag,
                                                        p25.t0_value AS t1_value
                                                      FROM
                                                        (
                                                          SELECT
                                                            d.t0_tag AS t0_tag,
                                                            d.t0_value AS t0_value
                                                          FROM
                                                            pg_def_26 AS d
                                                        ) AS p25
                                                    ) AS p23
                                                    CROSS JOIN LATERAL (
                                                      SELECT
                                                        d.t0_tag AS t0_tag,
                                                        d.t0_value AS t0_value
                                                      FROM
                                                        pg_def_28 AS d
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
                                                pg_def_30 AS d
                                            ) AS p21
                                        ) AS fused_19
                                      WHERE
                                        fused_19.t1_tag = fused_19.t5_tag
                                        AND fused_19.t1_value = fused_19.t5_value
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
                                        pg_def_34 AS d
                                    ) AS p18
                                ) AS fused_16
                              WHERE
                                fused_16.t3_tag = fused_16.t7_tag
                                AND fused_16.t3_value = fused_16.t7_value
                                AND fused_16.t6_tag = fused_16.t9_tag
                                AND fused_16.t6_value = fused_16.t9_value
                                AND fused_16.t1_tag = 'identity:Organization'
                            ) AS p15
                        ) AS p14
                      WHERE
                        p14.t0_tag = 'identity:User'
                    ) AS p13
                  WHERE
                    p13.t1_tag = 'string'
                ) AS p12
              WHERE
                p12.t2_tag = 'identity:Item'
            ) AS p11
          WHERE
            p11.t0_tag = 'identity:User'::text
            AND p11.t0_value = (
              CASE
                WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
              END
            )
        ) AS p10
      WHERE
        p10.t1_tag = 'string'::text
        AND p10.t1_value = $2::text
    ),
    pg_def_263 AS (
      SELECT
        fused_264.t0_tag AS t0_tag,
        fused_264.t0_value AS t0_value
      FROM
        (
          SELECT
            'identity:User'::text AS t0_tag,
            s."user_id" AS t0_value
          FROM
            "public"."suspended_users" AS s
          WHERE
            s."user_id" IS NOT NULL
        ) AS fused_264
      WHERE
        fused_264.t0_tag = 'identity:User'
        AND fused_264.t0_tag = 'identity:User'::text
        AND fused_264.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    )
  SELECT
    result.t0_value AS "value"
  FROM
    (
      SELECT
        p0.t3_tag AS t0_tag,
        p0.t3_value AS t0_value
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
            p1.t3_value AS t3_value
          FROM
            (
              SELECT
                p2.t0_tag AS t0_tag,
                p2.t0_value AS t0_value,
                p2.t1_tag AS t1_tag,
                p2.t1_value AS t1_value,
                p2.t2_tag AS t2_tag,
                p2.t2_value AS t2_value,
                p2.t3_tag AS t3_tag,
                p2.t3_value AS t3_value
              FROM
                (
                  SELECT
                    fused_3.t0_tag AS t0_tag,
                    fused_3.t0_value AS t0_value,
                    fused_3.t1_tag AS t1_tag,
                    fused_3.t1_value AS t1_value,
                    fused_3.t5_tag AS t2_tag,
                    fused_3.t5_value AS t2_value,
                    fused_3.t5_tag AS t3_tag,
                    fused_3.t5_value AS t3_value
                  FROM
                    (
                      SELECT
                        p4.t0_tag AS t0_tag,
                        p4.t0_value AS t0_value,
                        p4.t1_tag AS t1_tag,
                        p4.t1_value AS t1_value,
                        p4.t2_tag AS t2_tag,
                        p4.t2_value AS t2_value,
                        p4.t3_tag AS t3_tag,
                        p4.t3_value AS t3_value,
                        p4.t4_tag AS t4_tag,
                        p4.t4_value AS t4_value,
                        p4.t5_tag AS t5_tag,
                        p4.t5_value AS t5_value
                      FROM
                        (
                          SELECT
                            fused_5.t0_tag AS t0_tag,
                            fused_5.t0_value AS t0_value,
                            fused_5.t1_tag AS t1_tag,
                            fused_5.t1_value AS t1_value,
                            fused_5.t2_tag AS t2_tag,
                            fused_5.t2_value AS t2_value,
                            fused_5.t3_tag AS t3_tag,
                            fused_5.t3_value AS t3_value,
                            fused_5.t4_tag AS t4_tag,
                            fused_5.t4_value AS t4_value,
                            fused_5.t4_tag AS t5_tag,
                            fused_5.t4_value AS t5_value
                          FROM
                            (
                              SELECT
                                p6.t0_tag AS t0_tag,
                                p6.t0_value AS t0_value,
                                p6.t1_tag AS t1_tag,
                                p6.t1_value AS t1_value,
                                p7.t0_tag AS t2_tag,
                                p7.t0_value AS t2_value,
                                p7.t1_tag AS t3_tag,
                                p7.t1_value AS t3_value,
                                p7.t2_tag AS t4_tag,
                                p7.t2_value AS t4_value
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
                                    ) AS fused_8
                                ) AS p6
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value,
                                    d.t1_tag AS t1_tag,
                                    d.t1_value AS t1_value,
                                    d.t2_tag AS t2_tag,
                                    d.t2_value AS t2_value
                                  FROM
                                    pg_def_9 AS d
                                ) AS p7
                            ) AS fused_5
                          WHERE
                            fused_5.t0_tag = fused_5.t2_tag
                            AND fused_5.t2_value = (
                              CASE
                                WHEN fused_5.t0_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN fused_5.t0_value::uuid
                              END
                            )
                            AND fused_5.t1_tag = fused_5.t3_tag
                            AND fused_5.t1_value = fused_5.t3_value
                        ) AS p4
                      WHERE
                        NOT EXISTS (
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
                                p251.t7_tag AS t3_tag,
                                p251.t7_value AS t3_value,
                                p251.t8_tag AS t4_tag,
                                p251.t8_value AS t4_value,
                                p251.t9_tag AS t5_tag,
                                p251.t9_value AS t5_value
                              FROM
                                (
                                  SELECT
                                    p252.t0_tag AS t0_tag,
                                    p252.t0_value AS t0_value,
                                    p252.t1_tag AS t1_tag,
                                    p252.t1_value AS t1_value,
                                    p252.t2_tag AS t2_tag,
                                    p252.t2_value AS t2_value,
                                    p252.t3_tag AS t3_tag,
                                    p252.t3_value AS t3_value,
                                    p252.t4_tag AS t4_tag,
                                    p252.t4_value AS t4_value,
                                    p252.t5_tag AS t5_tag,
                                    p252.t5_value AS t5_value,
                                    p252.t6_tag AS t6_tag,
                                    p252.t6_value AS t6_value,
                                    p252.t7_tag AS t7_tag,
                                    p252.t7_value AS t7_value,
                                    p252.t8_tag AS t8_tag,
                                    p252.t8_value AS t8_value,
                                    p252.t5_tag AS t9_tag,
                                    p252.t5_value AS t9_value
                                  FROM
                                    (
                                      SELECT
                                        p253.t0_tag AS t0_tag,
                                        p253.t0_value AS t0_value,
                                        p253.t1_tag AS t1_tag,
                                        p253.t1_value AS t1_value,
                                        p253.t2_tag AS t2_tag,
                                        p253.t2_value AS t2_value,
                                        p253.t3_tag AS t3_tag,
                                        p253.t3_value AS t3_value,
                                        p253.t4_tag AS t4_tag,
                                        p253.t4_value AS t4_value,
                                        p253.t5_tag AS t5_tag,
                                        p253.t5_value AS t5_value,
                                        p253.t6_tag AS t6_tag,
                                        p253.t6_value AS t6_value,
                                        p253.t7_tag AS t7_tag,
                                        p253.t7_value AS t7_value,
                                        p253.t4_tag AS t8_tag,
                                        p253.t4_value AS t8_value
                                      FROM
                                        (
                                          SELECT
                                            p254.t0_tag AS t0_tag,
                                            p254.t0_value AS t0_value,
                                            p254.t1_tag AS t1_tag,
                                            p254.t1_value AS t1_value,
                                            p254.t2_tag AS t2_tag,
                                            p254.t2_value AS t2_value,
                                            p254.t3_tag AS t3_tag,
                                            p254.t3_value AS t3_value,
                                            p254.t4_tag AS t4_tag,
                                            p254.t4_value AS t4_value,
                                            p254.t5_tag AS t5_tag,
                                            p254.t5_value AS t5_value,
                                            p254.t6_tag AS t6_tag,
                                            p254.t6_value AS t6_value,
                                            p254.t3_tag AS t7_tag,
                                            p254.t3_value AS t7_value
                                          FROM
                                            (
                                              SELECT
                                                p255.t0_tag AS t0_tag,
                                                p255.t0_value AS t0_value,
                                                p255.t1_tag AS t1_tag,
                                                p255.t1_value AS t1_value,
                                                p255.t2_tag AS t2_tag,
                                                p255.t2_value AS t2_value,
                                                p255.t3_tag AS t3_tag,
                                                p255.t3_value AS t3_value,
                                                p255.t4_tag AS t4_tag,
                                                p255.t4_value AS t4_value,
                                                p255.t5_tag AS t5_tag,
                                                p255.t5_value AS t5_value,
                                                p255.t6_tag AS t6_tag,
                                                p255.t6_value AS t6_value
                                              FROM
                                                (
                                                  SELECT
                                                    p256.t0_tag AS t0_tag,
                                                    p256.t0_value AS t0_value,
                                                    p256.t1_tag AS t1_tag,
                                                    p256.t1_value AS t1_value,
                                                    p256.t2_tag AS t2_tag,
                                                    p256.t2_value AS t2_value,
                                                    p256.t3_tag AS t3_tag,
                                                    p256.t3_value AS t3_value,
                                                    p256.t4_tag AS t4_tag,
                                                    p256.t4_value AS t4_value,
                                                    p256.t5_tag AS t5_tag,
                                                    p256.t5_value AS t5_value,
                                                    p256.t6_tag AS t6_tag,
                                                    p256.t6_value AS t6_value
                                                  FROM
                                                    (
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
                                                        p257.t5_value AS t5_value,
                                                        p258.t0_tag AS t6_tag,
                                                        p258.t0_value AS t6_value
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
                                                            p259.t2_tag AS t5_tag,
                                                            p259.t2_value AS t5_value
                                                          FROM
                                                            (
                                                              SELECT
                                                                p260.t0_tag AS t0_tag,
                                                                p260.t0_value AS t0_value,
                                                                p260.t1_tag AS t1_tag,
                                                                p260.t1_value AS t1_value,
                                                                p260.t2_tag AS t2_tag,
                                                                p260.t2_value AS t2_value,
                                                                p260.t3_tag AS t3_tag,
                                                                p260.t3_value AS t3_value,
                                                                p260.t1_tag AS t4_tag,
                                                                p260.t1_value AS t4_value
                                                              FROM
                                                                (
                                                                  SELECT
                                                                    p261.t0_tag AS t0_tag,
                                                                    p261.t0_value AS t0_value,
                                                                    p261.t1_tag AS t1_tag,
                                                                    p261.t1_value AS t1_value,
                                                                    p261.t2_tag AS t2_tag,
                                                                    p261.t2_value AS t2_value,
                                                                    p261.t0_tag AS t3_tag,
                                                                    p261.t0_value AS t3_value
                                                                  FROM
                                                                    (
                                                                      SELECT
                                                                        p4.t0_tag AS t0_tag,
                                                                        p4.t0_value AS t0_value,
                                                                        p4.t1_tag AS t1_tag,
                                                                        p4.t1_value AS t1_value,
                                                                        p4.t5_tag AS t2_tag,
                                                                        p4.t5_value AS t2_value
                                                                      FROM
                                                                        (
                                                                          SELECT
                                                                            1 AS unit
                                                                        ) AS p262
                                                                    ) AS p261
                                                                ) AS p260
                                                            ) AS p259
                                                        ) AS p257
                                                        CROSS JOIN LATERAL (
                                                          SELECT
                                                            d.t0_tag AS t0_tag,
                                                            d.t0_value AS t0_value
                                                          FROM
                                                            pg_def_263 AS d
                                                        ) AS p258
                                                    ) AS p256
                                                  WHERE
                                                    p256.t3_tag = p256.t6_tag
                                                    AND p256.t6_value = (
                                                      CASE
                                                        WHEN p256.t3_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN p256.t3_value::uuid
                                                      END
                                                    )
                                                ) AS p255
                                              WHERE
                                                p255.t3_tag = 'identity:User'
                                            ) AS p254
                                        ) AS p253
                                    ) AS p252
                                ) AS p251
                            ) AS p250
                        )
                    ) AS fused_3
                ) AS p2
            ) AS p1
          WHERE
            p1.t3_tag = 'identity:Item'
        ) AS p0
    ) AS result
)
-- Parameters: ["00000000-0000-0000-0000-000000000091","view","{\"00000000-0000-0000-0000-000000000098\"}"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"},{"kind":"context-array","predicate":"verdict_runtime_org_id","tags":["identity:Organization"],"argumentPosition":0,"arrayComponent":"value"}]
