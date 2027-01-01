SELECT
  EXISTS (
    SELECT
      1
    FROM
      "public"."active_users" AS "rel_is_active_1"
      CROSS JOIN "public"."items" AS "rel_belongs_to_2"
      JOIN unnest($3::uuid[]) AS "a3" ("v0") ON "a3"."v0" = "rel_belongs_to_2"."organization_id"
    WHERE
      "rel_is_active_1"."user_id" = $1::uuid
      AND "rel_belongs_to_2"."id" = $2::uuid
      AND (
        EXISTS (
          SELECT
            1
          FROM
            "public"."item_lineage" AS "rel_is_within_4"
          WHERE
            "rel_is_within_4"."ancestor_id" IS NOT NULL
            AND "rel_is_within_4"."descendant_id" = $2::uuid
            AND (
              (
                EXISTS (
                  SELECT
                    1
                  FROM
                    "public"."item_shares" AS "rel_user_share_5"
                  WHERE
                    "rel_user_share_5"."user_id" = $1::uuid
                    AND "rel_user_share_5"."item_id" = "rel_is_within_4"."ancestor_id"
                    AND "rel_user_share_5"."role" IN ('viewer'::text, 'editor'::text)
                )
                OR EXISTS (
                  SELECT
                    1
                  FROM
                    "public"."team_shares" AS "rel_shared_with_team_6"
                    CROSS JOIN "public"."team_roles" AS "rel_has_team_role_7"
                  WHERE
                    "rel_shared_with_team_6"."item_id" = "rel_is_within_4"."ancestor_id"
                    AND "rel_has_team_role_7"."role" IN ('member'::text, 'lead'::text)
                    AND "rel_has_team_role_7"."user_id" = $1::uuid
                    AND "rel_has_team_role_7"."team_id" = "rel_shared_with_team_6"."team_id"
                    AND "rel_shared_with_team_6"."role" IN ('viewer'::text, 'editor'::text)
                )
                OR EXISTS (
                  SELECT
                    1
                  FROM
                    "public"."group_shares" AS "rel_shared_with_group_8"
                    CROSS JOIN "public"."linked_profiles" AS "rel_linked_profile_9"
                    CROSS JOIN "public"."group_profiles" AS "rel_group_profile_10"
                  WHERE
                    "rel_shared_with_group_8"."item_id" = "rel_is_within_4"."ancestor_id"
                    AND "rel_linked_profile_9"."user_id" = $1::uuid
                    AND "rel_group_profile_10"."profile_id" = "rel_linked_profile_9"."profile_id"
                    AND "rel_group_profile_10"."group_id" = "rel_shared_with_group_8"."group_id"
                    AND "rel_shared_with_group_8"."role" IN ('viewer'::text, 'editor'::text)
                )
                OR EXISTS (
                  SELECT
                    1
                  FROM
                    "public"."team_root_folders" AS "rel_team_root_folder_11"
                    CROSS JOIN "public"."team_roles" AS "rel_has_team_role_12"
                  WHERE
                    "rel_team_root_folder_11"."item_id" = "rel_is_within_4"."ancestor_id"
                    AND "rel_has_team_role_12"."role" IN ('lead'::text, 'owner'::text)
                    AND "rel_has_team_role_12"."user_id" = $1::uuid
                    AND "rel_has_team_role_12"."team_id" = "rel_team_root_folder_11"."team_id"
                    AND 'editor' IN ('viewer'::text, 'editor'::text)
                )
                OR EXISTS (
                  SELECT
                    1
                  FROM
                    "public"."personal_root_folders" AS "rel_personal_root_folder_13"
                  WHERE
                    "rel_personal_root_folder_13"."item_id" = "rel_is_within_4"."ancestor_id"
                    AND "rel_personal_root_folder_13"."user_id" = $1::uuid
                    AND 'editor' IN ('viewer'::text, 'editor'::text)
                )
                OR EXISTS (
                  SELECT
                    1
                  FROM
                    "public"."module_root_folders" AS "rel_module_root_folder_14"
                    CROSS JOIN "public"."organization_roles" AS "rel_has_org_role_15"
                    CROSS JOIN unnest($3::uuid[]) AS "a16" ("v0")
                    CROSS JOIN (
                      VALUES
                        (0, 'viewer'),
                        (1, 'editor')
                    ) AS "v20" ("arm", "v1")
                  WHERE
                    "rel_module_root_folder_14"."module" IS NOT NULL
                    AND "rel_module_root_folder_14"."item_id" = "rel_is_within_4"."ancestor_id"
                    AND "rel_has_org_role_15"."role" IN ('staff'::text, 'admin'::text)
                    AND "rel_has_org_role_15"."user_id" = $1::uuid
                    AND "rel_has_org_role_15"."organization_id" = "rel_module_root_folder_14"."organization_id"
                    AND "a16"."v0" = "rel_module_root_folder_14"."organization_id"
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
                    AND "v20"."v1" IN ('viewer'::text, 'editor'::text)
                )
              )
            )
        )
        OR EXISTS (
          SELECT
            1
          FROM
            "public"."items" AS "rel_is_folder_21"
          WHERE
            "rel_is_folder_21"."kind" = 'folder'
            AND "rel_is_folder_21"."id" = $2::uuid
            AND (
              EXISTS (
                SELECT
                  1
                FROM
                  "public"."team_root_folders" AS "rel_team_root_folder_22"
                  CROSS JOIN "public"."team_roles" AS "rel_has_team_role_23"
                WHERE
                  "rel_team_root_folder_22"."item_id" = $2::uuid
                  AND "rel_has_team_role_23"."role" IN ('member'::text, 'lead'::text)
                  AND "rel_has_team_role_23"."user_id" = $1::uuid
                  AND "rel_has_team_role_23"."team_id" = "rel_team_root_folder_22"."team_id"
              )
              OR EXISTS (
                SELECT
                  1
                FROM
                  "public"."archive_root_folders" AS "rel_archive_root_folder_24"
                WHERE
                  "rel_archive_root_folder_24"."item_id" = $2::uuid
                  AND "rel_archive_root_folder_24"."user_id" = $1::uuid
              )
              OR EXISTS (
                SELECT
                  1
                FROM
                  "public"."module_root_folders" AS "rel_module_root_folder_25"
                  CROSS JOIN "public"."organization_roles" AS "rel_has_org_role_26"
                  CROSS JOIN unnest($3::uuid[]) AS "a27" ("v0")
                WHERE
                  "rel_module_root_folder_25"."module" IS NOT NULL
                  AND "rel_module_root_folder_25"."item_id" = $2::uuid
                  AND "rel_has_org_role_26"."role" IS NOT NULL
                  AND "rel_has_org_role_26"."user_id" = $1::uuid
                  AND "rel_has_org_role_26"."organization_id" = "rel_module_root_folder_25"."organization_id"
                  AND "a27"."v0" = "rel_module_root_folder_25"."organization_id"
                  AND (
                    (
                      "rel_has_org_role_26"."role" IN ('staff'::text, 'admin'::text)
                      AND "rel_module_root_folder_25"."module" IN ('projects'::text, 'notes'::text, 'archives'::text)
                    )
                    OR "rel_module_root_folder_25"."module" = 'workspaces'
                  )
              )
              OR EXISTS (
                SELECT
                  1
                FROM
                  "public"."organization_system_folders" AS "rel_org_system_folder_31"
                  CROSS JOIN "public"."organization_roles" AS "rel_has_org_role_32"
                  CROSS JOIN unnest($3::uuid[]) AS "a33" ("v0")
                WHERE
                  "rel_org_system_folder_31"."item_id" = $2::uuid
                  AND "rel_has_org_role_32"."role" IN ('staff'::text, 'admin'::text)
                  AND "rel_has_org_role_32"."user_id" = $1::uuid
                  AND "rel_has_org_role_32"."organization_id" = "rel_org_system_folder_31"."organization_id"
                  AND "a33"."v0" = "rel_org_system_folder_31"."organization_id"
              )
            )
        )
      )
      AND NOT (
        EXISTS (
          SELECT
            1
          FROM
            "public"."suspended_users" AS "rel_is_suspended_35"
          WHERE
            "rel_is_suspended_35"."user_id" = $1::uuid
        )
      )
  ) AS result
-- Parameters: ["00000000-0000-0000-0000-000000000091","00000000-0000-0000-0000-000000000004","{\"00000000-0000-0000-0000-000000000098\"}"]
