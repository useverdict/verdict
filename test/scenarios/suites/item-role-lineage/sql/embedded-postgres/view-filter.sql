SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY
-- Parameters: []

SAVEPOINT verdict_filter_chunk
-- Parameters: []

SELECT DISTINCT
  'identity:Item' AS "t0_tag",
  "rel_belongs_to_3"."id" AS "t0_value"
FROM
  "public"."active_users" AS "rel_is_active_1"
  CROSS JOIN unnest($2::uuid[]) AS "a2" ("v0")
  JOIN "public"."items" AS "rel_belongs_to_3" ON "rel_belongs_to_3"."organization_id" = "a2"."v0"
  JOIN unnest($3::uuid[]) AS "a4" ("v0") ON "a4"."v0" = "rel_belongs_to_3"."id"
WHERE
  "rel_is_active_1"."user_id" = $1::uuid
  AND (
    EXISTS (
      SELECT
        1
      FROM
        "public"."item_lineage" AS "rel_is_within_5"
        CROSS JOIN (
          SELECT
            $1::uuid AS "v0",
            "rel_user_share_6"."role" AS "v1",
            "rel_user_share_6"."item_id" AS "v2"
          FROM
            "public"."item_shares" AS "rel_user_share_6"
          WHERE
            "rel_user_share_6"."item_id" IS NOT NULL
            AND "rel_user_share_6"."user_id" = $1::uuid
            AND "rel_user_share_6"."role" IN ('viewer'::text, 'editor'::text)
          UNION ALL
          SELECT
            $1::uuid AS "v0",
            "rel_shared_with_team_8"."role" AS "v1",
            "rel_shared_with_team_8"."item_id" AS "v2"
          FROM
            "public"."team_roles" AS "rel_has_team_role_7"
            JOIN "public"."team_shares" AS "rel_shared_with_team_8" ON "rel_shared_with_team_8"."team_id" = "rel_has_team_role_7"."team_id"
          WHERE
            "rel_has_team_role_7"."user_id" = $1::uuid
            AND "rel_shared_with_team_8"."item_id" IS NOT NULL
            AND "rel_shared_with_team_8"."role" IN ('viewer'::text, 'editor'::text)
            AND "rel_has_team_role_7"."role" IN ('member'::text, 'lead'::text)
          UNION ALL
          SELECT
            $1::uuid AS "v0",
            "rel_shared_with_group_11"."role" AS "v1",
            "rel_shared_with_group_11"."item_id" AS "v2"
          FROM
            "public"."linked_profiles" AS "rel_linked_profile_9"
            JOIN "public"."group_profiles" AS "rel_group_profile_10" ON "rel_group_profile_10"."profile_id" = "rel_linked_profile_9"."profile_id"
            JOIN "public"."group_shares" AS "rel_shared_with_group_11" ON "rel_shared_with_group_11"."group_id" = "rel_group_profile_10"."group_id"
          WHERE
            "rel_linked_profile_9"."user_id" = $1::uuid
            AND "rel_shared_with_group_11"."item_id" IS NOT NULL
            AND "rel_shared_with_group_11"."role" IN ('viewer'::text, 'editor'::text)
          UNION ALL
          SELECT
            $1::uuid AS "v0",
            'editor' AS "v1",
            "rel_team_root_folder_13"."item_id" AS "v2"
          FROM
            "public"."team_roles" AS "rel_has_team_role_12"
            JOIN "public"."team_root_folders" AS "rel_team_root_folder_13" ON "rel_team_root_folder_13"."team_id" = "rel_has_team_role_12"."team_id"
          WHERE
            "rel_has_team_role_12"."user_id" = $1::uuid
            AND "rel_team_root_folder_13"."item_id" IS NOT NULL
            AND "rel_has_team_role_12"."role" IN ('lead'::text, 'owner'::text)
          UNION ALL
          SELECT
            $1::uuid AS "v0",
            'editor' AS "v1",
            "rel_personal_root_folder_14"."item_id" AS "v2"
          FROM
            "public"."personal_root_folders" AS "rel_personal_root_folder_14"
          WHERE
            "rel_personal_root_folder_14"."item_id" IS NOT NULL
            AND "rel_personal_root_folder_14"."user_id" = $1::uuid
          UNION ALL
          SELECT
            $1::uuid AS "v0",
            "v21"."v1" AS "v1",
            "rel_module_root_folder_15"."item_id" AS "v2"
          FROM
            "public"."module_root_folders" AS "rel_module_root_folder_15"
            JOIN "public"."organization_roles" AS "rel_has_org_role_16" ON "rel_has_org_role_16"."organization_id" = "rel_module_root_folder_15"."organization_id"
            JOIN unnest($2::uuid[]) AS "a17" ("v0") ON "a17"."v0" = "rel_module_root_folder_15"."organization_id"
            CROSS JOIN (
              VALUES
                (0, 'viewer'),
                (1, 'editor')
            ) AS "v21" ("arm", "v1")
          WHERE
            "rel_module_root_folder_15"."item_id" IS NOT NULL
            AND "rel_module_root_folder_15"."module" IS NOT NULL
            AND "rel_has_org_role_16"."user_id" = $1::uuid
            AND "rel_has_org_role_16"."role" IN ('staff'::text, 'admin'::text)
            AND (
              (
                "v21"."arm" = 0
                AND "rel_module_root_folder_15"."module" = 'org_files'
              )
              OR (
                "v21"."arm" = 1
                AND "rel_module_root_folder_15"."module" = 'shared_templates'
              )
            )
        ) AS "r22"
      WHERE
        "rel_is_within_5"."descendant_id" = "rel_belongs_to_3"."id"
        AND "r22"."v0" = $1::uuid
        AND "r22"."v2" = "rel_is_within_5"."ancestor_id"
        AND "r22"."v1" IN ('viewer'::text, 'editor'::text)
    )
    OR EXISTS (
      SELECT
        1
      FROM
        "public"."items" AS "rel_is_folder_23"
      WHERE
        "rel_is_folder_23"."kind" = 'folder'
        AND "rel_is_folder_23"."id" = "rel_belongs_to_3"."id"
        AND (
          EXISTS (
            SELECT
              1
            FROM
              "public"."team_root_folders" AS "rel_team_root_folder_24"
              CROSS JOIN "public"."team_roles" AS "rel_has_team_role_25"
            WHERE
              "rel_team_root_folder_24"."item_id" = "rel_belongs_to_3"."id"
              AND "rel_has_team_role_25"."user_id" = $1::uuid
              AND "rel_has_team_role_25"."team_id" = "rel_team_root_folder_24"."team_id"
              AND "rel_has_team_role_25"."role" IN ('member'::text, 'lead'::text)
          )
          OR EXISTS (
            SELECT
              1
            FROM
              "public"."archive_root_folders" AS "rel_archive_root_folder_26"
            WHERE
              "rel_archive_root_folder_26"."item_id" = "rel_belongs_to_3"."id"
              AND "rel_archive_root_folder_26"."user_id" = $1::uuid
          )
          OR EXISTS (
            SELECT
              1
            FROM
              "public"."module_root_folders" AS "rel_module_root_folder_27"
              CROSS JOIN "public"."organization_roles" AS "rel_has_org_role_28"
              CROSS JOIN unnest($2::uuid[]) AS "a29" ("v0")
            WHERE
              "rel_module_root_folder_27"."module" IS NOT NULL
              AND "rel_module_root_folder_27"."item_id" = "rel_belongs_to_3"."id"
              AND "rel_has_org_role_28"."role" IS NOT NULL
              AND "rel_has_org_role_28"."user_id" = $1::uuid
              AND "rel_has_org_role_28"."organization_id" = "rel_module_root_folder_27"."organization_id"
              AND "a29"."v0" = "rel_module_root_folder_27"."organization_id"
              AND (
                (
                  "rel_has_org_role_28"."role" IN ('staff'::text, 'admin'::text)
                  AND "rel_module_root_folder_27"."module" IN ('projects'::text, 'notes'::text, 'archives'::text)
                )
                OR "rel_module_root_folder_27"."module" = 'workspaces'
              )
          )
          OR EXISTS (
            SELECT
              1
            FROM
              "public"."organization_system_folders" AS "rel_org_system_folder_33"
              CROSS JOIN "public"."organization_roles" AS "rel_has_org_role_34"
              CROSS JOIN unnest($2::uuid[]) AS "a35" ("v0")
            WHERE
              "rel_org_system_folder_33"."item_id" = "rel_belongs_to_3"."id"
              AND "rel_has_org_role_34"."user_id" = $1::uuid
              AND "rel_has_org_role_34"."organization_id" = "rel_org_system_folder_33"."organization_id"
              AND "rel_has_org_role_34"."role" IN ('staff'::text, 'admin'::text)
              AND "a35"."v0" = "rel_org_system_folder_33"."organization_id"
          )
        )
    )
  )
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        unnest($3::uuid[]) AS "a37" ("v0")
        CROSS JOIN "public"."suspended_users" AS "rel_is_suspended_38"
      WHERE
        "rel_is_suspended_38"."user_id" = $1::uuid
        AND "a37"."v0" = "rel_belongs_to_3"."id"
    )
  )
-- Parameters: ["00000000-0000-0000-0000-000000000091","{\"00000000-0000-0000-0000-000000000098\"}","{\"00000000-0000-0000-0000-000000000001\",\"00000000-0000-0000-0000-000000000002\",\"00000000-0000-0000-0000-000000000003\",\"00000000-0000-0000-0000-000000000004\",\"00000000-0000-0000-0000-000000000005\",\"00000000-0000-0000-0000-000000000006\",\"00000000-0000-0000-0000-000000000007\"}"]

RELEASE SAVEPOINT verdict_filter_chunk
-- Parameters: []
