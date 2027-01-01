SELECT
  EXISTS (
    (
      SELECT
        1
      WHERE
        EXISTS (
          SELECT
            1
          FROM
            "public"."items" AS "rel_belongs_to_1"
            CROSS JOIN "public"."active_users" AS "rel_is_active_2"
          WHERE
            "rel_belongs_to_1"."id" = $2::uuid
            AND "rel_belongs_to_1"."organization_id" = ($3::uuid[]) [1]
            AND "rel_is_active_2"."user_id" = $1::uuid
            AND (
              EXISTS (
                SELECT
                  1
                FROM
                  "public"."item_lineage" AS "rel_is_within_3"
                WHERE
                  "rel_is_within_3"."ancestor_id" IS NOT NULL
                  AND "rel_is_within_3"."descendant_id" = $2::uuid
                  AND (
                    (
                      EXISTS (
                        SELECT
                          1
                        FROM
                          "public"."item_shares" AS "rel_user_share_4"
                        WHERE
                          "rel_user_share_4"."user_id" = $1::uuid
                          AND "rel_user_share_4"."item_id" = "rel_is_within_3"."ancestor_id"
                          AND "rel_user_share_4"."role" IN ('viewer'::text, 'editor'::text)
                      )
                      OR EXISTS (
                        SELECT
                          1
                        FROM
                          "public"."team_shares" AS "rel_shared_with_team_5"
                          CROSS JOIN "public"."team_roles" AS "rel_has_team_role_6"
                        WHERE
                          "rel_shared_with_team_5"."item_id" = "rel_is_within_3"."ancestor_id"
                          AND "rel_has_team_role_6"."user_id" = $1::uuid
                          AND "rel_has_team_role_6"."team_id" = "rel_shared_with_team_5"."team_id"
                          AND "rel_shared_with_team_5"."role" IN ('viewer'::text, 'editor'::text)
                          AND "rel_has_team_role_6"."role" IN ('member'::text, 'lead'::text)
                      )
                      OR EXISTS (
                        SELECT
                          1
                        FROM
                          "public"."group_shares" AS "rel_shared_with_group_7"
                          CROSS JOIN "public"."linked_profiles" AS "rel_linked_profile_8"
                          CROSS JOIN "public"."group_profiles" AS "rel_group_profile_9"
                        WHERE
                          "rel_shared_with_group_7"."item_id" = "rel_is_within_3"."ancestor_id"
                          AND "rel_linked_profile_8"."user_id" = $1::uuid
                          AND "rel_group_profile_9"."profile_id" = "rel_linked_profile_8"."profile_id"
                          AND "rel_group_profile_9"."group_id" = "rel_shared_with_group_7"."group_id"
                          AND "rel_shared_with_group_7"."role" IN ('viewer'::text, 'editor'::text)
                      )
                      OR EXISTS (
                        SELECT
                          1
                        FROM
                          "public"."team_root_folders" AS "rel_team_root_folder_10"
                          CROSS JOIN "public"."team_roles" AS "rel_has_team_role_11"
                        WHERE
                          "rel_team_root_folder_10"."item_id" = "rel_is_within_3"."ancestor_id"
                          AND "rel_has_team_role_11"."user_id" = $1::uuid
                          AND "rel_has_team_role_11"."team_id" = "rel_team_root_folder_10"."team_id"
                          AND "rel_has_team_role_11"."role" IN ('lead'::text, 'owner'::text)
                      )
                      OR EXISTS (
                        SELECT
                          1
                        FROM
                          "public"."personal_root_folders" AS "rel_personal_root_folder_12"
                        WHERE
                          "rel_personal_root_folder_12"."item_id" = "rel_is_within_3"."ancestor_id"
                          AND "rel_personal_root_folder_12"."user_id" = $1::uuid
                      )
                    )
                    OR (
                      EXISTS (
                        SELECT
                          1
                        FROM
                          "public"."organization_roles" AS "rel_has_org_role_14"
                        WHERE
                          "rel_has_org_role_14"."user_id" = $1::uuid
                          AND "rel_has_org_role_14"."organization_id" = ($3::uuid[]) [1]
                          AND "rel_has_org_role_14"."role" IN ('staff'::text, 'admin'::text)
                      )
                      AND EXISTS (
                        SELECT
                          1
                        FROM
                          "public"."module_root_folders" AS "rel_module_root_folder_13"
                        WHERE
                          "rel_module_root_folder_13"."item_id" = "rel_is_within_3"."ancestor_id"
                          AND "rel_module_root_folder_13"."module" IN ('org_files', 'shared_templates')
                          AND "rel_module_root_folder_13"."organization_id" = ($3::uuid[]) [1]
                      )
                    )
                  )
              )
              OR EXISTS (
                SELECT
                  1
                FROM
                  "public"."items" AS "rel_is_folder_16"
                WHERE
                  "rel_is_folder_16"."kind" = 'folder'
                  AND "rel_is_folder_16"."id" = $2::uuid
                  AND (
                    (
                      EXISTS (
                        SELECT
                          1
                        FROM
                          "public"."team_root_folders" AS "rel_team_root_folder_17"
                          CROSS JOIN "public"."team_roles" AS "rel_has_team_role_18"
                        WHERE
                          "rel_team_root_folder_17"."item_id" = $2::uuid
                          AND "rel_has_team_role_18"."user_id" = $1::uuid
                          AND "rel_has_team_role_18"."team_id" = "rel_team_root_folder_17"."team_id"
                          AND "rel_has_team_role_18"."role" IN ('member'::text, 'lead'::text)
                      )
                      OR EXISTS (
                        SELECT
                          1
                        FROM
                          "public"."archive_root_folders" AS "rel_archive_root_folder_19"
                        WHERE
                          "rel_archive_root_folder_19"."item_id" = $2::uuid
                          AND "rel_archive_root_folder_19"."user_id" = $1::uuid
                      )
                    )
                    OR (
                      EXISTS (
                        SELECT
                          1
                        FROM
                          "public"."organization_roles" AS "rel_has_org_role_14"
                        WHERE
                          "rel_has_org_role_14"."user_id" = $1::uuid
                          AND "rel_has_org_role_14"."organization_id" = ($3::uuid[]) [1]
                          AND "rel_has_org_role_14"."role" IN ('staff'::text, 'admin'::text)
                      )
                      AND (
                        EXISTS (
                          SELECT
                            1
                          FROM
                            "public"."module_root_folders" AS "rel_module_root_folder_20"
                          WHERE
                            "rel_module_root_folder_20"."item_id" = $2::uuid
                            AND "rel_module_root_folder_20"."organization_id" = ($3::uuid[]) [1]
                            AND "rel_module_root_folder_20"."module" IN ('projects'::text, 'notes'::text, 'archives'::text)
                        )
                        OR EXISTS (
                          SELECT
                            1
                          FROM
                            "public"."organization_system_folders" AS "rel_org_system_folder_23"
                          WHERE
                            "rel_org_system_folder_23"."item_id" = $2::uuid
                            AND "rel_org_system_folder_23"."organization_id" = ($3::uuid[]) [1]
                        )
                      )
                    )
                    OR (
                      EXISTS (
                        SELECT
                          1
                        FROM
                          "public"."organization_roles" AS "rel_has_org_role_22"
                        WHERE
                          "rel_has_org_role_22"."role" IS NOT NULL
                          AND "rel_has_org_role_22"."user_id" = $1::uuid
                          AND "rel_has_org_role_22"."organization_id" = ($3::uuid[]) [1]
                      )
                      AND EXISTS (
                        SELECT
                          1
                        FROM
                          "public"."module_root_folders" AS "rel_module_root_folder_21"
                        WHERE
                          "rel_module_root_folder_21"."item_id" = $2::uuid
                          AND "rel_module_root_folder_21"."module" = 'workspaces'
                          AND "rel_module_root_folder_21"."organization_id" = ($3::uuid[]) [1]
                      )
                    )
                  )
              )
            )
        )
    )
    EXCEPT
    (
      SELECT
        1
      WHERE
        EXISTS (
          SELECT
            1
          FROM
            "public"."suspended_users" AS "rel_is_suspended_24"
          WHERE
            "rel_is_suspended_24"."user_id" = $1::uuid
        )
    )
  ) AS result
-- Parameters: ["00000000-0000-0000-0000-000000000091","00000000-0000-0000-0000-000000000004","{\"00000000-0000-0000-0000-000000000098\"}"]
