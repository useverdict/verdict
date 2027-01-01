SELECT DISTINCT
  'identity:User' AS "t0_tag",
  "rel_is_active_3"."user_id" AS "t0_value"
FROM
  "public"."items" AS "rel_belongs_to_1"
  JOIN unnest($2::uuid[]) AS "a2" ("v0") ON "a2"."v0" = "rel_belongs_to_1"."organization_id"
  CROSS JOIN "public"."active_users" AS "rel_is_active_3"
WHERE
  "rel_belongs_to_1"."id" = $1::uuid
  AND "rel_is_active_3"."user_id" IS NOT NULL
  AND (
    EXISTS (
      SELECT
        1
      FROM
        "public"."item_lineage" AS "rel_is_within_4"
        CROSS JOIN (
          SELECT
            "rel_user_share_5"."user_id" AS "v0",
            "rel_user_share_5"."role" AS "v1",
            "rel_user_share_5"."item_id" AS "v2"
          FROM
            "public"."item_shares" AS "rel_user_share_5"
          WHERE
            "rel_user_share_5"."user_id" IS NOT NULL
            AND "rel_user_share_5"."item_id" IS NOT NULL
            AND "rel_user_share_5"."role" IN ('viewer'::text, 'editor'::text)
          UNION ALL
          SELECT
            "rel_has_team_role_7"."user_id" AS "v0",
            "rel_shared_with_team_6"."role" AS "v1",
            "rel_shared_with_team_6"."item_id" AS "v2"
          FROM
            "public"."team_shares" AS "rel_shared_with_team_6"
            JOIN "public"."team_roles" AS "rel_has_team_role_7" ON "rel_has_team_role_7"."team_id" = "rel_shared_with_team_6"."team_id"
          WHERE
            "rel_shared_with_team_6"."item_id" IS NOT NULL
            AND "rel_has_team_role_7"."user_id" IS NOT NULL
            AND "rel_shared_with_team_6"."role" IN ('viewer'::text, 'editor'::text)
            AND "rel_has_team_role_7"."role" IN ('member'::text, 'lead'::text)
          UNION ALL
          SELECT
            "rel_linked_profile_10"."user_id" AS "v0",
            "rel_shared_with_group_8"."role" AS "v1",
            "rel_shared_with_group_8"."item_id" AS "v2"
          FROM
            "public"."group_shares" AS "rel_shared_with_group_8"
            JOIN "public"."group_profiles" AS "rel_group_profile_9" ON "rel_group_profile_9"."group_id" = "rel_shared_with_group_8"."group_id"
            JOIN "public"."linked_profiles" AS "rel_linked_profile_10" ON "rel_linked_profile_10"."profile_id" = "rel_group_profile_9"."profile_id"
          WHERE
            "rel_shared_with_group_8"."item_id" IS NOT NULL
            AND "rel_linked_profile_10"."user_id" IS NOT NULL
            AND "rel_shared_with_group_8"."role" IN ('viewer'::text, 'editor'::text)
          UNION ALL
          SELECT
            "rel_has_team_role_12"."user_id" AS "v0",
            'editor' AS "v1",
            "rel_team_root_folder_11"."item_id" AS "v2"
          FROM
            "public"."team_root_folders" AS "rel_team_root_folder_11"
            JOIN "public"."team_roles" AS "rel_has_team_role_12" ON "rel_has_team_role_12"."team_id" = "rel_team_root_folder_11"."team_id"
          WHERE
            "rel_team_root_folder_11"."item_id" IS NOT NULL
            AND "rel_has_team_role_12"."user_id" IS NOT NULL
            AND "rel_has_team_role_12"."role" IN ('lead'::text, 'owner'::text)
          UNION ALL
          SELECT
            "rel_personal_root_folder_13"."user_id" AS "v0",
            'editor' AS "v1",
            "rel_personal_root_folder_13"."item_id" AS "v2"
          FROM
            "public"."personal_root_folders" AS "rel_personal_root_folder_13"
          WHERE
            "rel_personal_root_folder_13"."item_id" IS NOT NULL
            AND "rel_personal_root_folder_13"."user_id" IS NOT NULL
          UNION ALL
          SELECT
            "rel_has_org_role_16"."user_id" AS "v0",
            "v20"."v1" AS "v1",
            "rel_module_root_folder_14"."item_id" AS "v2"
          FROM
            "public"."module_root_folders" AS "rel_module_root_folder_14"
            JOIN unnest($2::uuid[]) AS "a15" ("v0") ON "a15"."v0" = "rel_module_root_folder_14"."organization_id"
            JOIN "public"."organization_roles" AS "rel_has_org_role_16" ON "rel_has_org_role_16"."organization_id" = "rel_module_root_folder_14"."organization_id"
            CROSS JOIN (
              VALUES
                (0, 'viewer'),
                (1, 'editor')
            ) AS "v20" ("arm", "v1")
          WHERE
            "rel_module_root_folder_14"."item_id" IS NOT NULL
            AND "rel_module_root_folder_14"."module" IS NOT NULL
            AND "rel_has_org_role_16"."user_id" IS NOT NULL
            AND "rel_has_org_role_16"."role" IN ('staff'::text, 'admin'::text)
            AND (
              (
                "v20"."arm" = 0
                AND "rel_module_root_folder_14"."module" = 'org_files'
              )
              OR (
                "v20"."arm" = 1
                AND "rel_module_root_folder_14"."module" = 'shared_templates'
              )
            )
        ) AS "r21"
      WHERE
        "rel_is_within_4"."descendant_id" = $1::uuid
        AND "r21"."v0" = "rel_is_active_3"."user_id"
        AND "r21"."v2" = "rel_is_within_4"."ancestor_id"
        AND "r21"."v1" IN ('viewer'::text, 'editor'::text)
    )
    OR EXISTS (
      SELECT
        1
      FROM
        "public"."items" AS "rel_is_folder_22"
      WHERE
        "rel_is_folder_22"."kind" = 'folder'
        AND "rel_is_folder_22"."id" = $1::uuid
        AND (
          EXISTS (
            SELECT
              1
            FROM
              "public"."team_root_folders" AS "rel_team_root_folder_23"
              CROSS JOIN "public"."team_roles" AS "rel_has_team_role_24"
            WHERE
              "rel_team_root_folder_23"."item_id" = $1::uuid
              AND "rel_has_team_role_24"."user_id" = "rel_is_active_3"."user_id"
              AND "rel_has_team_role_24"."team_id" = "rel_team_root_folder_23"."team_id"
              AND "rel_has_team_role_24"."role" IN ('member'::text, 'lead'::text)
          )
          OR EXISTS (
            SELECT
              1
            FROM
              "public"."archive_root_folders" AS "rel_archive_root_folder_25"
            WHERE
              "rel_archive_root_folder_25"."item_id" = $1::uuid
              AND "rel_archive_root_folder_25"."user_id" = "rel_is_active_3"."user_id"
          )
          OR EXISTS (
            SELECT
              1
            FROM
              "public"."module_root_folders" AS "rel_module_root_folder_26"
              CROSS JOIN "public"."organization_roles" AS "rel_has_org_role_27"
              CROSS JOIN unnest($2::uuid[]) AS "a28" ("v0")
            WHERE
              "rel_module_root_folder_26"."module" IS NOT NULL
              AND "rel_module_root_folder_26"."item_id" = $1::uuid
              AND "rel_has_org_role_27"."role" IS NOT NULL
              AND "rel_has_org_role_27"."user_id" = "rel_is_active_3"."user_id"
              AND "rel_has_org_role_27"."organization_id" = "rel_module_root_folder_26"."organization_id"
              AND "a28"."v0" = "rel_module_root_folder_26"."organization_id"
              AND (
                (
                  "rel_has_org_role_27"."role" IN ('staff'::text, 'admin'::text)
                  AND "rel_module_root_folder_26"."module" IN ('projects'::text, 'notes'::text, 'archives'::text)
                )
                OR "rel_module_root_folder_26"."module" = 'workspaces'
              )
          )
          OR EXISTS (
            SELECT
              1
            FROM
              "public"."organization_system_folders" AS "rel_org_system_folder_32"
              CROSS JOIN "public"."organization_roles" AS "rel_has_org_role_33"
              CROSS JOIN unnest($2::uuid[]) AS "a34" ("v0")
            WHERE
              "rel_org_system_folder_32"."item_id" = $1::uuid
              AND "rel_has_org_role_33"."user_id" = "rel_is_active_3"."user_id"
              AND "rel_has_org_role_33"."organization_id" = "rel_org_system_folder_32"."organization_id"
              AND "rel_has_org_role_33"."role" IN ('staff'::text, 'admin'::text)
              AND "a34"."v0" = "rel_org_system_folder_32"."organization_id"
          )
        )
    )
  )
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        "public"."suspended_users" AS "rel_is_suspended_36"
      WHERE
        "rel_is_suspended_36"."user_id" = "rel_is_active_3"."user_id"
    )
  )
-- Parameters: ["00000000-0000-0000-0000-000000000004","{\"00000000-0000-0000-0000-000000000098\"}"]
