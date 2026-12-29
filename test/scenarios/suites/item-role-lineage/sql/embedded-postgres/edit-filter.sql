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
      )
    SELECT DISTINCT
      'identity:Item' AS "t0_tag",
      ("a2"."v0")::text AS "t0_value"
    FROM
      unnest($1::uuid[]) AS "a2" ("v0")
      CROSS JOIN unnest($1::uuid[]) AS "a3" ("v0")
      CROSS JOIN unnest($2::uuid[]) AS "a4" ("v0")
      CROSS JOIN unnest($1::uuid[]) AS "a5" ("v0")
      CROSS JOIN "public"."active_users" AS "s6"
      CROSS JOIN "public"."items" AS "s7"
      CROSS JOIN "public"."item_lineage" AS "s8"
      CROSS JOIN (
        SELECT
          "s9"."user_id" AS "t0_value",
          "s9"."role" AS "t1_value",
          "s9"."item_id" AS "t2_value"
        FROM
          "public"."item_shares" AS "s9"
        WHERE
          "s9"."user_id" IS NOT NULL
          AND "s9"."role" IS NOT NULL
          AND "s9"."item_id" IS NOT NULL
          AND "s9"."role" IN ('viewer'::text, 'editor'::text)
        UNION ALL
        SELECT
          "s11"."user_id" AS "t0_value",
          "s10"."role" AS "t1_value",
          "s10"."item_id" AS "t2_value"
        FROM
          "public"."team_shares" AS "s10"
          CROSS JOIN "public"."team_roles" AS "s11"
        WHERE
          "s10"."item_id" IS NOT NULL
          AND "s10"."role" IS NOT NULL
          AND "s10"."team_id" IS NOT NULL
          AND "s11"."user_id" IS NOT NULL
          AND "s11"."role" IS NOT NULL
          AND "s11"."team_id" IS NOT NULL
          AND "s11"."team_id" = "s10"."team_id"
          AND "s10"."role" IN ('viewer'::text, 'editor'::text)
          AND "s11"."role" IN ('member'::text, 'lead'::text)
        UNION ALL
        SELECT
          "s14"."user_id" AS "t0_value",
          "s12"."role" AS "t1_value",
          "s12"."item_id" AS "t2_value"
        FROM
          "public"."group_shares" AS "s12"
          CROSS JOIN "public"."group_profiles" AS "s13"
          CROSS JOIN "public"."linked_profiles" AS "s14"
        WHERE
          "s12"."item_id" IS NOT NULL
          AND "s12"."role" IS NOT NULL
          AND "s12"."group_id" IS NOT NULL
          AND "s13"."profile_id" IS NOT NULL
          AND "s13"."group_id" IS NOT NULL
          AND "s13"."group_id" = "s12"."group_id"
          AND "s14"."user_id" IS NOT NULL
          AND "s14"."profile_id" IS NOT NULL
          AND "s14"."profile_id" = "s13"."profile_id"
          AND "s12"."role" IN ('viewer'::text, 'editor'::text)
        UNION ALL
        SELECT
          "s16"."user_id" AS "t0_value",
          'editor' AS "t1_value",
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
          AND "s16"."role" IN ('lead'::text, 'owner'::text)
        UNION ALL
        SELECT
          "s18"."user_id" AS "t0_value",
          'folder_viewer' AS "t1_value",
          "s17"."item_id" AS "t2_value"
        FROM
          "public"."team_root_folders" AS "s17"
          CROSS JOIN "public"."team_roles" AS "s18"
        WHERE
          "s17"."item_id" IS NOT NULL
          AND "s17"."team_id" IS NOT NULL
          AND "s18"."user_id" IS NOT NULL
          AND "s18"."role" IS NOT NULL
          AND "s18"."team_id" IS NOT NULL
          AND "s18"."team_id" = "s17"."team_id"
          AND "s18"."role" IN ('member'::text, 'lead'::text)
        UNION ALL
        SELECT
          "s19"."user_id" AS "t0_value",
          'editor' AS "t1_value",
          "s19"."item_id" AS "t2_value"
        FROM
          "public"."personal_root_folders" AS "s19"
        WHERE
          "s19"."item_id" IS NOT NULL
          AND "s19"."user_id" IS NOT NULL
        UNION ALL
        SELECT
          "s20"."user_id" AS "t0_value",
          'folder_viewer' AS "t1_value",
          "s20"."item_id" AS "t2_value"
        FROM
          "public"."archive_root_folders" AS "s20"
        WHERE
          "s20"."item_id" IS NOT NULL
          AND "s20"."user_id" IS NOT NULL
        UNION ALL
        SELECT
          "r23"."t0_value" AS "t0_value",
          'viewer' AS "t1_value",
          "s22"."item_id" AS "t2_value"
        FROM
          unnest($2::uuid[]) AS "a21" ("v0")
          CROSS JOIN "public"."module_root_folders" AS "s22"
          CROSS JOIN "verdict_shared_0" AS "r23"
        WHERE
          "s22"."item_id" IS NOT NULL
          AND "s22"."module" IS NOT NULL
          AND "s22"."organization_id" IS NOT NULL
          AND "s22"."module" = 'org_files'
          AND "s22"."organization_id" = "a21"."v0"
          AND "r23"."t1_value" = "a21"."v0"
        UNION ALL
        SELECT
          "r26"."t0_value" AS "t0_value",
          'editor' AS "t1_value",
          "s25"."item_id" AS "t2_value"
        FROM
          unnest($2::uuid[]) AS "a24" ("v0")
          CROSS JOIN "public"."module_root_folders" AS "s25"
          CROSS JOIN "verdict_shared_0" AS "r26"
        WHERE
          "s25"."item_id" IS NOT NULL
          AND "s25"."module" IS NOT NULL
          AND "s25"."organization_id" IS NOT NULL
          AND "s25"."module" = 'shared_templates'
          AND "s25"."organization_id" = "a24"."v0"
          AND "r26"."t1_value" = "a24"."v0"
        UNION ALL
        SELECT
          "r29"."t0_value" AS "t0_value",
          'folder_viewer' AS "t1_value",
          "s28"."item_id" AS "t2_value"
        FROM
          unnest($2::uuid[]) AS "a27" ("v0")
          CROSS JOIN "public"."module_root_folders" AS "s28"
          CROSS JOIN "verdict_shared_0" AS "r29"
        WHERE
          "s28"."item_id" IS NOT NULL
          AND "s28"."module" IS NOT NULL
          AND "s28"."organization_id" IS NOT NULL
          AND "s28"."organization_id" = "a27"."v0"
          AND "r29"."t1_value" = "a27"."v0"
          AND "s28"."module" IN ('projects'::text, 'notes'::text, 'archives'::text)
        UNION ALL
        SELECT
          "s32"."user_id" AS "t0_value",
          'folder_viewer' AS "t1_value",
          "s31"."item_id" AS "t2_value"
        FROM
          unnest($2::uuid[]) AS "a30" ("v0")
          CROSS JOIN "public"."module_root_folders" AS "s31"
          CROSS JOIN "public"."organization_roles" AS "s32"
        WHERE
          "s31"."item_id" IS NOT NULL
          AND "s31"."module" IS NOT NULL
          AND "s31"."organization_id" IS NOT NULL
          AND "s31"."module" = 'workspaces'
          AND "s31"."organization_id" = "a30"."v0"
          AND "s32"."user_id" IS NOT NULL
          AND "s32"."role" IS NOT NULL
          AND "s32"."organization_id" IS NOT NULL
          AND "s32"."organization_id" = "a30"."v0"
        UNION ALL
        SELECT
          "r35"."t0_value" AS "t0_value",
          'folder_viewer' AS "t1_value",
          "s34"."item_id" AS "t2_value"
        FROM
          unnest($2::uuid[]) AS "a33" ("v0")
          CROSS JOIN "public"."organization_system_folders" AS "s34"
          CROSS JOIN "verdict_shared_0" AS "r35"
        WHERE
          "s34"."item_id" IS NOT NULL
          AND "s34"."organization_id" IS NOT NULL
          AND "s34"."organization_id" = "a33"."v0"
          AND "r35"."t1_value" = "a33"."v0"
      ) AS "r36"
    WHERE
      "s6"."user_id" IS NOT NULL
      AND "s7"."id" IS NOT NULL
      AND "s7"."organization_id" IS NOT NULL
      AND "s7"."id" = "a5"."v0"
      AND "s7"."organization_id" = "a4"."v0"
      AND "s8"."descendant_id" IS NOT NULL
      AND "s8"."ancestor_id" IS NOT NULL
      AND "r36"."t2_value" = "s8"."ancestor_id"
      AND "r36"."t1_value" IN ('editor'::text)
      AND "r36"."t0_value" = "s6"."user_id"
      AND "s8"."descendant_id" = "a5"."v0"
      AND "a5"."v0" = "a3"."v0"
      AND NOT (
        (
          EXISTS (
            SELECT
              1
            FROM
              unnest($1::uuid[]) AS "a37" ("v0")
              CROSS JOIN "public"."suspended_users" AS "s38"
            WHERE
              "s38"."user_id" IS NOT NULL
              AND "s38"."user_id" = $3::uuid
              AND "a37"."v0" = "a3"."v0"
          )
        )
      )
      AND "a3"."v0" = "a2"."v0"
      AND "s6"."user_id" = $3::uuid
      AND 'edit' = 'edit'
  ) AS "verdict_distinct_bindings"
-- Parameters: ["{\"00000000-0000-0000-0000-000000000001\",\"00000000-0000-0000-0000-000000000002\",\"00000000-0000-0000-0000-000000000003\",\"00000000-0000-0000-0000-000000000004\",\"00000000-0000-0000-0000-000000000005\",\"00000000-0000-0000-0000-000000000006\",\"00000000-0000-0000-0000-000000000007\"}","{\"00000000-0000-0000-0000-000000000098\"}","00000000-0000-0000-0000-000000000091"]

RELEASE SAVEPOINT verdict_filter_chunk
-- Parameters: []
