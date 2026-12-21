"i"."id" IN (
  WITH RECURSIVE
    pg_def_23 AS (
      SELECT
        'identity:Organization'::text AS t0_tag,
        incoming.v0 AS t0_value
      FROM
        unnest($3::uuid[]) AS incoming (v0)
    ),
    pg_def_24 AS (
      SELECT
        p25.t0_tag AS t0_tag,
        p25.t0_value AS t0_value
      FROM
        (
          SELECT
            'identity:User'::text AS t0_tag,
            s."user_id" AS t0_value
          FROM
            "public"."active_users" AS s
          WHERE
            s."user_id" IS NOT NULL
        ) AS p25
      WHERE
        p25.t0_tag = 'identity:User'::text
        AND p25.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_26 AS (
      SELECT
        p27.t0_tag AS t0_tag,
        p27.t0_value AS t0_value,
        p27.t1_tag AS t1_tag,
        p27.t1_value AS t1_value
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
        ) AS p27
      WHERE
        EXISTS (
          SELECT
            p28.t0_tag AS t0_tag,
            p28.t0_value AS t0_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value
              FROM
                pg_def_23 AS d
            ) AS p28
          WHERE
            p28.t0_tag = p27.t1_tag
            AND p28.t0_value = p27.t1_value
        )
    ),
    pg_def_40 AS (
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
        ) AS p48
      WHERE
        p48.t0_tag = 'identity:User'::text
        AND p48.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_49 AS (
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
    pg_def_60 AS (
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
    pg_def_61 AS (
      SELECT
        p62.t0_tag AS t0_tag,
        p62.t0_value AS t0_value,
        p62.t1_tag AS t1_tag,
        p62.t1_value AS t1_value,
        p62.t2_tag AS t2_tag,
        p62.t2_value AS t2_value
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
        ) AS p62
      WHERE
        p62.t0_tag = 'identity:User'::text
        AND p62.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_63 AS (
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
    pg_def_74 AS (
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
    pg_def_75 AS (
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
    pg_def_76 AS (
      SELECT
        p77.t0_tag AS t0_tag,
        p77.t0_value AS t0_value,
        p77.t1_tag AS t1_tag,
        p77.t1_value AS t1_value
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
        ) AS p77
      WHERE
        p77.t0_tag = 'identity:User'::text
        AND p77.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_85 AS (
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
    pg_def_86 AS (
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
    pg_def_95 AS (
      SELECT
        p96.t0_tag AS t0_tag,
        p96.t0_value AS t0_value,
        p96.t1_tag AS t1_tag,
        p96.t1_value AS t1_value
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
        ) AS p96
      WHERE
        p96.t1_tag = 'identity:User'::text
        AND p96.t1_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_98 AS (
      SELECT
        p99.t0_tag AS t0_tag,
        p99.t0_value AS t0_value,
        p99.t1_tag AS t1_tag,
        p99.t1_value AS t1_value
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
        ) AS p99
      WHERE
        p99.t1_tag = 'identity:User'::text
        AND p99.t1_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_107 AS (
      SELECT
        p108.t0_tag AS t0_tag,
        p108.t0_value AS t0_value,
        p108.t1_tag AS t1_tag,
        p108.t1_value AS t1_value,
        p108.t2_tag AS t2_tag,
        p108.t2_value AS t2_value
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
        ) AS p108
      WHERE
        EXISTS (
          SELECT
            p109.t0_tag AS t0_tag,
            p109.t0_value AS t0_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value
              FROM
                pg_def_23 AS d
            ) AS p109
          WHERE
            p109.t0_tag = p108.t2_tag
            AND p109.t0_value = p108.t2_value
        )
    ),
    pg_def_118 AS (
      SELECT
        p119.t0_tag AS t0_tag,
        p119.t0_value AS t0_value,
        p119.t1_tag AS t1_tag,
        p119.t1_value AS t1_value,
        p119.t2_tag AS t2_tag,
        p119.t2_value AS t2_value
      FROM
        (
          SELECT
            p120.t0_tag AS t0_tag,
            p120.t0_value AS t0_value,
            p120.t1_tag AS t1_tag,
            p120.t1_value AS t1_value,
            p120.t2_tag AS t2_tag,
            p120.t2_value AS t2_value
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
            ) AS p120
          WHERE
            EXISTS (
              SELECT
                p121.t0_tag AS t0_tag,
                p121.t0_value AS t0_value
              FROM
                (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_23 AS d
                ) AS p121
              WHERE
                p121.t0_tag = p120.t2_tag
                AND p121.t0_value = p120.t2_value
            )
        ) AS p119
      WHERE
        p119.t0_tag = 'identity:User'::text
        AND p119.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_122 AS (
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
    pg_def_110 AS (
      SELECT
        p111.t0_tag AS t0_tag,
        p111.t0_value AS t0_value,
        p111.t1_tag AS t1_tag,
        p111.t1_value AS t1_value
      FROM
        (
          SELECT
            p112.t0_tag AS t0_tag,
            p112.t0_value AS t0_value,
            p112.t1_tag AS t1_tag,
            p112.t1_value AS t1_value
          FROM
            (
              SELECT
                p113.t0_tag AS t0_tag,
                p113.t0_value AS t0_value,
                p113.t1_tag AS t1_tag,
                p113.t1_value AS t1_value
              FROM
                (
                  SELECT
                    fused_114.t3_tag AS t0_tag,
                    fused_114.t3_value AS t0_value,
                    fused_114.t5_tag AS t1_tag,
                    fused_114.t5_value AS t1_value
                  FROM
                    (
                      SELECT
                        p115.t0_tag AS t0_tag,
                        p115.t0_value AS t0_value,
                        p115.t1_tag AS t1_tag,
                        p115.t1_value AS t1_value,
                        p115.t2_tag AS t2_tag,
                        p115.t2_value AS t2_value,
                        p115.t3_tag AS t3_tag,
                        p115.t3_value AS t3_value,
                        p115.t4_tag AS t4_tag,
                        p115.t4_value AS t4_value,
                        p115.t5_tag AS t5_tag,
                        p115.t5_value AS t5_value,
                        p116.t0_tag AS t6_tag,
                        p116.t0_value AS t6_value
                      FROM
                        (
                          SELECT
                            fused_117.t0_tag AS t0_tag,
                            fused_117.t0_value AS t0_value,
                            fused_117.t1_tag AS t1_tag,
                            fused_117.t1_value AS t1_value,
                            fused_117.t2_tag AS t2_tag,
                            fused_117.t2_value AS t2_value,
                            fused_117.t0_tag AS t3_tag,
                            fused_117.t0_value AS t3_value,
                            fused_117.t1_tag AS t4_tag,
                            fused_117.t1_value AS t4_value,
                            fused_117.t2_tag AS t5_tag,
                            fused_117.t2_value AS t5_value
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
                                pg_def_118 AS d
                            ) AS fused_117
                        ) AS p115
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value
                          FROM
                            pg_def_122 AS d
                        ) AS p116
                    ) AS fused_114
                  WHERE
                    fused_114.t4_tag = fused_114.t6_tag
                    AND fused_114.t4_value = fused_114.t6_value
                ) AS p113
            ) AS p112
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
                    pg_def_23 AS d
                ) AS p123
              WHERE
                p123.t0_tag = p112.t1_tag
                AND p123.t0_value = p112.t1_value
            )
        ) AS p111
      WHERE
        p111.t0_tag = 'identity:User'::text
        AND p111.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_141 AS (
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
    pg_def_149 AS (
      SELECT
        p150.t0_tag AS t0_tag,
        p150.t0_value AS t0_value,
        p150.t1_tag AS t1_tag,
        p150.t1_value AS t1_value
      FROM
        (
          SELECT
            p151.t0_tag AS t0_tag,
            p151.t0_value AS t0_value,
            p151.t1_tag AS t1_tag,
            p151.t1_value AS t1_value
          FROM
            (
              SELECT
                p152.t0_tag AS t0_tag,
                p152.t0_value AS t0_value,
                p152.t1_tag AS t1_tag,
                p152.t1_value AS t1_value
              FROM
                (
                  SELECT
                    fused_153.t0_tag AS t0_tag,
                    fused_153.t0_value AS t0_value,
                    fused_153.t2_tag AS t1_tag,
                    fused_153.t2_value AS t1_value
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
                        pg_def_118 AS d
                    ) AS fused_153
                ) AS p152
            ) AS p151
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
                p154.t0_tag = p151.t1_tag
                AND p154.t0_value = p151.t1_value
            )
        ) AS p150
      WHERE
        p150.t0_tag = 'identity:User'::text
        AND p150.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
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
            'identity:Item'::text AS t0_tag,
            s."item_id" AS t0_value,
            'identity:Organization'::text AS t1_tag,
            s."organization_id" AS t1_value
          FROM
            "public"."organization_system_folders" AS s
          WHERE
            s."item_id" IS NOT NULL
            AND s."organization_id" IS NOT NULL
        ) AS p163
      WHERE
        EXISTS (
          SELECT
            p164.t0_tag AS t0_tag,
            p164.t0_value AS t0_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value
              FROM
                pg_def_23 AS d
            ) AS p164
          WHERE
            p164.t0_tag = p163.t1_tag
            AND p164.t0_value = p163.t1_value
        )
    ),
    pg_def_41 AS (
      SELECT
        p42.t0_tag AS t0_tag,
        p42.t0_value AS t0_value,
        p42.t1_tag AS t1_tag,
        p42.t1_value AS t1_value,
        p42.t2_tag AS t2_tag,
        p42.t2_value AS t2_value
      FROM
        (
          (
            SELECT
              fused_43.t3_tag AS t0_tag,
              fused_43.t3_value AS t0_value,
              fused_43.t4_tag AS t1_tag,
              fused_43.t4_value AS t1_value,
              fused_43.t5_tag AS t2_tag,
              fused_43.t5_value AS t2_value
            FROM
              (
                SELECT
                  p44.t0_tag AS t0_tag,
                  p44.t0_value AS t0_value,
                  p44.t1_tag AS t1_tag,
                  p44.t1_value AS t1_value,
                  p44.t2_tag AS t2_tag,
                  p44.t2_value AS t2_value,
                  p44.t3_tag AS t3_tag,
                  p44.t3_value AS t3_value,
                  p44.t4_tag AS t4_tag,
                  p44.t4_value AS t4_value,
                  p44.t5_tag AS t5_tag,
                  p44.t5_value AS t5_value,
                  p45.t0_tag AS t6_tag,
                  p45.t0_value AS t6_value
                FROM
                  (
                    SELECT
                      fused_46.t0_tag AS t0_tag,
                      fused_46.t0_value AS t0_value,
                      fused_46.t1_tag AS t1_tag,
                      fused_46.t1_value AS t1_value,
                      fused_46.t2_tag AS t2_tag,
                      fused_46.t2_value AS t2_value,
                      fused_46.t0_tag AS t3_tag,
                      fused_46.t0_value AS t3_value,
                      fused_46.t1_tag AS t4_tag,
                      fused_46.t1_value AS t4_value,
                      fused_46.t2_tag AS t5_tag,
                      fused_46.t2_value AS t5_value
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
                          pg_def_47 AS d
                      ) AS fused_46
                  ) AS p44
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_49 AS d
                  ) AS p45
              ) AS fused_43
            WHERE
              fused_43.t4_tag = fused_43.t6_tag
              AND fused_43.t4_value = fused_43.t6_value
          )
          UNION ALL
          (
            SELECT
              fused_50.t10_tag AS t0_tag,
              fused_50.t10_value AS t0_value,
              fused_50.t4_tag AS t1_tag,
              fused_50.t4_value AS t1_value,
              fused_50.t3_tag AS t2_tag,
              fused_50.t3_value AS t2_value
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
                  p51.t7_tag AS t7_tag,
                  p51.t7_value AS t7_value,
                  p51.t8_tag AS t8_tag,
                  p51.t8_value AS t8_value,
                  p51.t9_tag AS t9_tag,
                  p51.t9_value AS t9_value,
                  p51.t10_tag AS t10_tag,
                  p51.t10_value AS t10_value,
                  p51.t11_tag AS t11_tag,
                  p51.t11_value AS t11_value,
                  p52.t0_tag AS t12_tag,
                  p52.t0_value AS t12_value
                FROM
                  (
                    SELECT
                      fused_53.t0_tag AS t0_tag,
                      fused_53.t0_value AS t0_value,
                      fused_53.t1_tag AS t1_tag,
                      fused_53.t1_value AS t1_value,
                      fused_53.t2_tag AS t2_tag,
                      fused_53.t2_value AS t2_value,
                      fused_53.t3_tag AS t3_tag,
                      fused_53.t3_value AS t3_value,
                      fused_53.t4_tag AS t4_tag,
                      fused_53.t4_value AS t4_value,
                      fused_53.t5_tag AS t5_tag,
                      fused_53.t5_value AS t5_value,
                      fused_53.t6_tag AS t6_tag,
                      fused_53.t6_value AS t6_value,
                      fused_53.t7_tag AS t7_tag,
                      fused_53.t7_value AS t7_value,
                      fused_53.t8_tag AS t8_tag,
                      fused_53.t8_value AS t8_value,
                      fused_53.t9_tag AS t9_tag,
                      fused_53.t9_value AS t9_value,
                      fused_53.t7_tag AS t10_tag,
                      fused_53.t7_value AS t10_value,
                      fused_53.t8_tag AS t11_tag,
                      fused_53.t8_value AS t11_value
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
                          p55.t0_tag AS t7_tag,
                          p55.t0_value AS t7_value,
                          p55.t1_tag AS t8_tag,
                          p55.t1_value AS t8_value,
                          p55.t2_tag AS t9_tag,
                          p55.t2_value AS t9_value
                        FROM
                          (
                            SELECT
                              p56.t0_tag AS t0_tag,
                              p56.t0_value AS t0_value,
                              p56.t1_tag AS t1_tag,
                              p56.t1_value AS t1_value,
                              p56.t2_tag AS t2_tag,
                              p56.t2_value AS t2_value,
                              p56.t3_tag AS t3_tag,
                              p56.t3_value AS t3_value,
                              p56.t4_tag AS t4_tag,
                              p56.t4_value AS t4_value,
                              p56.t5_tag AS t5_tag,
                              p56.t5_value AS t5_value,
                              p56.t6_tag AS t6_tag,
                              p56.t6_value AS t6_value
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
                                  p58.t0_tag AS t6_tag,
                                  p58.t0_value AS t6_value
                                FROM
                                  (
                                    SELECT
                                      fused_59.t0_tag AS t0_tag,
                                      fused_59.t0_value AS t0_value,
                                      fused_59.t1_tag AS t1_tag,
                                      fused_59.t1_value AS t1_value,
                                      fused_59.t2_tag AS t2_tag,
                                      fused_59.t2_value AS t2_value,
                                      fused_59.t0_tag AS t3_tag,
                                      fused_59.t0_value AS t3_value,
                                      fused_59.t1_tag AS t4_tag,
                                      fused_59.t1_value AS t4_value,
                                      fused_59.t2_tag AS t5_tag,
                                      fused_59.t2_value AS t5_value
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
                                          pg_def_60 AS d
                                      ) AS fused_59
                                  ) AS p57
                                  CROSS JOIN LATERAL (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value
                                    FROM
                                      pg_def_49 AS d
                                  ) AS p58
                              ) AS p56
                            WHERE
                              p56.t4_tag = p56.t6_tag
                              AND p56.t4_value = p56.t6_value
                          ) AS p54
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value,
                              d.t2_tag AS t2_tag,
                              d.t2_value AS t2_value
                            FROM
                              pg_def_61 AS d
                          ) AS p55
                      ) AS fused_53
                    WHERE
                      fused_53.t5_tag = fused_53.t9_tag
                      AND fused_53.t5_value = fused_53.t9_value
                  ) AS p51
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_63 AS d
                  ) AS p52
              ) AS fused_50
            WHERE
              fused_50.t11_tag = fused_50.t12_tag
              AND fused_50.t11_value = fused_50.t12_value
          )
          UNION ALL
          (
            SELECT
              fused_64.t10_tag AS t0_tag,
              fused_64.t10_value AS t0_value,
              fused_64.t4_tag AS t1_tag,
              fused_64.t4_value AS t1_value,
              fused_64.t3_tag AS t2_tag,
              fused_64.t3_value AS t2_value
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
                  p65.t7_tag AS t7_tag,
                  p65.t7_value AS t7_value,
                  p65.t8_tag AS t8_tag,
                  p65.t8_value AS t8_value,
                  p65.t9_tag AS t9_tag,
                  p65.t9_value AS t9_value,
                  p66.t0_tag AS t10_tag,
                  p66.t0_value AS t10_value,
                  p66.t1_tag AS t11_tag,
                  p66.t1_value AS t11_value
                FROM
                  (
                    SELECT
                      fused_67.t0_tag AS t0_tag,
                      fused_67.t0_value AS t0_value,
                      fused_67.t1_tag AS t1_tag,
                      fused_67.t1_value AS t1_value,
                      fused_67.t2_tag AS t2_tag,
                      fused_67.t2_value AS t2_value,
                      fused_67.t3_tag AS t3_tag,
                      fused_67.t3_value AS t3_value,
                      fused_67.t4_tag AS t4_tag,
                      fused_67.t4_value AS t4_value,
                      fused_67.t5_tag AS t5_tag,
                      fused_67.t5_value AS t5_value,
                      fused_67.t6_tag AS t6_tag,
                      fused_67.t6_value AS t6_value,
                      fused_67.t7_tag AS t7_tag,
                      fused_67.t7_value AS t7_value,
                      fused_67.t8_tag AS t8_tag,
                      fused_67.t8_value AS t8_value,
                      fused_67.t7_tag AS t9_tag,
                      fused_67.t7_value AS t9_value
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
                          p69.t0_tag AS t7_tag,
                          p69.t0_value AS t7_value,
                          p69.t1_tag AS t8_tag,
                          p69.t1_value AS t8_value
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
                              p70.t4_tag AS t4_tag,
                              p70.t4_value AS t4_value,
                              p70.t5_tag AS t5_tag,
                              p70.t5_value AS t5_value,
                              p70.t6_tag AS t6_tag,
                              p70.t6_value AS t6_value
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
                                  p72.t0_tag AS t6_tag,
                                  p72.t0_value AS t6_value
                                FROM
                                  (
                                    SELECT
                                      fused_73.t0_tag AS t0_tag,
                                      fused_73.t0_value AS t0_value,
                                      fused_73.t1_tag AS t1_tag,
                                      fused_73.t1_value AS t1_value,
                                      fused_73.t2_tag AS t2_tag,
                                      fused_73.t2_value AS t2_value,
                                      fused_73.t0_tag AS t3_tag,
                                      fused_73.t0_value AS t3_value,
                                      fused_73.t1_tag AS t4_tag,
                                      fused_73.t1_value AS t4_value,
                                      fused_73.t2_tag AS t5_tag,
                                      fused_73.t2_value AS t5_value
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
                                          pg_def_74 AS d
                                      ) AS fused_73
                                  ) AS p71
                                  CROSS JOIN LATERAL (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value
                                    FROM
                                      pg_def_49 AS d
                                  ) AS p72
                              ) AS p70
                            WHERE
                              p70.t4_tag = p70.t6_tag
                              AND p70.t4_value = p70.t6_value
                          ) AS p68
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value
                            FROM
                              pg_def_75 AS d
                          ) AS p69
                      ) AS fused_67
                    WHERE
                      fused_67.t5_tag = fused_67.t8_tag
                      AND fused_67.t5_value = fused_67.t8_value
                  ) AS p65
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_76 AS d
                  ) AS p66
              ) AS fused_64
            WHERE
              fused_64.t9_tag = fused_64.t11_tag
              AND fused_64.t9_value = fused_64.t11_value
          )
          UNION ALL
          (
            SELECT
              fused_78.t7_tag AS t0_tag,
              fused_78.t7_value AS t0_value,
              'string'::text AS t1_tag,
              'editor'::text COLLATE "C" AS t1_value,
              fused_78.t2_tag AS t2_tag,
              fused_78.t2_value AS t2_value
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
                  p79.t6_value AS t6_value,
                  p79.t7_tag AS t7_tag,
                  p79.t7_value AS t7_value,
                  p79.t8_tag AS t8_tag,
                  p79.t8_value AS t8_value,
                  p80.t0_tag AS t9_tag,
                  p80.t0_value AS t9_value
                FROM
                  (
                    SELECT
                      fused_81.t0_tag AS t0_tag,
                      fused_81.t0_value AS t0_value,
                      fused_81.t1_tag AS t1_tag,
                      fused_81.t1_value AS t1_value,
                      fused_81.t2_tag AS t2_tag,
                      fused_81.t2_value AS t2_value,
                      fused_81.t3_tag AS t3_tag,
                      fused_81.t3_value AS t3_value,
                      fused_81.t4_tag AS t4_tag,
                      fused_81.t4_value AS t4_value,
                      fused_81.t5_tag AS t5_tag,
                      fused_81.t5_value AS t5_value,
                      fused_81.t6_tag AS t6_tag,
                      fused_81.t6_value AS t6_value,
                      fused_81.t4_tag AS t7_tag,
                      fused_81.t4_value AS t7_value,
                      fused_81.t5_tag AS t8_tag,
                      fused_81.t5_value AS t8_value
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
                          p83.t0_tag AS t4_tag,
                          p83.t0_value AS t4_value,
                          p83.t1_tag AS t5_tag,
                          p83.t1_value AS t5_value,
                          p83.t2_tag AS t6_tag,
                          p83.t2_value AS t6_value
                        FROM
                          (
                            SELECT
                              fused_84.t0_tag AS t0_tag,
                              fused_84.t0_value AS t0_value,
                              fused_84.t1_tag AS t1_tag,
                              fused_84.t1_value AS t1_value,
                              fused_84.t0_tag AS t2_tag,
                              fused_84.t0_value AS t2_value,
                              fused_84.t1_tag AS t3_tag,
                              fused_84.t1_value AS t3_value
                            FROM
                              (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value,
                                  d.t1_tag AS t1_tag,
                                  d.t1_value AS t1_value
                                FROM
                                  pg_def_85 AS d
                              ) AS fused_84
                          ) AS p82
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value,
                              d.t2_tag AS t2_tag,
                              d.t2_value AS t2_value
                            FROM
                              pg_def_61 AS d
                          ) AS p83
                      ) AS fused_81
                    WHERE
                      fused_81.t3_tag = fused_81.t6_tag
                      AND fused_81.t3_value = fused_81.t6_value
                  ) AS p79
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_86 AS d
                  ) AS p80
              ) AS fused_78
            WHERE
              fused_78.t8_tag = fused_78.t9_tag
              AND fused_78.t8_value = fused_78.t9_value
          )
          UNION ALL
          (
            SELECT
              fused_87.t7_tag AS t0_tag,
              fused_87.t7_value AS t0_value,
              'string'::text AS t1_tag,
              'folder_viewer'::text COLLATE "C" AS t1_value,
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
                                  pg_def_85 AS d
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
                              pg_def_61 AS d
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
                      pg_def_63 AS d
                  ) AS p89
              ) AS fused_87
            WHERE
              fused_87.t8_tag = fused_87.t9_tag
              AND fused_87.t8_value = fused_87.t9_value
          )
          UNION ALL
          (
            SELECT
              fused_94.t1_tag AS t0_tag,
              fused_94.t1_value AS t0_value,
              'string'::text AS t1_tag,
              'editor'::text COLLATE "C" AS t1_value,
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
              fused_97.t1_tag AS t0_tag,
              fused_97.t1_value AS t0_value,
              'string'::text AS t1_tag,
              'folder_viewer'::text COLLATE "C" AS t1_value,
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
              fused_100.t6_tag AS t0_tag,
              fused_100.t6_value AS t0_value,
              'string'::text AS t1_tag,
              'viewer'::text COLLATE "C" AS t1_value,
              fused_100.t5_tag AS t2_tag,
              fused_100.t5_value AS t2_value
            FROM
              (
                SELECT
                  p101.t0_tag AS t0_tag,
                  p101.t0_value AS t0_value,
                  p101.t1_tag AS t1_tag,
                  p101.t1_value AS t1_value,
                  p101.t2_tag AS t2_tag,
                  p101.t2_value AS t2_value,
                  p101.t3_tag AS t3_tag,
                  p101.t3_value AS t3_value,
                  p101.t4_tag AS t4_tag,
                  p101.t4_value AS t4_value,
                  p101.t5_tag AS t5_tag,
                  p101.t5_value AS t5_value,
                  p102.t0_tag AS t6_tag,
                  p102.t0_value AS t6_value,
                  p102.t1_tag AS t7_tag,
                  p102.t1_value AS t7_value
                FROM
                  (
                    SELECT
                      fused_103.t0_tag AS t0_tag,
                      fused_103.t0_value AS t0_value,
                      fused_103.t1_tag AS t1_tag,
                      fused_103.t1_value AS t1_value,
                      fused_103.t2_tag AS t2_tag,
                      fused_103.t2_value AS t2_value,
                      fused_103.t3_tag AS t3_tag,
                      fused_103.t3_value AS t3_value,
                      fused_103.t4_tag AS t4_tag,
                      fused_103.t4_value AS t4_value,
                      fused_103.t2_tag AS t5_tag,
                      fused_103.t2_value AS t5_value
                    FROM
                      (
                        SELECT
                          p104.t0_tag AS t0_tag,
                          p104.t0_value AS t0_value,
                          p104.t1_tag AS t1_tag,
                          p104.t1_value AS t1_value,
                          p105.t0_tag AS t2_tag,
                          p105.t0_value AS t2_value,
                          p105.t1_tag AS t3_tag,
                          p105.t1_value AS t3_value,
                          p105.t2_tag AS t4_tag,
                          p105.t2_value AS t4_value
                        FROM
                          (
                            SELECT
                              p106.t0_tag AS t0_tag,
                              p106.t0_value AS t0_value,
                              p106.t0_tag AS t1_tag,
                              p106.t0_value AS t1_value
                            FROM
                              (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value
                                FROM
                                  pg_def_23 AS d
                              ) AS p106
                          ) AS p104
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value,
                              d.t2_tag AS t2_tag,
                              d.t2_value AS t2_value
                            FROM
                              pg_def_107 AS d
                          ) AS p105
                      ) AS fused_103
                    WHERE
                      fused_103.t3_tag = 'string'::text
                      AND fused_103.t3_value = 'org_files'::text
                      AND fused_103.t1_tag = fused_103.t4_tag
                      AND fused_103.t1_value = fused_103.t4_value
                  ) AS p101
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_110 AS d
                  ) AS p102
              ) AS fused_100
            WHERE
              fused_100.t1_tag = fused_100.t7_tag
              AND fused_100.t1_value = fused_100.t7_value
              AND fused_100.t1_tag = 'identity:Organization'
          )
          UNION ALL
          (
            SELECT
              fused_124.t6_tag AS t0_tag,
              fused_124.t6_value AS t0_value,
              'string'::text AS t1_tag,
              'editor'::text COLLATE "C" AS t1_value,
              fused_124.t5_tag AS t2_tag,
              fused_124.t5_value AS t2_value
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
                  p126.t0_value AS t6_value,
                  p126.t1_tag AS t7_tag,
                  p126.t1_value AS t7_value
                FROM
                  (
                    SELECT
                      fused_127.t0_tag AS t0_tag,
                      fused_127.t0_value AS t0_value,
                      fused_127.t1_tag AS t1_tag,
                      fused_127.t1_value AS t1_value,
                      fused_127.t2_tag AS t2_tag,
                      fused_127.t2_value AS t2_value,
                      fused_127.t3_tag AS t3_tag,
                      fused_127.t3_value AS t3_value,
                      fused_127.t4_tag AS t4_tag,
                      fused_127.t4_value AS t4_value,
                      fused_127.t2_tag AS t5_tag,
                      fused_127.t2_value AS t5_value
                    FROM
                      (
                        SELECT
                          p128.t0_tag AS t0_tag,
                          p128.t0_value AS t0_value,
                          p128.t1_tag AS t1_tag,
                          p128.t1_value AS t1_value,
                          p129.t0_tag AS t2_tag,
                          p129.t0_value AS t2_value,
                          p129.t1_tag AS t3_tag,
                          p129.t1_value AS t3_value,
                          p129.t2_tag AS t4_tag,
                          p129.t2_value AS t4_value
                        FROM
                          (
                            SELECT
                              p130.t0_tag AS t0_tag,
                              p130.t0_value AS t0_value,
                              p130.t0_tag AS t1_tag,
                              p130.t0_value AS t1_value
                            FROM
                              (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value
                                FROM
                                  pg_def_23 AS d
                              ) AS p130
                          ) AS p128
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value,
                              d.t2_tag AS t2_tag,
                              d.t2_value AS t2_value
                            FROM
                              pg_def_107 AS d
                          ) AS p129
                      ) AS fused_127
                    WHERE
                      fused_127.t3_tag = 'string'::text
                      AND fused_127.t3_value = 'shared_templates'::text
                      AND fused_127.t1_tag = fused_127.t4_tag
                      AND fused_127.t1_value = fused_127.t4_value
                  ) AS p125
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_110 AS d
                  ) AS p126
              ) AS fused_124
            WHERE
              fused_124.t1_tag = fused_124.t7_tag
              AND fused_124.t1_value = fused_124.t7_value
              AND fused_124.t1_tag = 'identity:Organization'
          )
          UNION ALL
          (
            SELECT
              fused_131.t8_tag AS t0_tag,
              fused_131.t8_value AS t0_value,
              'string'::text AS t1_tag,
              'folder_viewer'::text COLLATE "C" AS t1_value,
              fused_131.t5_tag AS t2_tag,
              fused_131.t5_value AS t2_value
            FROM
              (
                SELECT
                  p132.t0_tag AS t0_tag,
                  p132.t0_value AS t0_value,
                  p132.t1_tag AS t1_tag,
                  p132.t1_value AS t1_value,
                  p132.t2_tag AS t2_tag,
                  p132.t2_value AS t2_value,
                  p132.t3_tag AS t3_tag,
                  p132.t3_value AS t3_value,
                  p132.t4_tag AS t4_tag,
                  p132.t4_value AS t4_value,
                  p132.t5_tag AS t5_tag,
                  p132.t5_value AS t5_value,
                  p132.t6_tag AS t6_tag,
                  p132.t6_value AS t6_value,
                  p132.t7_tag AS t7_tag,
                  p132.t7_value AS t7_value,
                  p133.t0_tag AS t8_tag,
                  p133.t0_value AS t8_value,
                  p133.t1_tag AS t9_tag,
                  p133.t1_value AS t9_value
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
                      p134.t7_value AS t7_value
                    FROM
                      (
                        SELECT
                          p135.t0_tag AS t0_tag,
                          p135.t0_value AS t0_value,
                          p135.t1_tag AS t1_tag,
                          p135.t1_value AS t1_value,
                          p135.t2_tag AS t2_tag,
                          p135.t2_value AS t2_value,
                          p135.t3_tag AS t3_tag,
                          p135.t3_value AS t3_value,
                          p135.t4_tag AS t4_tag,
                          p135.t4_value AS t4_value,
                          p135.t5_tag AS t5_tag,
                          p135.t5_value AS t5_value,
                          p135.t6_tag AS t6_tag,
                          p135.t6_value AS t6_value,
                          p136.t0_tag AS t7_tag,
                          p136.t0_value AS t7_value
                        FROM
                          (
                            SELECT
                              fused_137.t0_tag AS t0_tag,
                              fused_137.t0_value AS t0_value,
                              fused_137.t1_tag AS t1_tag,
                              fused_137.t1_value AS t1_value,
                              fused_137.t2_tag AS t2_tag,
                              fused_137.t2_value AS t2_value,
                              fused_137.t3_tag AS t3_tag,
                              fused_137.t3_value AS t3_value,
                              fused_137.t4_tag AS t4_tag,
                              fused_137.t4_value AS t4_value,
                              fused_137.t2_tag AS t5_tag,
                              fused_137.t2_value AS t5_value,
                              fused_137.t3_tag AS t6_tag,
                              fused_137.t3_value AS t6_value
                            FROM
                              (
                                SELECT
                                  p138.t0_tag AS t0_tag,
                                  p138.t0_value AS t0_value,
                                  p138.t1_tag AS t1_tag,
                                  p138.t1_value AS t1_value,
                                  p139.t0_tag AS t2_tag,
                                  p139.t0_value AS t2_value,
                                  p139.t1_tag AS t3_tag,
                                  p139.t1_value AS t3_value,
                                  p139.t2_tag AS t4_tag,
                                  p139.t2_value AS t4_value
                                FROM
                                  (
                                    SELECT
                                      p140.t0_tag AS t0_tag,
                                      p140.t0_value AS t0_value,
                                      p140.t0_tag AS t1_tag,
                                      p140.t0_value AS t1_value
                                    FROM
                                      (
                                        SELECT
                                          d.t0_tag AS t0_tag,
                                          d.t0_value AS t0_value
                                        FROM
                                          pg_def_23 AS d
                                      ) AS p140
                                  ) AS p138
                                  CROSS JOIN LATERAL (
                                    SELECT
                                      d.t0_tag AS t0_tag,
                                      d.t0_value AS t0_value,
                                      d.t1_tag AS t1_tag,
                                      d.t1_value AS t1_value,
                                      d.t2_tag AS t2_tag,
                                      d.t2_value AS t2_value
                                    FROM
                                      pg_def_107 AS d
                                  ) AS p139
                              ) AS fused_137
                            WHERE
                              fused_137.t1_tag = fused_137.t4_tag
                              AND fused_137.t1_value = fused_137.t4_value
                          ) AS p135
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value
                            FROM
                              pg_def_141 AS d
                          ) AS p136
                      ) AS p134
                    WHERE
                      p134.t6_tag = p134.t7_tag
                      AND p134.t6_value = p134.t7_value
                  ) AS p132
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_110 AS d
                  ) AS p133
              ) AS fused_131
            WHERE
              fused_131.t1_tag = fused_131.t9_tag
              AND fused_131.t1_value = fused_131.t9_value
              AND fused_131.t1_tag = 'identity:Organization'
          )
          UNION ALL
          (
            SELECT
              fused_142.t6_tag AS t0_tag,
              fused_142.t6_value AS t0_value,
              'string'::text AS t1_tag,
              'folder_viewer'::text COLLATE "C" AS t1_value,
              fused_142.t5_tag AS t2_tag,
              fused_142.t5_value AS t2_value
            FROM
              (
                SELECT
                  p143.t0_tag AS t0_tag,
                  p143.t0_value AS t0_value,
                  p143.t1_tag AS t1_tag,
                  p143.t1_value AS t1_value,
                  p143.t2_tag AS t2_tag,
                  p143.t2_value AS t2_value,
                  p143.t3_tag AS t3_tag,
                  p143.t3_value AS t3_value,
                  p143.t4_tag AS t4_tag,
                  p143.t4_value AS t4_value,
                  p143.t5_tag AS t5_tag,
                  p143.t5_value AS t5_value,
                  p144.t0_tag AS t6_tag,
                  p144.t0_value AS t6_value,
                  p144.t1_tag AS t7_tag,
                  p144.t1_value AS t7_value
                FROM
                  (
                    SELECT
                      fused_145.t0_tag AS t0_tag,
                      fused_145.t0_value AS t0_value,
                      fused_145.t1_tag AS t1_tag,
                      fused_145.t1_value AS t1_value,
                      fused_145.t2_tag AS t2_tag,
                      fused_145.t2_value AS t2_value,
                      fused_145.t3_tag AS t3_tag,
                      fused_145.t3_value AS t3_value,
                      fused_145.t4_tag AS t4_tag,
                      fused_145.t4_value AS t4_value,
                      fused_145.t2_tag AS t5_tag,
                      fused_145.t2_value AS t5_value
                    FROM
                      (
                        SELECT
                          p146.t0_tag AS t0_tag,
                          p146.t0_value AS t0_value,
                          p146.t1_tag AS t1_tag,
                          p146.t1_value AS t1_value,
                          p147.t0_tag AS t2_tag,
                          p147.t0_value AS t2_value,
                          p147.t1_tag AS t3_tag,
                          p147.t1_value AS t3_value,
                          p147.t2_tag AS t4_tag,
                          p147.t2_value AS t4_value
                        FROM
                          (
                            SELECT
                              p148.t0_tag AS t0_tag,
                              p148.t0_value AS t0_value,
                              p148.t0_tag AS t1_tag,
                              p148.t0_value AS t1_value
                            FROM
                              (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value
                                FROM
                                  pg_def_23 AS d
                              ) AS p148
                          ) AS p146
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value,
                              d.t2_tag AS t2_tag,
                              d.t2_value AS t2_value
                            FROM
                              pg_def_107 AS d
                          ) AS p147
                      ) AS fused_145
                    WHERE
                      fused_145.t3_tag = 'string'::text
                      AND fused_145.t3_value = 'workspaces'::text
                      AND fused_145.t1_tag = fused_145.t4_tag
                      AND fused_145.t1_value = fused_145.t4_value
                  ) AS p143
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_149 AS d
                  ) AS p144
              ) AS fused_142
            WHERE
              fused_142.t1_tag = fused_142.t7_tag
              AND fused_142.t1_value = fused_142.t7_value
              AND fused_142.t1_tag = 'identity:Organization'
          )
          UNION ALL
          (
            SELECT
              fused_155.t5_tag AS t0_tag,
              fused_155.t5_value AS t0_value,
              'string'::text AS t1_tag,
              'folder_viewer'::text COLLATE "C" AS t1_value,
              fused_155.t4_tag AS t2_tag,
              fused_155.t4_value AS t2_value
            FROM
              (
                SELECT
                  p156.t0_tag AS t0_tag,
                  p156.t0_value AS t0_value,
                  p156.t1_tag AS t1_tag,
                  p156.t1_value AS t1_value,
                  p156.t2_tag AS t2_tag,
                  p156.t2_value AS t2_value,
                  p156.t3_tag AS t3_tag,
                  p156.t3_value AS t3_value,
                  p156.t4_tag AS t4_tag,
                  p156.t4_value AS t4_value,
                  p157.t0_tag AS t5_tag,
                  p157.t0_value AS t5_value,
                  p157.t1_tag AS t6_tag,
                  p157.t1_value AS t6_value
                FROM
                  (
                    SELECT
                      fused_158.t0_tag AS t0_tag,
                      fused_158.t0_value AS t0_value,
                      fused_158.t1_tag AS t1_tag,
                      fused_158.t1_value AS t1_value,
                      fused_158.t2_tag AS t2_tag,
                      fused_158.t2_value AS t2_value,
                      fused_158.t3_tag AS t3_tag,
                      fused_158.t3_value AS t3_value,
                      fused_158.t2_tag AS t4_tag,
                      fused_158.t2_value AS t4_value
                    FROM
                      (
                        SELECT
                          p159.t0_tag AS t0_tag,
                          p159.t0_value AS t0_value,
                          p159.t1_tag AS t1_tag,
                          p159.t1_value AS t1_value,
                          p160.t0_tag AS t2_tag,
                          p160.t0_value AS t2_value,
                          p160.t1_tag AS t3_tag,
                          p160.t1_value AS t3_value
                        FROM
                          (
                            SELECT
                              p161.t0_tag AS t0_tag,
                              p161.t0_value AS t0_value,
                              p161.t0_tag AS t1_tag,
                              p161.t0_value AS t1_value
                            FROM
                              (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value
                                FROM
                                  pg_def_23 AS d
                              ) AS p161
                          ) AS p159
                          CROSS JOIN LATERAL (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value
                            FROM
                              pg_def_162 AS d
                          ) AS p160
                      ) AS fused_158
                    WHERE
                      fused_158.t1_tag = fused_158.t3_tag
                      AND fused_158.t1_value = fused_158.t3_value
                  ) AS p156
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value,
                      d.t1_tag AS t1_tag,
                      d.t1_value AS t1_value
                    FROM
                      pg_def_110 AS d
                  ) AS p157
              ) AS fused_155
            WHERE
              fused_155.t1_tag = fused_155.t6_tag
              AND fused_155.t1_value = fused_155.t6_value
              AND fused_155.t1_tag = 'identity:Organization'
          )
        ) AS p42
      WHERE
        p42.t0_tag = 'identity:User'::text
        AND p42.t0_value = (
          CASE
            WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
          END
        )
    ),
    pg_def_165 AS (
      SELECT
        p166.t0_tag AS t0_tag,
        p166.t0_value AS t0_value,
        p166.t1_tag AS t1_tag,
        p166.t1_value AS t1_value
      FROM
        (
          SELECT
            p167.t0_tag AS t0_tag,
            p167.t0_value AS t0_value,
            p167.t1_tag AS t1_tag,
            p167.t1_value AS t1_value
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
                ) AS p168
            ) AS p167
        ) AS p166
      WHERE
        p166.t1_tag = 'string'::text
        AND p166.t1_value = $2::text
    ),
    pg_def_29 AS (
      SELECT
        p30.t0_tag AS t0_tag,
        p30.t0_value AS t0_value,
        p30.t1_tag AS t1_tag,
        p30.t1_value AS t1_value,
        p30.t2_tag AS t2_tag,
        p30.t2_value AS t2_value
      FROM
        (
          SELECT
            p31.t0_tag AS t0_tag,
            p31.t0_value AS t0_value,
            p31.t1_tag AS t1_tag,
            p31.t1_value AS t1_value,
            p31.t2_tag AS t2_tag,
            p31.t2_value AS t2_value
          FROM
            (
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
                    fused_33.t7_tag AS t0_tag,
                    fused_33.t7_value AS t0_value,
                    fused_33.t10_tag AS t1_tag,
                    fused_33.t10_value AS t1_value,
                    fused_33.t2_tag AS t2_tag,
                    fused_33.t2_value AS t2_value
                  FROM
                    (
                      SELECT
                        p34.t0_tag AS t0_tag,
                        p34.t0_value AS t0_value,
                        p34.t1_tag AS t1_tag,
                        p34.t1_value AS t1_value,
                        p34.t2_tag AS t2_tag,
                        p34.t2_value AS t2_value,
                        p34.t3_tag AS t3_tag,
                        p34.t3_value AS t3_value,
                        p34.t4_tag AS t4_tag,
                        p34.t4_value AS t4_value,
                        p34.t5_tag AS t5_tag,
                        p34.t5_value AS t5_value,
                        p34.t6_tag AS t6_tag,
                        p34.t6_value AS t6_value,
                        p34.t7_tag AS t7_tag,
                        p34.t7_value AS t7_value,
                        p34.t8_tag AS t8_tag,
                        p34.t8_value AS t8_value,
                        p35.t0_tag AS t9_tag,
                        p35.t0_value AS t9_value,
                        p35.t1_tag AS t10_tag,
                        p35.t1_value AS t10_value
                      FROM
                        (
                          SELECT
                            fused_36.t0_tag AS t0_tag,
                            fused_36.t0_value AS t0_value,
                            fused_36.t1_tag AS t1_tag,
                            fused_36.t1_value AS t1_value,
                            fused_36.t2_tag AS t2_tag,
                            fused_36.t2_value AS t2_value,
                            fused_36.t3_tag AS t3_tag,
                            fused_36.t3_value AS t3_value,
                            fused_36.t4_tag AS t4_tag,
                            fused_36.t4_value AS t4_value,
                            fused_36.t5_tag AS t5_tag,
                            fused_36.t5_value AS t5_value,
                            fused_36.t6_tag AS t6_tag,
                            fused_36.t6_value AS t6_value,
                            fused_36.t4_tag AS t7_tag,
                            fused_36.t4_value AS t7_value,
                            fused_36.t5_tag AS t8_tag,
                            fused_36.t5_value AS t8_value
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
                                p38.t0_tag AS t4_tag,
                                p38.t0_value AS t4_value,
                                p38.t1_tag AS t5_tag,
                                p38.t1_value AS t5_value,
                                p38.t2_tag AS t6_tag,
                                p38.t2_value AS t6_value
                              FROM
                                (
                                  SELECT
                                    fused_39.t0_tag AS t0_tag,
                                    fused_39.t0_value AS t0_value,
                                    fused_39.t1_tag AS t1_tag,
                                    fused_39.t1_value AS t1_value,
                                    fused_39.t0_tag AS t2_tag,
                                    fused_39.t0_value AS t2_value,
                                    fused_39.t1_tag AS t3_tag,
                                    fused_39.t1_value AS t3_value
                                  FROM
                                    (
                                      SELECT
                                        d.t0_tag AS t0_tag,
                                        d.t0_value AS t0_value,
                                        d.t1_tag AS t1_tag,
                                        d.t1_value AS t1_value
                                      FROM
                                        pg_def_40 AS d
                                    ) AS fused_39
                                ) AS p37
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value,
                                    d.t1_tag AS t1_tag,
                                    d.t1_value AS t1_value,
                                    d.t2_tag AS t2_tag,
                                    d.t2_value AS t2_value
                                  FROM
                                    pg_def_41 AS d
                                ) AS p38
                            ) AS fused_36
                          WHERE
                            fused_36.t3_tag = fused_36.t6_tag
                            AND fused_36.t3_value = fused_36.t6_value
                        ) AS p34
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value
                          FROM
                            pg_def_165 AS d
                        ) AS p35
                    ) AS fused_33
                  WHERE
                    fused_33.t8_tag = fused_33.t9_tag
                    AND fused_33.t8_value = fused_33.t9_value
                    AND fused_33.t7_tag = 'identity:User'
                    AND fused_33.t10_tag = 'string'
                    AND fused_33.t2_tag = 'identity:Item'
                ) AS p32
            ) AS p31
          WHERE
            p31.t0_tag = 'identity:User'::text
            AND p31.t0_value = (
              CASE
                WHEN $1::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $1::text::uuid
              END
            )
        ) AS p30
      WHERE
        p30.t1_tag = 'string'::text
        AND p30.t1_value = $2::text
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
                    fused_13.t3_tag AS t0_tag,
                    fused_13.t3_value AS t0_value,
                    fused_13.t8_tag AS t1_tag,
                    fused_13.t8_value AS t1_value,
                    fused_13.t6_tag AS t2_tag,
                    fused_13.t6_value AS t2_value
                  FROM
                    (
                      SELECT
                        p14.t0_tag AS t0_tag,
                        p14.t0_value AS t0_value,
                        p14.t1_tag AS t1_tag,
                        p14.t1_value AS t1_value,
                        p14.t2_tag AS t2_tag,
                        p14.t2_value AS t2_value,
                        p14.t3_tag AS t3_tag,
                        p14.t3_value AS t3_value,
                        p14.t4_tag AS t4_tag,
                        p14.t4_value AS t4_value,
                        p14.t5_tag AS t5_tag,
                        p14.t5_value AS t5_value,
                        p14.t6_tag AS t6_tag,
                        p14.t6_value AS t6_value,
                        p15.t0_tag AS t7_tag,
                        p15.t0_value AS t7_value,
                        p15.t1_tag AS t8_tag,
                        p15.t1_value AS t8_value,
                        p15.t2_tag AS t9_tag,
                        p15.t2_value AS t9_value
                      FROM
                        (
                          SELECT
                            fused_16.t0_tag AS t0_tag,
                            fused_16.t0_value AS t0_value,
                            fused_16.t1_tag AS t1_tag,
                            fused_16.t1_value AS t1_value,
                            fused_16.t2_tag AS t2_tag,
                            fused_16.t2_value AS t2_value,
                            fused_16.t3_tag AS t3_tag,
                            fused_16.t3_value AS t3_value,
                            fused_16.t4_tag AS t4_tag,
                            fused_16.t4_value AS t4_value,
                            fused_16.t5_tag AS t5_tag,
                            fused_16.t5_value AS t5_value,
                            fused_16.t4_tag AS t6_tag,
                            fused_16.t4_value AS t6_value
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
                                p18.t0_tag AS t4_tag,
                                p18.t0_value AS t4_value,
                                p18.t1_tag AS t5_tag,
                                p18.t1_value AS t5_value
                              FROM
                                (
                                  SELECT
                                    p19.t0_tag AS t0_tag,
                                    p19.t0_value AS t0_value,
                                    p19.t1_tag AS t1_tag,
                                    p19.t1_value AS t1_value,
                                    p19.t2_tag AS t2_tag,
                                    p19.t2_value AS t2_value,
                                    p19.t2_tag AS t3_tag,
                                    p19.t2_value AS t3_value
                                  FROM
                                    (
                                      SELECT
                                        p20.t0_tag AS t0_tag,
                                        p20.t0_value AS t0_value,
                                        p20.t1_tag AS t1_tag,
                                        p20.t1_value AS t1_value,
                                        p21.t0_tag AS t2_tag,
                                        p21.t0_value AS t2_value
                                      FROM
                                        (
                                          SELECT
                                            p22.t0_tag AS t0_tag,
                                            p22.t0_value AS t0_value,
                                            p22.t0_tag AS t1_tag,
                                            p22.t0_value AS t1_value
                                          FROM
                                            (
                                              SELECT
                                                d.t0_tag AS t0_tag,
                                                d.t0_value AS t0_value
                                              FROM
                                                pg_def_23 AS d
                                            ) AS p22
                                        ) AS p20
                                        CROSS JOIN LATERAL (
                                          SELECT
                                            d.t0_tag AS t0_tag,
                                            d.t0_value AS t0_value
                                          FROM
                                            pg_def_24 AS d
                                        ) AS p21
                                    ) AS p19
                                ) AS p17
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value,
                                    d.t1_tag AS t1_tag,
                                    d.t1_value AS t1_value
                                  FROM
                                    pg_def_26 AS d
                                ) AS p18
                            ) AS fused_16
                          WHERE
                            fused_16.t1_tag = fused_16.t5_tag
                            AND fused_16.t1_value = fused_16.t5_value
                        ) AS p14
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_29 AS d
                        ) AS p15
                    ) AS fused_13
                  WHERE
                    fused_13.t3_tag = fused_13.t7_tag
                    AND fused_13.t3_value = fused_13.t7_value
                    AND fused_13.t6_tag = fused_13.t9_tag
                    AND fused_13.t6_value = fused_13.t9_value
                    AND fused_13.t1_tag = 'identity:Organization'
                ) AS p12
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
    pg_def_182 AS (
      SELECT
        p183.t0_tag AS t0_tag,
        p183.t0_value AS t0_value
      FROM
        (
          SELECT
            'identity:User'::text AS t0_tag,
            s."user_id" AS t0_value
          FROM
            "public"."suspended_users" AS s
          WHERE
            s."user_id" IS NOT NULL
        ) AS p183
      WHERE
        p183.t0_tag = 'identity:User'::text
        AND p183.t0_value = (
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
                                p170.t7_tag AS t3_tag,
                                p170.t7_value AS t3_value,
                                p170.t8_tag AS t4_tag,
                                p170.t8_value AS t4_value,
                                p170.t9_tag AS t5_tag,
                                p170.t9_value AS t5_value
                              FROM
                                (
                                  SELECT
                                    p171.t0_tag AS t0_tag,
                                    p171.t0_value AS t0_value,
                                    p171.t1_tag AS t1_tag,
                                    p171.t1_value AS t1_value,
                                    p171.t2_tag AS t2_tag,
                                    p171.t2_value AS t2_value,
                                    p171.t3_tag AS t3_tag,
                                    p171.t3_value AS t3_value,
                                    p171.t4_tag AS t4_tag,
                                    p171.t4_value AS t4_value,
                                    p171.t5_tag AS t5_tag,
                                    p171.t5_value AS t5_value,
                                    p171.t6_tag AS t6_tag,
                                    p171.t6_value AS t6_value,
                                    p171.t7_tag AS t7_tag,
                                    p171.t7_value AS t7_value,
                                    p171.t8_tag AS t8_tag,
                                    p171.t8_value AS t8_value,
                                    p171.t5_tag AS t9_tag,
                                    p171.t5_value AS t9_value
                                  FROM
                                    (
                                      SELECT
                                        p172.t0_tag AS t0_tag,
                                        p172.t0_value AS t0_value,
                                        p172.t1_tag AS t1_tag,
                                        p172.t1_value AS t1_value,
                                        p172.t2_tag AS t2_tag,
                                        p172.t2_value AS t2_value,
                                        p172.t3_tag AS t3_tag,
                                        p172.t3_value AS t3_value,
                                        p172.t4_tag AS t4_tag,
                                        p172.t4_value AS t4_value,
                                        p172.t5_tag AS t5_tag,
                                        p172.t5_value AS t5_value,
                                        p172.t6_tag AS t6_tag,
                                        p172.t6_value AS t6_value,
                                        p172.t7_tag AS t7_tag,
                                        p172.t7_value AS t7_value,
                                        p172.t4_tag AS t8_tag,
                                        p172.t4_value AS t8_value
                                      FROM
                                        (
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
                                            p173.t5_value AS t5_value,
                                            p173.t6_tag AS t6_tag,
                                            p173.t6_value AS t6_value,
                                            p173.t3_tag AS t7_tag,
                                            p173.t3_value AS t7_value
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
                                                p174.t5_value AS t5_value,
                                                p174.t6_tag AS t6_tag,
                                                p174.t6_value AS t6_value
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
                                                    p175.t5_value AS t5_value,
                                                    p175.t6_tag AS t6_tag,
                                                    p175.t6_value AS t6_value
                                                  FROM
                                                    (
                                                      SELECT
                                                        p176.t0_tag AS t0_tag,
                                                        p176.t0_value AS t0_value,
                                                        p176.t1_tag AS t1_tag,
                                                        p176.t1_value AS t1_value,
                                                        p176.t2_tag AS t2_tag,
                                                        p176.t2_value AS t2_value,
                                                        p176.t3_tag AS t3_tag,
                                                        p176.t3_value AS t3_value,
                                                        p176.t4_tag AS t4_tag,
                                                        p176.t4_value AS t4_value,
                                                        p176.t5_tag AS t5_tag,
                                                        p176.t5_value AS t5_value,
                                                        p177.t0_tag AS t6_tag,
                                                        p177.t0_value AS t6_value
                                                      FROM
                                                        (
                                                          SELECT
                                                            p178.t0_tag AS t0_tag,
                                                            p178.t0_value AS t0_value,
                                                            p178.t1_tag AS t1_tag,
                                                            p178.t1_value AS t1_value,
                                                            p178.t2_tag AS t2_tag,
                                                            p178.t2_value AS t2_value,
                                                            p178.t3_tag AS t3_tag,
                                                            p178.t3_value AS t3_value,
                                                            p178.t4_tag AS t4_tag,
                                                            p178.t4_value AS t4_value,
                                                            p178.t2_tag AS t5_tag,
                                                            p178.t2_value AS t5_value
                                                          FROM
                                                            (
                                                              SELECT
                                                                p179.t0_tag AS t0_tag,
                                                                p179.t0_value AS t0_value,
                                                                p179.t1_tag AS t1_tag,
                                                                p179.t1_value AS t1_value,
                                                                p179.t2_tag AS t2_tag,
                                                                p179.t2_value AS t2_value,
                                                                p179.t3_tag AS t3_tag,
                                                                p179.t3_value AS t3_value,
                                                                p179.t1_tag AS t4_tag,
                                                                p179.t1_value AS t4_value
                                                              FROM
                                                                (
                                                                  SELECT
                                                                    p180.t0_tag AS t0_tag,
                                                                    p180.t0_value AS t0_value,
                                                                    p180.t1_tag AS t1_tag,
                                                                    p180.t1_value AS t1_value,
                                                                    p180.t2_tag AS t2_tag,
                                                                    p180.t2_value AS t2_value,
                                                                    p180.t0_tag AS t3_tag,
                                                                    p180.t0_value AS t3_value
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
                                                                        ) AS p181
                                                                    ) AS p180
                                                                ) AS p179
                                                            ) AS p178
                                                        ) AS p176
                                                        CROSS JOIN LATERAL (
                                                          SELECT
                                                            d.t0_tag AS t0_tag,
                                                            d.t0_value AS t0_value
                                                          FROM
                                                            pg_def_182 AS d
                                                        ) AS p177
                                                    ) AS p175
                                                  WHERE
                                                    p175.t3_tag = p175.t6_tag
                                                    AND p175.t6_value = (
                                                      CASE
                                                        WHEN p175.t3_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN p175.t3_value::uuid
                                                      END
                                                    )
                                                ) AS p174
                                              WHERE
                                                p174.t3_tag = 'identity:User'
                                            ) AS p173
                                        ) AS p172
                                    ) AS p171
                                ) AS p170
                            ) AS p169
                        )
                    ) AS fused_3
                ) AS p2
            ) AS p1
          WHERE
            p1.t3_tag = 'identity:Item'
        ) AS p0
    ) AS result
)
-- Parameters: ["00000000-0000-0000-0000-000000000091","edit","{\"00000000-0000-0000-0000-000000000098\"}"]
-- Parameter origins: [{"kind":"query-slot","querySlot":"query-slot:0","type":{"kind":"identity","type":"User"},"encodedComponent":"text"},{"kind":"query-slot","querySlot":"query-slot:1","type":{"kind":"constant","valueType":"string"},"encodedComponent":"text"},{"kind":"context-array","predicate":"verdict_runtime_org_id","tags":["identity:Organization"],"argumentPosition":0,"arrayComponent":"value"}]
