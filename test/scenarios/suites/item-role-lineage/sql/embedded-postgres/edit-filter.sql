SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY
-- Parameters: []

SAVEPOINT verdict_filter_chunk
-- Parameters: []

SELECT DISTINCT
  'identity:Item' AS "t0_tag",
  "rel_is_within_1"."descendant_id" AS "t0_value"
FROM
  "public"."item_lineage" AS "rel_is_within_1"
  JOIN (
    SELECT
      $1::uuid AS "v0",
      "rel_user_share_2"."role" AS "v1",
      "rel_user_share_2"."item_id" AS "v2"
    FROM
      "public"."item_shares" AS "rel_user_share_2"
    WHERE
      "rel_user_share_2"."item_id" IS NOT NULL
      AND "rel_user_share_2"."user_id" = $1::uuid
      AND "rel_user_share_2"."role" IN ('editor'::text)
    UNION ALL
    SELECT
      $1::uuid AS "v0",
      "rel_shared_with_team_4"."role" AS "v1",
      "rel_shared_with_team_4"."item_id" AS "v2"
    FROM
      "public"."team_roles" AS "rel_has_team_role_3"
      JOIN "public"."team_shares" AS "rel_shared_with_team_4" ON "rel_shared_with_team_4"."team_id" = "rel_has_team_role_3"."team_id"
    WHERE
      "rel_has_team_role_3"."user_id" = $1::uuid
      AND "rel_shared_with_team_4"."item_id" IS NOT NULL
      AND "rel_shared_with_team_4"."role" IN ('editor'::text)
      AND "rel_has_team_role_3"."role" IN ('member'::text, 'lead'::text)
    UNION ALL
    SELECT
      $1::uuid AS "v0",
      "rel_shared_with_group_7"."role" AS "v1",
      "rel_shared_with_group_7"."item_id" AS "v2"
    FROM
      "public"."linked_profiles" AS "rel_linked_profile_5"
      JOIN "public"."group_profiles" AS "rel_group_profile_6" ON "rel_group_profile_6"."profile_id" = "rel_linked_profile_5"."profile_id"
      JOIN "public"."group_shares" AS "rel_shared_with_group_7" ON "rel_shared_with_group_7"."group_id" = "rel_group_profile_6"."group_id"
    WHERE
      "rel_linked_profile_5"."user_id" = $1::uuid
      AND "rel_shared_with_group_7"."item_id" IS NOT NULL
      AND "rel_shared_with_group_7"."role" IN ('editor'::text)
    UNION ALL
    SELECT
      $1::uuid AS "v0",
      'editor' AS "v1",
      "rel_team_root_folder_9"."item_id" AS "v2"
    FROM
      "public"."team_roles" AS "rel_has_team_role_8"
      JOIN "public"."team_root_folders" AS "rel_team_root_folder_9" ON "rel_team_root_folder_9"."team_id" = "rel_has_team_role_8"."team_id"
    WHERE
      "rel_has_team_role_8"."user_id" = $1::uuid
      AND "rel_team_root_folder_9"."item_id" IS NOT NULL
      AND "rel_has_team_role_8"."role" IN ('lead'::text, 'owner'::text)
    UNION ALL
    SELECT
      $1::uuid AS "v0",
      'editor' AS "v1",
      "rel_personal_root_folder_10"."item_id" AS "v2"
    FROM
      "public"."personal_root_folders" AS "rel_personal_root_folder_10"
    WHERE
      "rel_personal_root_folder_10"."item_id" IS NOT NULL
      AND "rel_personal_root_folder_10"."user_id" = $1::uuid
    UNION ALL
    SELECT
      $1::uuid AS "v0",
      'editor' AS "v1",
      "rel_module_root_folder_11"."item_id" AS "v2"
    FROM
      "public"."module_root_folders" AS "rel_module_root_folder_11"
      JOIN "public"."organization_roles" AS "rel_has_org_role_12" ON "rel_has_org_role_12"."organization_id" = "rel_module_root_folder_11"."organization_id"
      JOIN unnest($2::uuid[]) AS "a13" ("v0") ON "a13"."v0" = "rel_module_root_folder_11"."organization_id"
    WHERE
      "rel_module_root_folder_11"."item_id" IS NOT NULL
      AND "rel_module_root_folder_11"."module" = 'shared_templates'
      AND "rel_has_org_role_12"."user_id" = $1::uuid
      AND "rel_has_org_role_12"."role" IN ('staff'::text, 'admin'::text)
  ) AS "r14" ON "r14"."v2" = "rel_is_within_1"."ancestor_id"
  JOIN unnest($3::uuid[]) AS "a15" ("v0") ON "a15"."v0" = "rel_is_within_1"."descendant_id"
  JOIN "public"."items" AS "rel_belongs_to_16" ON "rel_belongs_to_16"."id" = "rel_is_within_1"."descendant_id"
  JOIN unnest($2::uuid[]) AS "a17" ("v0") ON "a17"."v0" = "rel_belongs_to_16"."organization_id"
  CROSS JOIN "public"."active_users" AS "rel_is_active_18"
WHERE
  "r14"."v0" = $1::uuid
  AND "r14"."v1" IN ('editor'::text)
  AND "rel_is_active_18"."user_id" = $1::uuid
  AND NOT (
    EXISTS (
      SELECT
        1
      FROM
        unnest($3::uuid[]) AS "a19" ("v0")
        CROSS JOIN "public"."suspended_users" AS "rel_is_suspended_20"
      WHERE
        "rel_is_suspended_20"."user_id" = $1::uuid
        AND "a19"."v0" = "rel_is_within_1"."descendant_id"
    )
  )
-- Parameters: ["00000000-0000-0000-0000-000000000091","{\"00000000-0000-0000-0000-000000000098\"}","{\"00000000-0000-0000-0000-000000000001\",\"00000000-0000-0000-0000-000000000002\",\"00000000-0000-0000-0000-000000000003\",\"00000000-0000-0000-0000-000000000004\",\"00000000-0000-0000-0000-000000000005\",\"00000000-0000-0000-0000-000000000006\",\"00000000-0000-0000-0000-000000000007\"}"]

RELEASE SAVEPOINT verdict_filter_chunk
-- Parameters: []
