SELECT DISTINCT
  *
FROM
  (
    WITH RECURSIVE
      pg_def_16 AS (
        SELECT DISTINCT
          'identity:Organization'::text AS t0_tag,
          incoming.v0 AS t0_value
        FROM
          unnest($1::uuid[]) AS incoming (v0)
      ),
      pg_def_17 AS (
        SELECT DISTINCT
          'identity:User'::text AS t0_tag,
          s."user_id" AS t0_value
        FROM
          "public"."active_users" AS s
        WHERE
          s."user_id" IS NOT NULL
      ),
      pg_def_22 AS (
        SELECT
          'identity:Organization'::text AS t0_tag,
          incoming.v0 AS t0_value
        FROM
          unnest($1::uuid[]) AS incoming (v0)
      ),
      pg_def_18 AS (
        SELECT
          p19.t0_tag AS t0_tag,
          p19.t0_value AS t0_value,
          p19.t1_tag AS t1_tag,
          p19.t1_value AS t1_value
        FROM
          (
            SELECT
              p20.t0_tag AS t0_tag,
              p20.t0_value AS t0_value,
              p20.t1_tag AS t1_tag,
              p20.t1_value AS t1_value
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
              ) AS p20
            WHERE
              EXISTS (
                SELECT
                  p21.t0_tag AS t0_tag,
                  p21.t0_value AS t0_value
                FROM
                  (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_22 AS d
                  ) AS p21
                WHERE
                  p21.t0_tag = p20.t1_tag
                  AND p21.t0_value = p20.t1_value
              )
          ) AS p19
        WHERE
          p19.t0_tag = 'identity:Item'::text
          AND p19.t0_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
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
              s."descendant_id" AS t0_value,
              'identity:Item'::text AS t1_tag,
              s."ancestor_id" AS t1_value
            FROM
              "public"."item_lineage" AS s
            WHERE
              s."descendant_id" IS NOT NULL
              AND s."ancestor_id" IS NOT NULL
          ) AS p32
        WHERE
          p32.t0_tag = 'identity:Item'::text
          AND p32.t0_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
      ),
      pg_def_38 AS (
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
      ),
      pg_def_39 AS (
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
      pg_def_50 AS (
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
      pg_def_51 AS (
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
      ),
      pg_def_52 AS (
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
      pg_def_63 AS (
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
      pg_def_64 AS (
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
      pg_def_65 AS (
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
      ),
      pg_def_73 AS (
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
      pg_def_74 AS (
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
      pg_def_83 AS (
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
      ),
      pg_def_85 AS (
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
      ),
      pg_def_93 AS (
        SELECT
          p94.t0_tag AS t0_tag,
          p94.t0_value AS t0_value,
          p94.t1_tag AS t1_tag,
          p94.t1_value AS t1_value,
          p94.t2_tag AS t2_tag,
          p94.t2_value AS t2_value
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
          ) AS p94
        WHERE
          EXISTS (
            SELECT
              p95.t0_tag AS t0_tag,
              p95.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_22 AS d
              ) AS p95
            WHERE
              p95.t0_tag = p94.t2_tag
              AND p95.t0_value = p94.t2_value
          )
      ),
      pg_def_102 AS (
        SELECT
          p103.t0_tag AS t0_tag,
          p103.t0_value AS t0_value,
          p103.t1_tag AS t1_tag,
          p103.t1_value AS t1_value,
          p103.t2_tag AS t2_tag,
          p103.t2_value AS t2_value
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
          ) AS p103
        WHERE
          EXISTS (
            SELECT
              p104.t0_tag AS t0_tag,
              p104.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_22 AS d
              ) AS p104
            WHERE
              p104.t0_tag = p103.t2_tag
              AND p104.t0_value = p103.t2_value
          )
      ),
      pg_def_105 AS (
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
      pg_def_96 AS (
        SELECT
          p97.t0_tag AS t0_tag,
          p97.t0_value AS t0_value,
          p97.t1_tag AS t1_tag,
          p97.t1_value AS t1_value
        FROM
          (
            SELECT
              fused_98.t3_tag AS t0_tag,
              fused_98.t3_value AS t0_value,
              fused_98.t5_tag AS t1_tag,
              fused_98.t5_value AS t1_value
            FROM
              (
                SELECT
                  p99.t0_tag AS t0_tag,
                  p99.t0_value AS t0_value,
                  p99.t1_tag AS t1_tag,
                  p99.t1_value AS t1_value,
                  p99.t2_tag AS t2_tag,
                  p99.t2_value AS t2_value,
                  p99.t3_tag AS t3_tag,
                  p99.t3_value AS t3_value,
                  p99.t4_tag AS t4_tag,
                  p99.t4_value AS t4_value,
                  p99.t5_tag AS t5_tag,
                  p99.t5_value AS t5_value,
                  p100.t0_tag AS t6_tag,
                  p100.t0_value AS t6_value
                FROM
                  (
                    SELECT
                      fused_101.t0_tag AS t0_tag,
                      fused_101.t0_value AS t0_value,
                      fused_101.t1_tag AS t1_tag,
                      fused_101.t1_value AS t1_value,
                      fused_101.t2_tag AS t2_tag,
                      fused_101.t2_value AS t2_value,
                      fused_101.t0_tag AS t3_tag,
                      fused_101.t0_value AS t3_value,
                      fused_101.t1_tag AS t4_tag,
                      fused_101.t1_value AS t4_value,
                      fused_101.t2_tag AS t5_tag,
                      fused_101.t2_value AS t5_value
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
                          pg_def_102 AS d
                      ) AS fused_101
                  ) AS p99
                  CROSS JOIN LATERAL (
                    SELECT
                      d.t0_tag AS t0_tag,
                      d.t0_value AS t0_value
                    FROM
                      pg_def_105 AS d
                  ) AS p100
              ) AS fused_98
            WHERE
              fused_98.t4_tag = fused_98.t6_tag
              AND fused_98.t4_value = fused_98.t6_value
          ) AS p97
        WHERE
          EXISTS (
            SELECT
              p106.t0_tag AS t0_tag,
              p106.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_22 AS d
              ) AS p106
            WHERE
              p106.t0_tag = p97.t1_tag
              AND p106.t0_value = p97.t1_value
          )
      ),
      pg_def_124 AS (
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
      pg_def_132 AS (
        SELECT
          p133.t0_tag AS t0_tag,
          p133.t0_value AS t0_value,
          p133.t1_tag AS t1_tag,
          p133.t1_value AS t1_value
        FROM
          (
            SELECT
              fused_134.t0_tag AS t0_tag,
              fused_134.t0_value AS t0_value,
              fused_134.t2_tag AS t1_tag,
              fused_134.t2_value AS t1_value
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
                  pg_def_102 AS d
              ) AS fused_134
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
                  pg_def_22 AS d
              ) AS p135
            WHERE
              p135.t0_tag = p133.t1_tag
              AND p135.t0_value = p133.t1_value
          )
      ),
      pg_def_143 AS (
        SELECT
          p144.t0_tag AS t0_tag,
          p144.t0_value AS t0_value,
          p144.t1_tag AS t1_tag,
          p144.t1_value AS t1_value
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
          ) AS p144
        WHERE
          EXISTS (
            SELECT
              p145.t0_tag AS t0_tag,
              p145.t0_value AS t0_value
            FROM
              (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value
                FROM
                  pg_def_22 AS d
              ) AS p145
            WHERE
              p145.t0_tag = p144.t1_tag
              AND p145.t0_value = p144.t1_value
          )
      ),
      pg_def_33 AS (
        (
          SELECT
            fused_34.t3_tag AS t0_tag,
            fused_34.t3_value AS t0_value,
            fused_34.t4_tag AS t1_tag,
            fused_34.t4_value AS t1_value,
            fused_34.t5_tag AS t2_tag,
            fused_34.t5_value AS t2_value
          FROM
            (
              SELECT
                p35.t0_tag AS t0_tag,
                p35.t0_value AS t0_value,
                p35.t1_tag AS t1_tag,
                p35.t1_value AS t1_value,
                p35.t2_tag AS t2_tag,
                p35.t2_value AS t2_value,
                p35.t3_tag AS t3_tag,
                p35.t3_value AS t3_value,
                p35.t4_tag AS t4_tag,
                p35.t4_value AS t4_value,
                p35.t5_tag AS t5_tag,
                p35.t5_value AS t5_value,
                p36.t0_tag AS t6_tag,
                p36.t0_value AS t6_value
              FROM
                (
                  SELECT
                    fused_37.t0_tag AS t0_tag,
                    fused_37.t0_value AS t0_value,
                    fused_37.t1_tag AS t1_tag,
                    fused_37.t1_value AS t1_value,
                    fused_37.t2_tag AS t2_tag,
                    fused_37.t2_value AS t2_value,
                    fused_37.t0_tag AS t3_tag,
                    fused_37.t0_value AS t3_value,
                    fused_37.t1_tag AS t4_tag,
                    fused_37.t1_value AS t4_value,
                    fused_37.t2_tag AS t5_tag,
                    fused_37.t2_value AS t5_value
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
                        pg_def_38 AS d
                    ) AS fused_37
                ) AS p35
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_39 AS d
                ) AS p36
            ) AS fused_34
          WHERE
            fused_34.t4_tag = fused_34.t6_tag
            AND fused_34.t4_value = fused_34.t6_value
        )
        UNION ALL
        (
          SELECT
            fused_40.t10_tag AS t0_tag,
            fused_40.t10_value AS t0_value,
            fused_40.t4_tag AS t1_tag,
            fused_40.t4_value AS t1_value,
            fused_40.t3_tag AS t2_tag,
            fused_40.t3_value AS t2_value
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
                p41.t6_tag AS t6_tag,
                p41.t6_value AS t6_value,
                p41.t7_tag AS t7_tag,
                p41.t7_value AS t7_value,
                p41.t8_tag AS t8_tag,
                p41.t8_value AS t8_value,
                p41.t9_tag AS t9_tag,
                p41.t9_value AS t9_value,
                p41.t10_tag AS t10_tag,
                p41.t10_value AS t10_value,
                p41.t11_tag AS t11_tag,
                p41.t11_value AS t11_value,
                p42.t0_tag AS t12_tag,
                p42.t0_value AS t12_value
              FROM
                (
                  SELECT
                    fused_43.t0_tag AS t0_tag,
                    fused_43.t0_value AS t0_value,
                    fused_43.t1_tag AS t1_tag,
                    fused_43.t1_value AS t1_value,
                    fused_43.t2_tag AS t2_tag,
                    fused_43.t2_value AS t2_value,
                    fused_43.t3_tag AS t3_tag,
                    fused_43.t3_value AS t3_value,
                    fused_43.t4_tag AS t4_tag,
                    fused_43.t4_value AS t4_value,
                    fused_43.t5_tag AS t5_tag,
                    fused_43.t5_value AS t5_value,
                    fused_43.t6_tag AS t6_tag,
                    fused_43.t6_value AS t6_value,
                    fused_43.t7_tag AS t7_tag,
                    fused_43.t7_value AS t7_value,
                    fused_43.t8_tag AS t8_tag,
                    fused_43.t8_value AS t8_value,
                    fused_43.t9_tag AS t9_tag,
                    fused_43.t9_value AS t9_value,
                    fused_43.t7_tag AS t10_tag,
                    fused_43.t7_value AS t10_value,
                    fused_43.t8_tag AS t11_tag,
                    fused_43.t8_value AS t11_value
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
                        p44.t6_tag AS t6_tag,
                        p44.t6_value AS t6_value,
                        p45.t0_tag AS t7_tag,
                        p45.t0_value AS t7_value,
                        p45.t1_tag AS t8_tag,
                        p45.t1_value AS t8_value,
                        p45.t2_tag AS t9_tag,
                        p45.t2_value AS t9_value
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
                            p46.t6_value AS t6_value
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
                                    pg_def_39 AS d
                                ) AS p48
                            ) AS p46
                          WHERE
                            p46.t4_tag = p46.t6_tag
                            AND p46.t4_value = p46.t6_value
                        ) AS p44
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_51 AS d
                        ) AS p45
                    ) AS fused_43
                  WHERE
                    fused_43.t5_tag = fused_43.t9_tag
                    AND fused_43.t5_value = fused_43.t9_value
                ) AS p41
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_52 AS d
                ) AS p42
            ) AS fused_40
          WHERE
            fused_40.t11_tag = fused_40.t12_tag
            AND fused_40.t11_value = fused_40.t12_value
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
                p55.t0_tag AS t10_tag,
                p55.t0_value AS t10_value,
                p55.t1_tag AS t11_tag,
                p55.t1_value AS t11_value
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
                    fused_56.t7_tag AS t9_tag,
                    fused_56.t7_value AS t9_value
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
                        p58.t1_value AS t8_value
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
                                    pg_def_39 AS d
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
                            d.t1_value AS t1_value
                          FROM
                            pg_def_64 AS d
                        ) AS p58
                    ) AS fused_56
                  WHERE
                    fused_56.t5_tag = fused_56.t8_tag
                    AND fused_56.t5_value = fused_56.t8_value
                ) AS p54
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_65 AS d
                ) AS p55
            ) AS fused_53
          WHERE
            fused_53.t9_tag = fused_53.t11_tag
            AND fused_53.t9_value = fused_53.t11_value
        )
        UNION ALL
        (
          SELECT
            fused_66.t7_tag AS t0_tag,
            fused_66.t7_value AS t0_value,
            'string'::text AS t1_tag,
            'editor'::text COLLATE "C" AS t1_value,
            fused_66.t2_tag AS t2_tag,
            fused_66.t2_value AS t2_value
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
                p67.t6_value AS t6_value,
                p67.t7_tag AS t7_tag,
                p67.t7_value AS t7_value,
                p67.t8_tag AS t8_tag,
                p67.t8_value AS t8_value,
                p68.t0_tag AS t9_tag,
                p68.t0_value AS t9_value
              FROM
                (
                  SELECT
                    fused_69.t0_tag AS t0_tag,
                    fused_69.t0_value AS t0_value,
                    fused_69.t1_tag AS t1_tag,
                    fused_69.t1_value AS t1_value,
                    fused_69.t2_tag AS t2_tag,
                    fused_69.t2_value AS t2_value,
                    fused_69.t3_tag AS t3_tag,
                    fused_69.t3_value AS t3_value,
                    fused_69.t4_tag AS t4_tag,
                    fused_69.t4_value AS t4_value,
                    fused_69.t5_tag AS t5_tag,
                    fused_69.t5_value AS t5_value,
                    fused_69.t6_tag AS t6_tag,
                    fused_69.t6_value AS t6_value,
                    fused_69.t4_tag AS t7_tag,
                    fused_69.t4_value AS t7_value,
                    fused_69.t5_tag AS t8_tag,
                    fused_69.t5_value AS t8_value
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
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value,
                                d.t1_tag AS t1_tag,
                                d.t1_value AS t1_value
                              FROM
                                pg_def_73 AS d
                            ) AS fused_72
                        ) AS p70
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_51 AS d
                        ) AS p71
                    ) AS fused_69
                  WHERE
                    fused_69.t3_tag = fused_69.t6_tag
                    AND fused_69.t3_value = fused_69.t6_value
                ) AS p67
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value
                  FROM
                    pg_def_74 AS d
                ) AS p68
            ) AS fused_66
          WHERE
            fused_66.t8_tag = fused_66.t9_tag
            AND fused_66.t8_value = fused_66.t9_value
        )
        UNION ALL
        (
          SELECT
            fused_75.t7_tag AS t0_tag,
            fused_75.t7_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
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
                                pg_def_73 AS d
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
                            pg_def_51 AS d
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
                    pg_def_52 AS d
                ) AS p77
            ) AS fused_75
          WHERE
            fused_75.t8_tag = fused_75.t9_tag
            AND fused_75.t8_value = fused_75.t9_value
        )
        UNION ALL
        (
          SELECT
            fused_82.t1_tag AS t0_tag,
            fused_82.t1_value AS t0_value,
            'string'::text AS t1_tag,
            'editor'::text COLLATE "C" AS t1_value,
            fused_82.t0_tag AS t2_tag,
            fused_82.t0_value AS t2_value
          FROM
            (
              SELECT
                d.t0_tag AS t0_tag,
                d.t0_value AS t0_value,
                d.t1_tag AS t1_tag,
                d.t1_value AS t1_value
              FROM
                pg_def_83 AS d
            ) AS fused_82
        )
        UNION ALL
        (
          SELECT
            fused_84.t1_tag AS t0_tag,
            fused_84.t1_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_84.t0_tag AS t2_tag,
            fused_84.t0_value AS t2_value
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
        )
        UNION ALL
        (
          SELECT
            fused_86.t6_tag AS t0_tag,
            fused_86.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'viewer'::text COLLATE "C" AS t1_value,
            fused_86.t5_tag AS t2_tag,
            fused_86.t5_value AS t2_value
          FROM
            (
              SELECT
                p87.t0_tag AS t0_tag,
                p87.t0_value AS t0_value,
                p87.t1_tag AS t1_tag,
                p87.t1_value AS t1_value,
                p87.t2_tag AS t2_tag,
                p87.t2_value AS t2_value,
                p87.t3_tag AS t3_tag,
                p87.t3_value AS t3_value,
                p87.t4_tag AS t4_tag,
                p87.t4_value AS t4_value,
                p87.t5_tag AS t5_tag,
                p87.t5_value AS t5_value,
                p88.t0_tag AS t6_tag,
                p88.t0_value AS t6_value,
                p88.t1_tag AS t7_tag,
                p88.t1_value AS t7_value
              FROM
                (
                  SELECT
                    fused_89.t0_tag AS t0_tag,
                    fused_89.t0_value AS t0_value,
                    fused_89.t1_tag AS t1_tag,
                    fused_89.t1_value AS t1_value,
                    fused_89.t2_tag AS t2_tag,
                    fused_89.t2_value AS t2_value,
                    fused_89.t3_tag AS t3_tag,
                    fused_89.t3_value AS t3_value,
                    fused_89.t4_tag AS t4_tag,
                    fused_89.t4_value AS t4_value,
                    fused_89.t2_tag AS t5_tag,
                    fused_89.t2_value AS t5_value
                  FROM
                    (
                      SELECT
                        p90.t0_tag AS t0_tag,
                        p90.t0_value AS t0_value,
                        p90.t1_tag AS t1_tag,
                        p90.t1_value AS t1_value,
                        p91.t0_tag AS t2_tag,
                        p91.t0_value AS t2_value,
                        p91.t1_tag AS t3_tag,
                        p91.t1_value AS t3_value,
                        p91.t2_tag AS t4_tag,
                        p91.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p92.t0_tag AS t0_tag,
                            p92.t0_value AS t0_value,
                            p92.t0_tag AS t1_tag,
                            p92.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_16 AS d
                            ) AS p92
                        ) AS p90
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_93 AS d
                        ) AS p91
                    ) AS fused_89
                  WHERE
                    fused_89.t3_tag = 'string'::text
                    AND fused_89.t3_value = 'org_files'::text
                    AND fused_89.t1_tag = fused_89.t4_tag
                    AND fused_89.t1_value = fused_89.t4_value
                ) AS p87
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_96 AS d
                ) AS p88
            ) AS fused_86
          WHERE
            fused_86.t1_tag = fused_86.t7_tag
            AND fused_86.t1_value = fused_86.t7_value
            AND fused_86.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_107.t6_tag AS t0_tag,
            fused_107.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'editor'::text COLLATE "C" AS t1_value,
            fused_107.t5_tag AS t2_tag,
            fused_107.t5_value AS t2_value
          FROM
            (
              SELECT
                p108.t0_tag AS t0_tag,
                p108.t0_value AS t0_value,
                p108.t1_tag AS t1_tag,
                p108.t1_value AS t1_value,
                p108.t2_tag AS t2_tag,
                p108.t2_value AS t2_value,
                p108.t3_tag AS t3_tag,
                p108.t3_value AS t3_value,
                p108.t4_tag AS t4_tag,
                p108.t4_value AS t4_value,
                p108.t5_tag AS t5_tag,
                p108.t5_value AS t5_value,
                p109.t0_tag AS t6_tag,
                p109.t0_value AS t6_value,
                p109.t1_tag AS t7_tag,
                p109.t1_value AS t7_value
              FROM
                (
                  SELECT
                    fused_110.t0_tag AS t0_tag,
                    fused_110.t0_value AS t0_value,
                    fused_110.t1_tag AS t1_tag,
                    fused_110.t1_value AS t1_value,
                    fused_110.t2_tag AS t2_tag,
                    fused_110.t2_value AS t2_value,
                    fused_110.t3_tag AS t3_tag,
                    fused_110.t3_value AS t3_value,
                    fused_110.t4_tag AS t4_tag,
                    fused_110.t4_value AS t4_value,
                    fused_110.t2_tag AS t5_tag,
                    fused_110.t2_value AS t5_value
                  FROM
                    (
                      SELECT
                        p111.t0_tag AS t0_tag,
                        p111.t0_value AS t0_value,
                        p111.t1_tag AS t1_tag,
                        p111.t1_value AS t1_value,
                        p112.t0_tag AS t2_tag,
                        p112.t0_value AS t2_value,
                        p112.t1_tag AS t3_tag,
                        p112.t1_value AS t3_value,
                        p112.t2_tag AS t4_tag,
                        p112.t2_value AS t4_value
                      FROM
                        (
                          SELECT
                            p113.t0_tag AS t0_tag,
                            p113.t0_value AS t0_value,
                            p113.t0_tag AS t1_tag,
                            p113.t0_value AS t1_value
                          FROM
                            (
                              SELECT
                                d.t0_tag AS t0_tag,
                                d.t0_value AS t0_value
                              FROM
                                pg_def_16 AS d
                            ) AS p113
                        ) AS p111
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value,
                            d.t1_tag AS t1_tag,
                            d.t1_value AS t1_value,
                            d.t2_tag AS t2_tag,
                            d.t2_value AS t2_value
                          FROM
                            pg_def_93 AS d
                        ) AS p112
                    ) AS fused_110
                  WHERE
                    fused_110.t3_tag = 'string'::text
                    AND fused_110.t3_value = 'shared_templates'::text
                    AND fused_110.t1_tag = fused_110.t4_tag
                    AND fused_110.t1_value = fused_110.t4_value
                ) AS p108
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_96 AS d
                ) AS p109
            ) AS fused_107
          WHERE
            fused_107.t1_tag = fused_107.t7_tag
            AND fused_107.t1_value = fused_107.t7_value
            AND fused_107.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_114.t8_tag AS t0_tag,
            fused_114.t8_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_114.t5_tag AS t2_tag,
            fused_114.t5_value AS t2_value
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
                p115.t6_tag AS t6_tag,
                p115.t6_value AS t6_value,
                p115.t7_tag AS t7_tag,
                p115.t7_value AS t7_value,
                p116.t0_tag AS t8_tag,
                p116.t0_value AS t8_value,
                p116.t1_tag AS t9_tag,
                p116.t1_value AS t9_value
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
                    p117.t6_tag AS t6_tag,
                    p117.t6_value AS t6_value,
                    p117.t7_tag AS t7_tag,
                    p117.t7_value AS t7_value
                  FROM
                    (
                      SELECT
                        p118.t0_tag AS t0_tag,
                        p118.t0_value AS t0_value,
                        p118.t1_tag AS t1_tag,
                        p118.t1_value AS t1_value,
                        p118.t2_tag AS t2_tag,
                        p118.t2_value AS t2_value,
                        p118.t3_tag AS t3_tag,
                        p118.t3_value AS t3_value,
                        p118.t4_tag AS t4_tag,
                        p118.t4_value AS t4_value,
                        p118.t5_tag AS t5_tag,
                        p118.t5_value AS t5_value,
                        p118.t6_tag AS t6_tag,
                        p118.t6_value AS t6_value,
                        p119.t0_tag AS t7_tag,
                        p119.t0_value AS t7_value
                      FROM
                        (
                          SELECT
                            fused_120.t0_tag AS t0_tag,
                            fused_120.t0_value AS t0_value,
                            fused_120.t1_tag AS t1_tag,
                            fused_120.t1_value AS t1_value,
                            fused_120.t2_tag AS t2_tag,
                            fused_120.t2_value AS t2_value,
                            fused_120.t3_tag AS t3_tag,
                            fused_120.t3_value AS t3_value,
                            fused_120.t4_tag AS t4_tag,
                            fused_120.t4_value AS t4_value,
                            fused_120.t2_tag AS t5_tag,
                            fused_120.t2_value AS t5_value,
                            fused_120.t3_tag AS t6_tag,
                            fused_120.t3_value AS t6_value
                          FROM
                            (
                              SELECT
                                p121.t0_tag AS t0_tag,
                                p121.t0_value AS t0_value,
                                p121.t1_tag AS t1_tag,
                                p121.t1_value AS t1_value,
                                p122.t0_tag AS t2_tag,
                                p122.t0_value AS t2_value,
                                p122.t1_tag AS t3_tag,
                                p122.t1_value AS t3_value,
                                p122.t2_tag AS t4_tag,
                                p122.t2_value AS t4_value
                              FROM
                                (
                                  SELECT
                                    p123.t0_tag AS t0_tag,
                                    p123.t0_value AS t0_value,
                                    p123.t0_tag AS t1_tag,
                                    p123.t0_value AS t1_value
                                  FROM
                                    (
                                      SELECT
                                        d.t0_tag AS t0_tag,
                                        d.t0_value AS t0_value
                                      FROM
                                        pg_def_16 AS d
                                    ) AS p123
                                ) AS p121
                                CROSS JOIN LATERAL (
                                  SELECT
                                    d.t0_tag AS t0_tag,
                                    d.t0_value AS t0_value,
                                    d.t1_tag AS t1_tag,
                                    d.t1_value AS t1_value,
                                    d.t2_tag AS t2_tag,
                                    d.t2_value AS t2_value
                                  FROM
                                    pg_def_93 AS d
                                ) AS p122
                            ) AS fused_120
                          WHERE
                            fused_120.t1_tag = fused_120.t4_tag
                            AND fused_120.t1_value = fused_120.t4_value
                        ) AS p118
                        CROSS JOIN LATERAL (
                          SELECT
                            d.t0_tag AS t0_tag,
                            d.t0_value AS t0_value
                          FROM
                            pg_def_124 AS d
                        ) AS p119
                    ) AS p117
                  WHERE
                    p117.t6_tag = p117.t7_tag
                    AND p117.t6_value = p117.t7_value
                ) AS p115
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_96 AS d
                ) AS p116
            ) AS fused_114
          WHERE
            fused_114.t1_tag = fused_114.t9_tag
            AND fused_114.t1_value = fused_114.t9_value
            AND fused_114.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_125.t6_tag AS t0_tag,
            fused_125.t6_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_125.t5_tag AS t2_tag,
            fused_125.t5_value AS t2_value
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
                p127.t0_tag AS t6_tag,
                p127.t0_value AS t6_value,
                p127.t1_tag AS t7_tag,
                p127.t1_value AS t7_value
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
                    fused_128.t2_value AS t5_value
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
                                pg_def_16 AS d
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
                            pg_def_93 AS d
                        ) AS p130
                    ) AS fused_128
                  WHERE
                    fused_128.t3_tag = 'string'::text
                    AND fused_128.t3_value = 'workspaces'::text
                    AND fused_128.t1_tag = fused_128.t4_tag
                    AND fused_128.t1_value = fused_128.t4_value
                ) AS p126
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_132 AS d
                ) AS p127
            ) AS fused_125
          WHERE
            fused_125.t1_tag = fused_125.t7_tag
            AND fused_125.t1_value = fused_125.t7_value
            AND fused_125.t1_tag = 'identity:Organization'
        )
        UNION ALL
        (
          SELECT
            fused_136.t5_tag AS t0_tag,
            fused_136.t5_value AS t0_value,
            'string'::text AS t1_tag,
            'folder_viewer'::text COLLATE "C" AS t1_value,
            fused_136.t4_tag AS t2_tag,
            fused_136.t4_value AS t2_value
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
                p138.t0_tag AS t5_tag,
                p138.t0_value AS t5_value,
                p138.t1_tag AS t6_tag,
                p138.t1_value AS t6_value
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
                    fused_139.t2_tag AS t4_tag,
                    fused_139.t2_value AS t4_value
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
                        p141.t1_value AS t3_value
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
                            d.t1_value AS t1_value
                          FROM
                            pg_def_143 AS d
                        ) AS p141
                    ) AS fused_139
                  WHERE
                    fused_139.t1_tag = fused_139.t3_tag
                    AND fused_139.t1_value = fused_139.t3_value
                ) AS p137
                CROSS JOIN LATERAL (
                  SELECT
                    d.t0_tag AS t0_tag,
                    d.t0_value AS t0_value,
                    d.t1_tag AS t1_tag,
                    d.t1_value AS t1_value
                  FROM
                    pg_def_96 AS d
                ) AS p138
            ) AS fused_136
          WHERE
            fused_136.t1_tag = fused_136.t6_tag
            AND fused_136.t1_value = fused_136.t6_value
            AND fused_136.t1_tag = 'identity:Organization'
        )
      ),
      pg_def_146 AS (
        SELECT
          'string'::text AS t0_tag,
          'editor'::text COLLATE "C" AS t0_value,
          'string'::text AS t1_tag,
          'edit'::text COLLATE "C" AS t1_value
        FROM
          (
            SELECT
              1 AS unit
          ) AS fused_147
        WHERE
          'string'::text = 'string'::text
          AND 'edit'::text = $3::text
      ),
      pg_def_23 AS (
        SELECT
          fused_24.t7_tag AS t0_tag,
          fused_24.t7_value AS t0_value,
          fused_24.t10_tag AS t1_tag,
          fused_24.t10_value AS t1_value,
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
              p25.t4_tag AS t4_tag,
              p25.t4_value AS t4_value,
              p25.t5_tag AS t5_tag,
              p25.t5_value AS t5_value,
              p25.t6_tag AS t6_tag,
              p25.t6_value AS t6_value,
              p25.t7_tag AS t7_tag,
              p25.t7_value AS t7_value,
              p25.t8_tag AS t8_tag,
              p25.t8_value AS t8_value,
              p26.t0_tag AS t9_tag,
              p26.t0_value AS t9_value,
              p26.t1_tag AS t10_tag,
              p26.t1_value AS t10_value
            FROM
              (
                SELECT
                  fused_27.t0_tag AS t0_tag,
                  fused_27.t0_value AS t0_value,
                  fused_27.t1_tag AS t1_tag,
                  fused_27.t1_value AS t1_value,
                  fused_27.t2_tag AS t2_tag,
                  fused_27.t2_value AS t2_value,
                  fused_27.t3_tag AS t3_tag,
                  fused_27.t3_value AS t3_value,
                  fused_27.t4_tag AS t4_tag,
                  fused_27.t4_value AS t4_value,
                  fused_27.t5_tag AS t5_tag,
                  fused_27.t5_value AS t5_value,
                  fused_27.t6_tag AS t6_tag,
                  fused_27.t6_value AS t6_value,
                  fused_27.t4_tag AS t7_tag,
                  fused_27.t4_value AS t7_value,
                  fused_27.t5_tag AS t8_tag,
                  fused_27.t5_value AS t8_value
                FROM
                  (
                    SELECT
                      p28.t0_tag AS t0_tag,
                      p28.t0_value AS t0_value,
                      p28.t1_tag AS t1_tag,
                      p28.t1_value AS t1_value,
                      p28.t2_tag AS t2_tag,
                      p28.t2_value AS t2_value,
                      p28.t3_tag AS t3_tag,
                      p28.t3_value AS t3_value,
                      p29.t0_tag AS t4_tag,
                      p29.t0_value AS t4_value,
                      p29.t1_tag AS t5_tag,
                      p29.t1_value AS t5_value,
                      p29.t2_tag AS t6_tag,
                      p29.t2_value AS t6_value
                    FROM
                      (
                        SELECT
                          fused_30.t0_tag AS t0_tag,
                          fused_30.t0_value AS t0_value,
                          fused_30.t1_tag AS t1_tag,
                          fused_30.t1_value AS t1_value,
                          fused_30.t0_tag AS t2_tag,
                          fused_30.t0_value AS t2_value,
                          fused_30.t1_tag AS t3_tag,
                          fused_30.t1_value AS t3_value
                        FROM
                          (
                            SELECT
                              d.t0_tag AS t0_tag,
                              d.t0_value AS t0_value,
                              d.t1_tag AS t1_tag,
                              d.t1_value AS t1_value
                            FROM
                              pg_def_31 AS d
                          ) AS fused_30
                      ) AS p28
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
                      ) AS p29
                  ) AS fused_27
                WHERE
                  fused_27.t3_tag = fused_27.t6_tag
                  AND fused_27.t3_value = fused_27.t6_value
              ) AS p25
              CROSS JOIN LATERAL (
                SELECT
                  d.t0_tag AS t0_tag,
                  d.t0_value AS t0_value,
                  d.t1_tag AS t1_tag,
                  d.t1_value AS t1_value
                FROM
                  pg_def_146 AS d
              ) AS p26
          ) AS fused_24
        WHERE
          fused_24.t8_tag = fused_24.t9_tag
          AND fused_24.t8_value = fused_24.t9_value
          AND fused_24.t7_tag = 'identity:User'
          AND fused_24.t10_tag = 'string'
          AND fused_24.t2_tag = 'identity:Item'
          AND fused_24.t10_tag = 'string'::text
          AND fused_24.t10_value = $3::text
          AND fused_24.t2_tag = 'identity:Item'::text
          AND fused_24.t2_value = (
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
                                  pg_def_17 AS d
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
                          pg_def_18 AS d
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
                  pg_def_23 AS d
              ) AS p8
          ) AS fused_6
        WHERE
          fused_6.t3_tag = fused_6.t7_tag
          AND fused_6.t3_value = fused_6.t7_value
          AND fused_6.t6_tag = fused_6.t9_tag
          AND fused_6.t6_value = fused_6.t9_value
          AND fused_6.t1_tag = 'identity:Organization'
          AND fused_6.t8_tag = 'string'::text
          AND fused_6.t8_value = $3::text
          AND fused_6.t6_tag = 'identity:Item'::text
          AND fused_6.t6_value = (
            CASE
              WHEN $2::text COLLATE "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN $2::text::uuid
            END
          )
      ),
      pg_def_156 AS (
        SELECT
          'identity:User'::text AS t0_tag,
          s."user_id" AS t0_value
        FROM
          "public"."suspended_users" AS s
        WHERE
          s."user_id" IS NOT NULL
      ),
      pg_def_154 AS (
        SELECT
          fused_155.t0_tag AS t0_tag,
          fused_155.t0_value AS t0_value,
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
              pg_def_156 AS d
          ) AS fused_155
        WHERE
          fused_155.t0_tag = 'identity:User'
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
                  p148.t5_value AS t5_value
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
                      p149.t5_value AS t5_value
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
                          p150.t5_value AS t5_value
                        FROM
                          (
                            SELECT
                              p151.t0_tag AS t0_tag,
                              p151.t0_value AS t0_value,
                              p151.t1_tag AS t1_tag,
                              p151.t1_value AS t1_value,
                              p151.t2_tag AS t2_tag,
                              p151.t2_value AS t2_value,
                              p152.t0_tag AS t3_tag,
                              p152.t0_value AS t3_value,
                              p152.t1_tag AS t4_tag,
                              p152.t1_value AS t4_value,
                              p152.t2_tag AS t5_tag,
                              p152.t2_value AS t5_value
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
                                  ) AS p153
                              ) AS p151
                              CROSS JOIN LATERAL (
                                SELECT
                                  d.t0_tag AS t0_tag,
                                  d.t0_value AS t0_value,
                                  d.t1_tag AS t1_tag,
                                  d.t1_value AS t1_value,
                                  d.t2_tag AS t2_tag,
                                  d.t2_value AS t2_value
                                FROM
                                  pg_def_154 AS d
                              ) AS p152
                          ) AS p150
                        WHERE
                          p150.t0_tag = p150.t3_tag
                          AND p150.t0_value = p150.t3_value
                      ) AS p149
                    WHERE
                      p149.t1_tag = p149.t4_tag
                      AND p149.t1_value = p149.t4_value
                  ) AS p148
                WHERE
                  p148.t2_tag = p148.t5_tag
                  AND p148.t2_value = (
                    CASE
                      WHEN p148.t5_value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN p148.t5_value::uuid
                    END
                  )
              )
          ) AS fused_2
        WHERE
          fused_2.t4_tag = 'string'::text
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
-- Parameters: ["{\"00000000-0000-0000-0000-000000000098\"}","00000000-0000-0000-0000-000000000004","edit"]
