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
      'identity:User' AS "t0_tag",
      "s3"."user_id" AS "t0_value"
    FROM
      unnest($1::uuid[]) AS "a2" ("v0")
      CROSS JOIN "public"."active_users" AS "s3"
      CROSS JOIN "public"."items" AS "s4"
      CROSS JOIN "public"."item_lineage" AS "s5"
      CROSS JOIN (
        SELECT
          "s6"."user_id" AS "t0_value",
          "s6"."role" AS "t1_value",
          "s6"."item_id" AS "t2_value"
        FROM
          "public"."item_shares" AS "s6"
        WHERE
          "s6"."user_id" IS NOT NULL
          AND "s6"."role" IS NOT NULL
          AND "s6"."item_id" IS NOT NULL
          AND "s6"."role" IN ('viewer'::text, 'editor'::text)
        UNION ALL
        SELECT
          "s8"."user_id" AS "t0_value",
          "s7"."role" AS "t1_value",
          "s7"."item_id" AS "t2_value"
        FROM
          "public"."team_shares" AS "s7"
          CROSS JOIN "public"."team_roles" AS "s8"
        WHERE
          "s7"."item_id" IS NOT NULL
          AND "s7"."role" IS NOT NULL
          AND "s7"."team_id" IS NOT NULL
          AND "s8"."user_id" IS NOT NULL
          AND "s8"."role" IS NOT NULL
          AND "s8"."team_id" IS NOT NULL
          AND "s8"."team_id" = "s7"."team_id"
          AND "s7"."role" IN ('viewer'::text, 'editor'::text)
          AND "s8"."role" IN ('member'::text, 'lead'::text)
        UNION ALL
        SELECT
          "s11"."user_id" AS "t0_value",
          "s9"."role" AS "t1_value",
          "s9"."item_id" AS "t2_value"
        FROM
          "public"."group_shares" AS "s9"
          CROSS JOIN "public"."group_profiles" AS "s10"
          CROSS JOIN "public"."linked_profiles" AS "s11"
        WHERE
          "s9"."item_id" IS NOT NULL
          AND "s9"."role" IS NOT NULL
          AND "s9"."group_id" IS NOT NULL
          AND "s10"."profile_id" IS NOT NULL
          AND "s10"."group_id" IS NOT NULL
          AND "s10"."group_id" = "s9"."group_id"
          AND "s11"."user_id" IS NOT NULL
          AND "s11"."profile_id" IS NOT NULL
          AND "s11"."profile_id" = "s10"."profile_id"
          AND "s9"."role" IN ('viewer'::text, 'editor'::text)
        UNION ALL
        SELECT
          "s13"."user_id" AS "t0_value",
          'editor' AS "t1_value",
          "s12"."item_id" AS "t2_value"
        FROM
          "public"."team_root_folders" AS "s12"
          CROSS JOIN "public"."team_roles" AS "s13"
        WHERE
          "s12"."item_id" IS NOT NULL
          AND "s12"."team_id" IS NOT NULL
          AND "s13"."user_id" IS NOT NULL
          AND "s13"."role" IS NOT NULL
          AND "s13"."team_id" IS NOT NULL
          AND "s13"."team_id" = "s12"."team_id"
          AND "s13"."role" IN ('lead'::text, 'owner'::text)
        UNION ALL
        SELECT
          "s15"."user_id" AS "t0_value",
          'folder_viewer' AS "t1_value",
          "s14"."item_id" AS "t2_value"
        FROM
          "public"."team_root_folders" AS "s14"
          CROSS JOIN "public"."team_roles" AS "s15"
        WHERE
          "s14"."item_id" IS NOT NULL
          AND "s14"."team_id" IS NOT NULL
          AND "s15"."user_id" IS NOT NULL
          AND "s15"."role" IS NOT NULL
          AND "s15"."team_id" IS NOT NULL
          AND "s15"."team_id" = "s14"."team_id"
          AND "s15"."role" IN ('member'::text, 'lead'::text)
        UNION ALL
        SELECT
          "s16"."user_id" AS "t0_value",
          'editor' AS "t1_value",
          "s16"."item_id" AS "t2_value"
        FROM
          "public"."personal_root_folders" AS "s16"
        WHERE
          "s16"."item_id" IS NOT NULL
          AND "s16"."user_id" IS NOT NULL
        UNION ALL
        SELECT
          "s17"."user_id" AS "t0_value",
          'folder_viewer' AS "t1_value",
          "s17"."item_id" AS "t2_value"
        FROM
          "public"."archive_root_folders" AS "s17"
        WHERE
          "s17"."item_id" IS NOT NULL
          AND "s17"."user_id" IS NOT NULL
        UNION ALL
        SELECT
          "r20"."t0_value" AS "t0_value",
          'viewer' AS "t1_value",
          "s19"."item_id" AS "t2_value"
        FROM
          unnest($1::uuid[]) AS "a18" ("v0")
          CROSS JOIN "public"."module_root_folders" AS "s19"
          CROSS JOIN "verdict_shared_0" AS "r20"
        WHERE
          "s19"."item_id" IS NOT NULL
          AND "s19"."module" IS NOT NULL
          AND "s19"."organization_id" IS NOT NULL
          AND "s19"."module" = 'org_files'
          AND "s19"."organization_id" = "a18"."v0"
          AND "r20"."t1_value" = "a18"."v0"
        UNION ALL
        SELECT
          "r23"."t0_value" AS "t0_value",
          'editor' AS "t1_value",
          "s22"."item_id" AS "t2_value"
        FROM
          unnest($1::uuid[]) AS "a21" ("v0")
          CROSS JOIN "public"."module_root_folders" AS "s22"
          CROSS JOIN "verdict_shared_0" AS "r23"
        WHERE
          "s22"."item_id" IS NOT NULL
          AND "s22"."module" IS NOT NULL
          AND "s22"."organization_id" IS NOT NULL
          AND "s22"."module" = 'shared_templates'
          AND "s22"."organization_id" = "a21"."v0"
          AND "r23"."t1_value" = "a21"."v0"
        UNION ALL
        SELECT
          "r26"."t0_value" AS "t0_value",
          'folder_viewer' AS "t1_value",
          "s25"."item_id" AS "t2_value"
        FROM
          unnest($1::uuid[]) AS "a24" ("v0")
          CROSS JOIN "public"."module_root_folders" AS "s25"
          CROSS JOIN "verdict_shared_0" AS "r26"
        WHERE
          "s25"."item_id" IS NOT NULL
          AND "s25"."module" IS NOT NULL
          AND "s25"."organization_id" IS NOT NULL
          AND "s25"."organization_id" = "a24"."v0"
          AND "r26"."t1_value" = "a24"."v0"
          AND "s25"."module" IN ('projects'::text, 'notes'::text, 'archives'::text)
        UNION ALL
        SELECT
          "s29"."user_id" AS "t0_value",
          'folder_viewer' AS "t1_value",
          "s28"."item_id" AS "t2_value"
        FROM
          unnest($1::uuid[]) AS "a27" ("v0")
          CROSS JOIN "public"."module_root_folders" AS "s28"
          CROSS JOIN "public"."organization_roles" AS "s29"
        WHERE
          "s28"."item_id" IS NOT NULL
          AND "s28"."module" IS NOT NULL
          AND "s28"."organization_id" IS NOT NULL
          AND "s28"."module" = 'workspaces'
          AND "s28"."organization_id" = "a27"."v0"
          AND "s29"."user_id" IS NOT NULL
          AND "s29"."role" IS NOT NULL
          AND "s29"."organization_id" IS NOT NULL
          AND "s29"."organization_id" = "a27"."v0"
        UNION ALL
        SELECT
          "r32"."t0_value" AS "t0_value",
          'folder_viewer' AS "t1_value",
          "s31"."item_id" AS "t2_value"
        FROM
          unnest($1::uuid[]) AS "a30" ("v0")
          CROSS JOIN "public"."organization_system_folders" AS "s31"
          CROSS JOIN "verdict_shared_0" AS "r32"
        WHERE
          "s31"."item_id" IS NOT NULL
          AND "s31"."organization_id" IS NOT NULL
          AND "s31"."organization_id" = "a30"."v0"
          AND "r32"."t1_value" = "a30"."v0"
      ) AS "r33"
    WHERE
      "s3"."user_id" IS NOT NULL
      AND "s4"."id" IS NOT NULL
      AND "s4"."organization_id" IS NOT NULL
      AND "s4"."organization_id" = "a2"."v0"
      AND "s5"."descendant_id" IS NOT NULL
      AND "s5"."ancestor_id" IS NOT NULL
      AND "r33"."t2_value" = "s5"."ancestor_id"
      AND "r33"."t1_value" IN ('editor'::text)
      AND "r33"."t0_value" = "s3"."user_id"
      AND "s5"."descendant_id" = "s4"."id"
      AND NOT (
        (
          EXISTS (
            SELECT
              1
            FROM
              "public"."suspended_users" AS "s34"
            WHERE
              "s34"."user_id" IS NOT NULL
              AND "s34"."user_id" = "s3"."user_id"
          )
        )
      )
      AND 'edit' = 'edit'
      AND "s4"."id" = $2::uuid
  ) AS "verdict_distinct_bindings"
-- Parameters: ["{\"00000000-0000-0000-0000-000000000098\"}","00000000-0000-0000-0000-000000000004"]
