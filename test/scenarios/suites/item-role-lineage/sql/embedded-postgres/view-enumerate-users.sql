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
      'identity:User' AS "t0_tag",
      "s4"."user_id" AS "t0_value"
    FROM
      unnest($1::uuid[]) AS "a3" ("v0")
      CROSS JOIN "public"."active_users" AS "s4"
      CROSS JOIN "public"."items" AS "s5"
      CROSS JOIN (
        SELECT
          "r34"."t0_value" AS "t0_value",
          'view' AS "t1_value",
          "s6"."descendant_id" AS "t2_value"
        FROM
          "public"."item_lineage" AS "s6"
          CROSS JOIN (
            SELECT
              "s7"."user_id" AS "t0_value",
              "s7"."role" AS "t1_value",
              "s7"."item_id" AS "t2_value"
            FROM
              "public"."item_shares" AS "s7"
            WHERE
              "s7"."user_id" IS NOT NULL
              AND "s7"."role" IS NOT NULL
              AND "s7"."item_id" IS NOT NULL
              AND "s7"."role" IN ('viewer'::text, 'editor'::text)
            UNION ALL
            SELECT
              "s9"."user_id" AS "t0_value",
              "s8"."role" AS "t1_value",
              "s8"."item_id" AS "t2_value"
            FROM
              "public"."team_shares" AS "s8"
              CROSS JOIN "public"."team_roles" AS "s9"
            WHERE
              "s8"."item_id" IS NOT NULL
              AND "s8"."role" IS NOT NULL
              AND "s8"."team_id" IS NOT NULL
              AND "s9"."user_id" IS NOT NULL
              AND "s9"."role" IS NOT NULL
              AND "s9"."team_id" IS NOT NULL
              AND "s9"."team_id" = "s8"."team_id"
              AND "s8"."role" IN ('viewer'::text, 'editor'::text)
              AND "s9"."role" IN ('member'::text, 'lead'::text)
            UNION ALL
            SELECT
              "s12"."user_id" AS "t0_value",
              "s10"."role" AS "t1_value",
              "s10"."item_id" AS "t2_value"
            FROM
              "public"."group_shares" AS "s10"
              CROSS JOIN "public"."group_profiles" AS "s11"
              CROSS JOIN "public"."linked_profiles" AS "s12"
            WHERE
              "s10"."item_id" IS NOT NULL
              AND "s10"."role" IS NOT NULL
              AND "s10"."group_id" IS NOT NULL
              AND "s11"."profile_id" IS NOT NULL
              AND "s11"."group_id" IS NOT NULL
              AND "s11"."group_id" = "s10"."group_id"
              AND "s12"."user_id" IS NOT NULL
              AND "s12"."profile_id" IS NOT NULL
              AND "s12"."profile_id" = "s11"."profile_id"
              AND "s10"."role" IN ('viewer'::text, 'editor'::text)
            UNION ALL
            SELECT
              "s14"."user_id" AS "t0_value",
              'editor' AS "t1_value",
              "s13"."item_id" AS "t2_value"
            FROM
              "public"."team_root_folders" AS "s13"
              CROSS JOIN "public"."team_roles" AS "s14"
            WHERE
              "s13"."item_id" IS NOT NULL
              AND "s13"."team_id" IS NOT NULL
              AND "s14"."user_id" IS NOT NULL
              AND "s14"."role" IS NOT NULL
              AND "s14"."team_id" IS NOT NULL
              AND "s14"."team_id" = "s13"."team_id"
              AND "s14"."role" IN ('lead'::text, 'owner'::text)
            UNION ALL
            SELECT
              "s16"."user_id" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s15"."item_id" AS "t2_value"
            FROM
              "public"."team_root_folders" AS "s15"
              CROSS JOIN "public"."team_roles" AS "s16"
            WHERE
              "s15"."item_id" IS NOT NULL
              AND "s15"."team_id" IS NOT NULL
              AND "s16"."user_id" IS NOT NULL
              AND "s16"."role" IS NOT NULL
              AND "s16"."team_id" IS NOT NULL
              AND "s16"."team_id" = "s15"."team_id"
              AND "s16"."role" IN ('member'::text, 'lead'::text)
            UNION ALL
            SELECT
              "s17"."user_id" AS "t0_value",
              'editor' AS "t1_value",
              "s17"."item_id" AS "t2_value"
            FROM
              "public"."personal_root_folders" AS "s17"
            WHERE
              "s17"."item_id" IS NOT NULL
              AND "s17"."user_id" IS NOT NULL
            UNION ALL
            SELECT
              "s18"."user_id" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s18"."item_id" AS "t2_value"
            FROM
              "public"."archive_root_folders" AS "s18"
            WHERE
              "s18"."item_id" IS NOT NULL
              AND "s18"."user_id" IS NOT NULL
            UNION ALL
            SELECT
              "r21"."t0_value" AS "t0_value",
              'viewer' AS "t1_value",
              "s20"."item_id" AS "t2_value"
            FROM
              unnest($1::uuid[]) AS "a19" ("v0")
              CROSS JOIN "public"."module_root_folders" AS "s20"
              CROSS JOIN "verdict_shared_0" AS "r21"
            WHERE
              "s20"."item_id" IS NOT NULL
              AND "s20"."module" IS NOT NULL
              AND "s20"."organization_id" IS NOT NULL
              AND "s20"."module" = 'org_files'
              AND "s20"."organization_id" = "a19"."v0"
              AND "r21"."t1_value" = "a19"."v0"
            UNION ALL
            SELECT
              "r24"."t0_value" AS "t0_value",
              'editor' AS "t1_value",
              "s23"."item_id" AS "t2_value"
            FROM
              unnest($1::uuid[]) AS "a22" ("v0")
              CROSS JOIN "public"."module_root_folders" AS "s23"
              CROSS JOIN "verdict_shared_0" AS "r24"
            WHERE
              "s23"."item_id" IS NOT NULL
              AND "s23"."module" IS NOT NULL
              AND "s23"."organization_id" IS NOT NULL
              AND "s23"."module" = 'shared_templates'
              AND "s23"."organization_id" = "a22"."v0"
              AND "r24"."t1_value" = "a22"."v0"
            UNION ALL
            SELECT
              "r27"."t0_value" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s26"."item_id" AS "t2_value"
            FROM
              unnest($1::uuid[]) AS "a25" ("v0")
              CROSS JOIN "public"."module_root_folders" AS "s26"
              CROSS JOIN "verdict_shared_0" AS "r27"
            WHERE
              "s26"."item_id" IS NOT NULL
              AND "s26"."module" IS NOT NULL
              AND "s26"."organization_id" IS NOT NULL
              AND "s26"."organization_id" = "a25"."v0"
              AND "r27"."t1_value" = "a25"."v0"
              AND "s26"."module" IN ('projects'::text, 'notes'::text, 'archives'::text)
            UNION ALL
            SELECT
              "r30"."t0_value" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s29"."item_id" AS "t2_value"
            FROM
              unnest($1::uuid[]) AS "a28" ("v0")
              CROSS JOIN "public"."module_root_folders" AS "s29"
              CROSS JOIN "verdict_shared_1" AS "r30"
            WHERE
              "s29"."item_id" IS NOT NULL
              AND "s29"."module" IS NOT NULL
              AND "s29"."organization_id" IS NOT NULL
              AND "s29"."module" = 'workspaces'
              AND "s29"."organization_id" = "a28"."v0"
              AND "r30"."t1_value" = "a28"."v0"
            UNION ALL
            SELECT
              "r33"."t0_value" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s32"."item_id" AS "t2_value"
            FROM
              unnest($1::uuid[]) AS "a31" ("v0")
              CROSS JOIN "public"."organization_system_folders" AS "s32"
              CROSS JOIN "verdict_shared_0" AS "r33"
            WHERE
              "s32"."item_id" IS NOT NULL
              AND "s32"."organization_id" IS NOT NULL
              AND "s32"."organization_id" = "a31"."v0"
              AND "r33"."t1_value" = "a31"."v0"
          ) AS "r34"
        WHERE
          "s6"."descendant_id" IS NOT NULL
          AND "s6"."ancestor_id" IS NOT NULL
          AND "r34"."t2_value" = "s6"."ancestor_id"
          AND "r34"."t1_value" IN ('viewer'::text, 'editor'::text)
        UNION ALL
        SELECT
          "r48"."t0_value" AS "t0_value",
          'view' AS "t1_value",
          "s35"."id" AS "t2_value"
        FROM
          "public"."items" AS "s35"
          CROSS JOIN (
            SELECT
              "s37"."user_id" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s36"."item_id" AS "t2_value"
            FROM
              "public"."team_root_folders" AS "s36"
              CROSS JOIN "public"."team_roles" AS "s37"
            WHERE
              "s36"."item_id" IS NOT NULL
              AND "s36"."team_id" IS NOT NULL
              AND "s37"."user_id" IS NOT NULL
              AND "s37"."role" IS NOT NULL
              AND "s37"."team_id" IS NOT NULL
              AND "s37"."team_id" = "s36"."team_id"
              AND "s37"."role" IN ('member'::text, 'lead'::text)
            UNION ALL
            SELECT
              "s38"."user_id" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s38"."item_id" AS "t2_value"
            FROM
              "public"."archive_root_folders" AS "s38"
            WHERE
              "s38"."item_id" IS NOT NULL
              AND "s38"."user_id" IS NOT NULL
            UNION ALL
            SELECT
              "r41"."t0_value" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s40"."item_id" AS "t2_value"
            FROM
              unnest($1::uuid[]) AS "a39" ("v0")
              CROSS JOIN "public"."module_root_folders" AS "s40"
              CROSS JOIN "verdict_shared_0" AS "r41"
            WHERE
              "s40"."item_id" IS NOT NULL
              AND "s40"."module" IS NOT NULL
              AND "s40"."organization_id" IS NOT NULL
              AND "s40"."organization_id" = "a39"."v0"
              AND "r41"."t1_value" = "a39"."v0"
              AND "s40"."module" IN ('projects'::text, 'notes'::text, 'archives'::text)
            UNION ALL
            SELECT
              "r44"."t0_value" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s43"."item_id" AS "t2_value"
            FROM
              unnest($1::uuid[]) AS "a42" ("v0")
              CROSS JOIN "public"."module_root_folders" AS "s43"
              CROSS JOIN "verdict_shared_1" AS "r44"
            WHERE
              "s43"."item_id" IS NOT NULL
              AND "s43"."module" IS NOT NULL
              AND "s43"."organization_id" IS NOT NULL
              AND "s43"."module" = 'workspaces'
              AND "s43"."organization_id" = "a42"."v0"
              AND "r44"."t1_value" = "a42"."v0"
            UNION ALL
            SELECT
              "r47"."t0_value" AS "t0_value",
              'folder_viewer' AS "t1_value",
              "s46"."item_id" AS "t2_value"
            FROM
              unnest($1::uuid[]) AS "a45" ("v0")
              CROSS JOIN "public"."organization_system_folders" AS "s46"
              CROSS JOIN "verdict_shared_0" AS "r47"
            WHERE
              "s46"."item_id" IS NOT NULL
              AND "s46"."organization_id" IS NOT NULL
              AND "s46"."organization_id" = "a45"."v0"
              AND "r47"."t1_value" = "a45"."v0"
          ) AS "r48"
        WHERE
          "s35"."kind" = 'folder'
          AND "s35"."id" IS NOT NULL
          AND "r48"."t1_value" = 'folder_viewer'
          AND "r48"."t2_value" = "s35"."id"
      ) AS "r49"
    WHERE
      "s4"."user_id" IS NOT NULL
      AND "s5"."id" IS NOT NULL
      AND "s5"."organization_id" IS NOT NULL
      AND "s5"."organization_id" = "a3"."v0"
      AND "r49"."t0_value" = "s4"."user_id"
      AND "r49"."t2_value" = "s5"."id"
      AND NOT (
        (
          EXISTS (
            SELECT
              1
            FROM
              "public"."suspended_users" AS "s50"
            WHERE
              "s50"."user_id" IS NOT NULL
              AND "s50"."user_id" = "s4"."user_id"
          )
        )
      )
      AND "r49"."t1_value" = 'view'
      AND "s5"."id" = $2::uuid
  ) AS "verdict_distinct_bindings"
-- Parameters: ["{\"00000000-0000-0000-0000-000000000098\"}","00000000-0000-0000-0000-000000000004"]
