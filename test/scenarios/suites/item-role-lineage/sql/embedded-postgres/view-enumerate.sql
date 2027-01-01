SELECT DISTINCT
  'identity:Item' AS "t0_tag",
  "rel_belongs_to_3"."id" AS "t0_value"
FROM
  "public"."active_users" AS "rel_is_active_1"
  CROSS JOIN unnest($2::uuid[]) AS "a2" ("v0")
  JOIN "public"."items" AS "rel_belongs_to_3" ON "rel_belongs_to_3"."organization_id" = "a2"."v0"
WHERE
  "rel_is_active_1"."user_id" = $1::uuid
  AND "rel_belongs_to_3"."id" IS NOT NULL
  AND (
    EXISTS (
      SELECT
        1
      FROM
        "public"."item_lineage" AS "rel_is_within_4"
        CROSS JOIN (
          SELECT
            $1::uuid AS "v0",
            "rel_user_share_5"."role" AS "v1",
            "rel_user_share_5"."item_id" AS "v2"
          FROM
            "public"."item_shares" AS "rel_user_share_5"
          WHERE
            "rel_user_share_5"."item_id" IS NOT NULL
            AND "rel_user_share_5"."user_id" = $1::uuid
            AND "rel_user_share_5"."role" IN ('viewer'::text, 'editor'::text)
          UNION ALL
          SELECT
            $1::uuid AS "v0",
            "rel_shared_with_team_7"."role" AS "v1",
            "rel_shared_with_team_7"."item_id" AS "v2"
          FROM
            "public"."team_roles" AS "rel_has_team_role_6"
            JOIN "public"."team_shares" AS "rel_shared_with_team_7" ON "rel_shared_with_team_7"."team_id" = "rel_has_team_role_6"."team_id"
          WHERE
            "rel_has_team_role_6"."user_id" = $1::uuid
            AND "rel_shared_with_team_7"."item_id" IS NOT NULL
            AND "rel_shared_with_team_7"."role" IN ('viewer'::text, 'editor'::text)
            AND "rel_has_team_role_6"."role" IN ('member'::text, 'lead'::text)
          UNION ALL
          SELECT
            $1::uuid AS "v0",
            "rel_shared_with_group_10"."role" AS "v1",
            "rel_shared_with_group_10"."item_id" AS "v2"
          FROM
            "public"."linked_profiles" AS "rel_linked_profile_8"
            JOIN "public"."group_profiles" AS "rel_group_profile_9" ON "rel_group_profile_9"."profile_id" = "rel_linked_profile_8"."profile_id"
            JOIN "public"."group_shares" AS "rel_shared_with_group_10" ON "rel_shared_with_group_10"."group_id" = "rel_group_profile_9"."group_id"
          WHERE
            "rel_linked_profile_8"."user_id" = $1::uuid
            AND "rel_shared_with_group_10"."item_id" IS NOT NULL
            AND "rel_shared_with_group_10"."role" IN ('viewer'::text, 'editor'::text)
          UNION ALL
          SELECT
            $1::uuid AS "v0",
            'editor' AS "v1",
            "rel_team_root_folder_12"."item_id" AS "v2"
          FROM
            "public"."team_roles" AS "rel_has_team_role_11"
            JOIN "public"."team_root_folders" AS "rel_team_root_folder_12" ON "rel_team_root_folder_12"."team_id" = "rel_has_team_role_11"."team_id"
          WHERE
            "rel_has_team_role_11"."user_id" = $1::uuid
            AND "rel_team_root_folder_12"."item_id" IS NOT NULL
            AND "rel_has_team_role_11"."role" IN ('lead'::text, 'owner'::text)
          UNION ALL
          SELECT
            $1::uuid AS "v0",
            'editor' AS "v1",
            "rel_personal_root_folder_13"."item_id" AS "v2"
          FROM
            "public"."personal_root_folders" AS "rel_personal_root_folder_13"
          WHERE
            "rel_personal_root_folder_13"."item_id" IS NOT NULL
            AND "rel_personal_root_folder_13"."user_id" = $1::uuid
          UNION ALL
          SELECT
            $1::uuid AS "v0",
            "v20"."v1" AS "v1",
            "rel_module_root_folder_14"."item_id" AS "v2"
          FROM
            "public"."module_root_folders" AS "rel_module_root_folder_14"
            JOIN "public"."organization_roles" AS "rel_has_org_role_15" ON "rel_has_org_role_15"."organization_id" = "rel_module_root_folder_14"."organization_id"
            JOIN unnest($2::uuid[]) AS "a16" ("v0") ON "a16"."v0" = "rel_module_root_folder_14"."organization_id"
            CROSS JOIN (
              VALUES
                (0, 'viewer'),
                (1, 'editor')
            ) AS "v20" ("arm", "v1")
          WHERE
            "rel_module_root_folder_14"."item_id" IS NOT NULL
            AND "rel_module_root_folder_14"."module" IS NOT NULL
            AND "rel_has_org_role_15"."user_id" = $1::uuid
            AND "rel_has_org_role_15"."role" IN ('staff'::text, 'admin'::text)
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
        "rel_is_within_4"."descendant_id" = "rel_belongs_to_3"."id"
        AND "r21"."v0" = $1::uuid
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
        AND "rel_is_folder_22"."id" = "rel_belongs_to_3"."id"
        AND (
          EXISTS (
            SELECT
              1
            FROM
              "public"."team_root_folders" AS "rel_team_root_folder_23"
              CROSS JOIN "public"."team_roles" AS "rel_has_team_role_24"
            WHERE
              "rel_team_root_folder_23"."item_id" = "rel_belongs_to_3"."id"
              AND "rel_has_team_role_24"."user_id" = $1::uuid
              AND "rel_has_team_role_24"."team_id" = "rel_team_root_folder_23"."team_id"
              AND "rel_has_team_role_24"."role" IN ('member'::text, 'lead'::text)
          )
          OR EXISTS (
            SELECT
              1
            FROM
              "public"."archive_root_folders" AS "rel_archive_root_folder_25"
            WHERE
              "rel_archive_root_folder_25"."item_id" = "rel_belongs_to_3"."id"
              AND "rel_archive_root_folder_25"."user_id" = $1::uuid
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
              AND "rel_module_root_folder_26"."item_id" = "rel_belongs_to_3"."id"
              AND "rel_has_org_role_27"."role" IS NOT NULL
              AND "rel_has_org_role_27"."user_id" = $1::uuid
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
              "rel_org_system_folder_32"."item_id" = "rel_belongs_to_3"."id"
              AND "rel_has_org_role_33"."user_id" = $1::uuid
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
        "rel_is_suspended_36"."user_id" = $1::uuid
    )
  )
-- Parameters: ["00000000-0000-0000-0000-000000000091","{\"00000000-0000-0000-0000-000000000098\"}"]
