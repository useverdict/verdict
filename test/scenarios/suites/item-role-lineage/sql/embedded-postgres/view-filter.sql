SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY
-- Parameters: []

SAVEPOINT verdict_filter_chunk
-- Parameters: []

SELECT DISTINCT
  *
FROM
  (
    WITH
      "verdict_shared_0" ("t0_value", "t1_value") AS (
        SELECT
          "s1"."user_id" AS "t0_value",
          "s1"."organization_id" AS "t1_value"
        FROM
          "public"."organization_roles" AS "s1"
        WHERE
          "s1"."user_id" IS NOT NULL
          AND "s1"."role" IS NOT NULL
          AND "s1"."organization_id" IS NOT NULL
          AND "s1"."role" IN ('staff'::text, 'admin'::text)
      ),
      "verdict_shared_1" ("t0_value", "t1_value") AS (
        SELECT
          "s2"."user_id" AS "t0_value",
          "s2"."organization_id" AS "t1_value"
        FROM
          "public"."organization_roles" AS "s2"
        WHERE
          "s2"."user_id" IS NOT NULL
          AND "s2"."role" IS NOT NULL
          AND "s2"."organization_id" IS NOT NULL
      )
    SELECT DISTINCT
      'identity:Item' AS "t0_tag",
      ("a3"."v0")::text AS "t0_value"
    FROM
      unnest($1::uuid[]) AS "a3" ("v0")
      CROSS JOIN unnest($1::uuid[]) AS "a4" ("v0")
      CROSS JOIN unnest($2::uuid[]) AS "a5" ("v0")
      CROSS JOIN unnest($1::uuid[]) AS "a6" ("v0")
      CROSS JOIN "public"."active_users" AS "s7"
      CROSS JOIN "public"."items" AS "s8"
      CROSS JOIN (
        SELECT
          "r37"."t0_value" AS "t0_value",
          'view' AS "t1_value",
          "s9"."descendant_id" AS "t2_value"
        FROM
          "public"."item_lineage" AS "s9"
          CROSS JOIN (
            SELECT
              "s10"."user_id" AS "t0_value",
              "s10"."role" AS "t1_value",
              "s10"."item_id" AS "t2_value"
            FROM
              "public"."item_shares" AS "s10"
            WHERE
              "s10"."user_id" IS NOT NULL
              AND "s10"."role" IS NOT NULL
              AND "s10"."item_id" IS NOT NULL
              AND "s10"."role" IN ('viewer'::text, 'editor'::text)
            UNION ALL
            SELECT
              "s12"."user_id" AS "t0_value",
              "s11"."role" AS "t1_value",
              "s11"."item_id" AS "t2_value"
            FROM
              "public"."team_shares" AS "s11"
              CROSS JOIN "public"."team_roles" AS "s12"
            WHERE
              "s11"."item_id" IS NOT NULL
              AND "s11"."role" IS NOT NULL
              AND "s11"."team_id" IS NOT NULL
              AND "s12"."user_id" IS NOT NULL
              AND "s12"."role" IS NOT NULL
              AND "s12"."team_id" IS NOT NULL
              AND "s12"."team_id" = "s11"."team_id"
              AND "s11"."role" IN ('viewer'::text, 'editor'::text)
              AND "s12"."role" IN ('member'::text, 'lead'::text)
            UNION ALL
            SELECT
              "s15"."user_id" AS "t0_value",
              "s13"."role" AS "t1_value",
              "s13"."item_id" AS "t2_value"
            FROM
              "public"."group_shares" AS "s13"
              CROSS JOIN "public"."group_profiles" AS "s14"
              CROSS JOIN "public"."linked_profiles" AS "s15"
            WHERE
              "s13"."item_id" IS NOT NULL
              AND "s13"."role" IS NOT NULL
              AND "s13"."group_id" IS NOT NULL
              AND "s14"."profile_id" IS NOT NULL
              AND "s14"."group_id" IS NOT NULL
              AND "s14"."group_id" = "s13"."group_id"
              AND "s15"."user_id" IS NOT NULL
              AND "s15"."profile_id" IS NOT NULL
              AND "s15"."profile_id" = "s14"."profile_id"
              AND "s13"."role" IN ('viewer'::text, 'editor'::text)
            UNION ALL
            SELECT
              "s17"."user_id" AS "t0_value",
              'editor' AS "t1_value",
              "s16"."item_id" AS "t2_value"
            FROM
              "public"."team_root_folders" AS "s16"
              CROSS JOIN "public"."team_roles" AS "s17"
            WHERE
              "s16"."item_id" IS NOT NULL
              AND "s16"."team_id" IS NOT NULL
              AND "s17"."user_id" IS NOT NULL
              AND "s17"."role" IS NOT NULL
              AND "s17"."team_id" IS NOT NULL
              AND "s17"."team_id" = "s16"."team_id"
              AND "s17"."role" IN ('lead'::text, 'owner'::text)
            UNION ALL
            SELECT
              "s19"."user_id" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s18"."item_id" AS "t2_value"
            FROM
              "public"."team_root_folders" AS "s18"
              CROSS JOIN "public"."team_roles" AS "s19"
            WHERE
              "s18"."item_id" IS NOT NULL
              AND "s18"."team_id" IS NOT NULL
              AND "s19"."user_id" IS NOT NULL
              AND "s19"."role" IS NOT NULL
              AND "s19"."team_id" IS NOT NULL
              AND "s19"."team_id" = "s18"."team_id"
              AND "s19"."role" IN ('member'::text, 'lead'::text)
            UNION ALL
            SELECT
              "s20"."user_id" AS "t0_value",
              'editor' AS "t1_value",
              "s20"."item_id" AS "t2_value"
            FROM
              "public"."personal_root_folders" AS "s20"
            WHERE
              "s20"."item_id" IS NOT NULL
              AND "s20"."user_id" IS NOT NULL
            UNION ALL
            SELECT
              "s21"."user_id" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s21"."item_id" AS "t2_value"
            FROM
              "public"."archive_root_folders" AS "s21"
            WHERE
              "s21"."item_id" IS NOT NULL
              AND "s21"."user_id" IS NOT NULL
            UNION ALL
            SELECT
              "r24"."t0_value" AS "t0_value",
              'viewer' AS "t1_value",
              "s23"."item_id" AS "t2_value"
            FROM
              unnest($2::uuid[]) AS "a22" ("v0")
              CROSS JOIN "public"."module_root_folders" AS "s23"
              CROSS JOIN "verdict_shared_0" AS "r24"
            WHERE
              "s23"."item_id" IS NOT NULL
              AND "s23"."module" IS NOT NULL
              AND "s23"."organization_id" IS NOT NULL
              AND "s23"."module" = 'org_files'
              AND "s23"."organization_id" = "a22"."v0"
              AND "r24"."t1_value" = "a22"."v0"
            UNION ALL
            SELECT
              "r27"."t0_value" AS "t0_value",
              'editor' AS "t1_value",
              "s26"."item_id" AS "t2_value"
            FROM
              unnest($2::uuid[]) AS "a25" ("v0")
              CROSS JOIN "public"."module_root_folders" AS "s26"
              CROSS JOIN "verdict_shared_0" AS "r27"
            WHERE
              "s26"."item_id" IS NOT NULL
              AND "s26"."module" IS NOT NULL
              AND "s26"."organization_id" IS NOT NULL
              AND "s26"."module" = 'shared_templates'
              AND "s26"."organization_id" = "a25"."v0"
              AND "r27"."t1_value" = "a25"."v0"
            UNION ALL
            SELECT
              "r30"."t0_value" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s29"."item_id" AS "t2_value"
            FROM
              unnest($2::uuid[]) AS "a28" ("v0")
              CROSS JOIN "public"."module_root_folders" AS "s29"
              CROSS JOIN "verdict_shared_0" AS "r30"
            WHERE
              "s29"."item_id" IS NOT NULL
              AND "s29"."module" IS NOT NULL
              AND "s29"."organization_id" IS NOT NULL
              AND "s29"."organization_id" = "a28"."v0"
              AND "r30"."t1_value" = "a28"."v0"
              AND "s29"."module" IN ('projects'::text, 'notes'::text, 'archives'::text)
            UNION ALL
            SELECT
              "r33"."t0_value" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s32"."item_id" AS "t2_value"
            FROM
              unnest($2::uuid[]) AS "a31" ("v0")
              CROSS JOIN "public"."module_root_folders" AS "s32"
              CROSS JOIN "verdict_shared_1" AS "r33"
            WHERE
              "s32"."item_id" IS NOT NULL
              AND "s32"."module" IS NOT NULL
              AND "s32"."organization_id" IS NOT NULL
              AND "s32"."module" = 'workspaces'
              AND "s32"."organization_id" = "a31"."v0"
              AND "r33"."t1_value" = "a31"."v0"
            UNION ALL
            SELECT
              "r36"."t0_value" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s35"."item_id" AS "t2_value"
            FROM
              unnest($2::uuid[]) AS "a34" ("v0")
              CROSS JOIN "public"."organization_system_folders" AS "s35"
              CROSS JOIN "verdict_shared_0" AS "r36"
            WHERE
              "s35"."item_id" IS NOT NULL
              AND "s35"."organization_id" IS NOT NULL
              AND "s35"."organization_id" = "a34"."v0"
              AND "r36"."t1_value" = "a34"."v0"
          ) AS "r37"
        WHERE
          "s9"."descendant_id" IS NOT NULL
          AND "s9"."ancestor_id" IS NOT NULL
          AND "r37"."t2_value" = "s9"."ancestor_id"
          AND "r37"."t1_value" IN ('viewer'::text, 'editor'::text)
        UNION ALL
        SELECT
          "r51"."t0_value" AS "t0_value",
          'view' AS "t1_value",
          "s38"."id" AS "t2_value"
        FROM
          "public"."items" AS "s38"
          CROSS JOIN (
            SELECT
              "s40"."user_id" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s39"."item_id" AS "t2_value"
            FROM
              "public"."team_root_folders" AS "s39"
              CROSS JOIN "public"."team_roles" AS "s40"
            WHERE
              "s39"."item_id" IS NOT NULL
              AND "s39"."team_id" IS NOT NULL
              AND "s40"."user_id" IS NOT NULL
              AND "s40"."role" IS NOT NULL
              AND "s40"."team_id" IS NOT NULL
              AND "s40"."team_id" = "s39"."team_id"
              AND "s40"."role" IN ('member'::text, 'lead'::text)
            UNION ALL
            SELECT
              "s41"."user_id" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s41"."item_id" AS "t2_value"
            FROM
              "public"."archive_root_folders" AS "s41"
            WHERE
              "s41"."item_id" IS NOT NULL
              AND "s41"."user_id" IS NOT NULL
            UNION ALL
            SELECT
              "r44"."t0_value" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s43"."item_id" AS "t2_value"
            FROM
              unnest($2::uuid[]) AS "a42" ("v0")
              CROSS JOIN "public"."module_root_folders" AS "s43"
              CROSS JOIN "verdict_shared_0" AS "r44"
            WHERE
              "s43"."item_id" IS NOT NULL
              AND "s43"."module" IS NOT NULL
              AND "s43"."organization_id" IS NOT NULL
              AND "s43"."organization_id" = "a42"."v0"
              AND "r44"."t1_value" = "a42"."v0"
              AND "s43"."module" IN ('projects'::text, 'notes'::text, 'archives'::text)
            UNION ALL
            SELECT
              "r47"."t0_value" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s46"."item_id" AS "t2_value"
            FROM
              unnest($2::uuid[]) AS "a45" ("v0")
              CROSS JOIN "public"."module_root_folders" AS "s46"
              CROSS JOIN "verdict_shared_1" AS "r47"
            WHERE
              "s46"."item_id" IS NOT NULL
              AND "s46"."module" IS NOT NULL
              AND "s46"."organization_id" IS NOT NULL
              AND "s46"."module" = 'workspaces'
              AND "s46"."organization_id" = "a45"."v0"
              AND "r47"."t1_value" = "a45"."v0"
            UNION ALL
            SELECT
              "r50"."t0_value" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s49"."item_id" AS "t2_value"
            FROM
              unnest($2::uuid[]) AS "a48" ("v0")
              CROSS JOIN "public"."organization_system_folders" AS "s49"
              CROSS JOIN "verdict_shared_0" AS "r50"
            WHERE
              "s49"."item_id" IS NOT NULL
              AND "s49"."organization_id" IS NOT NULL
              AND "s49"."organization_id" = "a48"."v0"
              AND "r50"."t1_value" = "a48"."v0"
          ) AS "r51"
        WHERE
          "s38"."kind" = 'folder'
          AND "s38"."id" IS NOT NULL
          AND "r51"."t1_value" = 'folder_viewer'
          AND "r51"."t2_value" = "s38"."id"
      ) AS "r52"
    WHERE
      "s7"."user_id" IS NOT NULL
      AND "s8"."id" IS NOT NULL
      AND "s8"."organization_id" IS NOT NULL
      AND "s8"."id" = "a6"."v0"
      AND "s8"."organization_id" = "a5"."v0"
      AND "r52"."t0_value" = "s7"."user_id"
      AND "r52"."t2_value" = "a6"."v0"
      AND "a6"."v0" = "a4"."v0"
      AND NOT (
        (
          EXISTS (
            SELECT
              1
            FROM
              unnest($1::uuid[]) AS "a53" ("v0")
              CROSS JOIN "public"."suspended_users" AS "s54"
            WHERE
              "s54"."user_id" IS NOT NULL
              AND "s54"."user_id" = $3::uuid
              AND "a53"."v0" = "a4"."v0"
          )
        )
      )
      AND "a4"."v0" = "a3"."v0"
      AND "s7"."user_id" = $3::uuid
      AND "r52"."t1_value" = 'view'
  ) AS "verdict_distinct_bindings"
-- Parameters: ["{\"00000000-0000-0000-0000-000000000001\",\"00000000-0000-0000-0000-000000000002\",\"00000000-0000-0000-0000-000000000003\",\"00000000-0000-0000-0000-000000000004\",\"00000000-0000-0000-0000-000000000005\",\"00000000-0000-0000-0000-000000000006\",\"00000000-0000-0000-0000-000000000007\"}","{\"00000000-0000-0000-0000-000000000098\"}","00000000-0000-0000-0000-000000000091"]

RELEASE SAVEPOINT verdict_filter_chunk
-- Parameters: []
