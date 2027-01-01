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
            "public"."items" AS "rel_belongs_to_13"
            CROSS JOIN "public"."active_users" AS "rel_is_active_14"
          WHERE
            EXISTS (
              SELECT
                1
              FROM
                "public"."item_lineage" AS "rel_is_within_1"
              WHERE
                "rel_is_within_1"."ancestor_id" IS NOT NULL
                AND "rel_is_within_1"."descendant_id" = $2::uuid
                AND (
                  (
                    EXISTS (
                      SELECT
                        1
                      FROM
                        "public"."item_shares" AS "rel_user_share_2"
                      WHERE
                        "rel_user_share_2"."user_id" = $1::uuid
                        AND "rel_user_share_2"."item_id" = "rel_is_within_1"."ancestor_id"
                        AND "rel_user_share_2"."role" IN ('editor'::text)
                    )
                    OR EXISTS (
                      SELECT
                        1
                      FROM
                        "public"."team_shares" AS "rel_shared_with_team_3"
                        CROSS JOIN "public"."team_roles" AS "rel_has_team_role_4"
                      WHERE
                        "rel_shared_with_team_3"."item_id" = "rel_is_within_1"."ancestor_id"
                        AND "rel_has_team_role_4"."user_id" = $1::uuid
                        AND "rel_has_team_role_4"."team_id" = "rel_shared_with_team_3"."team_id"
                        AND "rel_shared_with_team_3"."role" IN ('editor'::text)
                        AND "rel_has_team_role_4"."role" IN ('member'::text, 'lead'::text)
                    )
                    OR EXISTS (
                      SELECT
                        1
                      FROM
                        "public"."group_shares" AS "rel_shared_with_group_5"
                        CROSS JOIN "public"."linked_profiles" AS "rel_linked_profile_6"
                        CROSS JOIN "public"."group_profiles" AS "rel_group_profile_7"
                      WHERE
                        "rel_shared_with_group_5"."item_id" = "rel_is_within_1"."ancestor_id"
                        AND "rel_linked_profile_6"."user_id" = $1::uuid
                        AND "rel_group_profile_7"."profile_id" = "rel_linked_profile_6"."profile_id"
                        AND "rel_group_profile_7"."group_id" = "rel_shared_with_group_5"."group_id"
                        AND "rel_shared_with_group_5"."role" IN ('editor'::text)
                    )
                    OR EXISTS (
                      SELECT
                        1
                      FROM
                        "public"."team_root_folders" AS "rel_team_root_folder_8"
                        CROSS JOIN "public"."team_roles" AS "rel_has_team_role_9"
                      WHERE
                        "rel_team_root_folder_8"."item_id" = "rel_is_within_1"."ancestor_id"
                        AND "rel_has_team_role_9"."user_id" = $1::uuid
                        AND "rel_has_team_role_9"."team_id" = "rel_team_root_folder_8"."team_id"
                        AND "rel_has_team_role_9"."role" IN ('lead'::text, 'owner'::text)
                    )
                    OR EXISTS (
                      SELECT
                        1
                      FROM
                        "public"."personal_root_folders" AS "rel_personal_root_folder_10"
                      WHERE
                        "rel_personal_root_folder_10"."item_id" = "rel_is_within_1"."ancestor_id"
                        AND "rel_personal_root_folder_10"."user_id" = $1::uuid
                    )
                  )
                  OR (
                    EXISTS (
                      SELECT
                        1
                      FROM
                        "public"."organization_roles" AS "rel_has_org_role_12"
                      WHERE
                        "rel_has_org_role_12"."user_id" = $1::uuid
                        AND "rel_has_org_role_12"."organization_id" = ($3::uuid[]) [1]
                        AND "rel_has_org_role_12"."role" IN ('staff'::text, 'admin'::text)
                    )
                    AND EXISTS (
                      SELECT
                        1
                      FROM
                        "public"."module_root_folders" AS "rel_module_root_folder_11"
                      WHERE
                        "rel_module_root_folder_11"."item_id" = "rel_is_within_1"."ancestor_id"
                        AND "rel_module_root_folder_11"."module" = 'shared_templates'
                        AND "rel_module_root_folder_11"."organization_id" = ($3::uuid[]) [1]
                    )
                  )
                )
            )
            AND "rel_belongs_to_13"."id" = $2::uuid
            AND "rel_belongs_to_13"."organization_id" = ($3::uuid[]) [1]
            AND "rel_is_active_14"."user_id" = $1::uuid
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
            "public"."suspended_users" AS "rel_is_suspended_15"
          WHERE
            "rel_is_suspended_15"."user_id" = $1::uuid
        )
    )
  ) AS result
-- Parameters: ["00000000-0000-0000-0000-000000000091","00000000-0000-0000-0000-000000000004","{\"00000000-0000-0000-0000-000000000098\"}"]
