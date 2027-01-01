WITH RECURSIVE
  "verdict_walk_0" ("v0", "v1") AS (
    (
      SELECT
        "rel_direct_grant_1"."user_id" COLLATE "C" AS "v0",
        "rel_direct_grant_1"."document_id" COLLATE "C" AS "v1"
      FROM
        "public"."direct_grants" AS "rel_direct_grant_1"
      WHERE
        "rel_direct_grant_1"."document_id" IS NOT NULL
        AND "rel_direct_grant_1"."user_id" = $1::text
      UNION
      SELECT
        "rel_shared_grant_2"."user_id" COLLATE "C" AS "v0",
        "rel_shared_grant_2"."document_id" COLLATE "C" AS "v1"
      FROM
        "public"."shared_grants" AS "rel_shared_grant_2"
      WHERE
        "rel_shared_grant_2"."document_id" IS NOT NULL
        AND "rel_shared_grant_2"."user_id" = $1::text
    )
    UNION
    SELECT
      "r3"."v0" COLLATE "C" AS "v0",
      "rel_parent_4"."child" COLLATE "C" AS "v1"
    FROM
      "verdict_walk_0" AS "r3"
      JOIN "public"."parents" AS "rel_parent_4" ON "rel_parent_4"."parent" = "r3"."v1"
    WHERE
      "rel_parent_4"."child" IS NOT NULL
  ),
  "proof_goals" ("vertex", "premises", "candidate") AS MATERIALIZED (
    SELECT
      NULL AS "vertex",
      jsonb_build_array(
        jsonb_build_array(
          'allow',
          2,
          jsonb_build_array(
            jsonb_build_array('identity:User', concat("r5"."v0")),
            jsonb_build_array('string', concat('read')),
            jsonb_build_array('identity:Document', concat("r5"."v1"))
          ),
          jsonb_build_array(
            jsonb_build_array(
              'user',
              jsonb_build_array('identity:User', concat("r5"."v0"))
            ),
            jsonb_build_array(
              'document',
              jsonb_build_array('identity:Document', concat("r5"."v1"))
            )
          ),
          jsonb_build_array(
            (
              'verdict_walk_0:' || jsonb_build_array(
                jsonb_build_array('identity:User', concat("r5"."v0")),
                jsonb_build_array('identity:Document', concat("r5"."v1"))
              )::text
            )
          )
        )
      ) AS "premises",
      0 AS "candidate"
    FROM
      "verdict_walk_0" AS "r5"
    WHERE
      "r5"."v0" = $1::text
      AND 'read' = $2::text
      AND "r5"."v1" = $3::text
    LIMIT
      1
  )
SELECT
  "g"."vertex",
  "g"."premises"
FROM
  "proof_goals" AS "g"
UNION ALL
SELECT
  (
    'verdict_walk_0:' || jsonb_build_array(
      jsonb_build_array(
        'identity:User',
        concat("rel_direct_grant_6"."user_id")
      ),
      jsonb_build_array(
        'identity:Document',
        concat("rel_direct_grant_6"."document_id")
      )
    )::text
  ) AS "vertex",
  jsonb_build_array(
    jsonb_build_array(
      'readable',
      0,
      jsonb_build_array(
        jsonb_build_array(
          'identity:User',
          concat("rel_direct_grant_6"."user_id")
        ),
        jsonb_build_array(
          'identity:Document',
          concat("rel_direct_grant_6"."document_id")
        )
      ),
      jsonb_build_array(
        jsonb_build_array(
          'user',
          jsonb_build_array(
            'identity:User',
            concat("rel_direct_grant_6"."user_id")
          )
        ),
        jsonb_build_array(
          'document',
          jsonb_build_array(
            'identity:Document',
            concat("rel_direct_grant_6"."document_id")
          )
        )
      ),
      jsonb_build_array(
        jsonb_build_array(
          'direct_grant',
          -1,
          jsonb_build_array(
            jsonb_build_array(
              'identity:User',
              concat("rel_direct_grant_6"."user_id")
            ),
            jsonb_build_array(
              'identity:Document',
              concat("rel_direct_grant_6"."document_id")
            )
          ),
          jsonb_build_array(),
          jsonb_build_array()
        )
      )
    )
  ) AS "premises"
FROM
  "public"."direct_grants" AS "rel_direct_grant_6"
WHERE
  "rel_direct_grant_6"."user_id" IS NOT NULL
  AND "rel_direct_grant_6"."document_id" IS NOT NULL
  AND EXISTS (
    SELECT
      1
    FROM
      "proof_goals" AS "g"
    WHERE
      "g"."candidate" IN (0)
  )
UNION ALL
SELECT
  (
    'verdict_walk_0:' || jsonb_build_array(
      jsonb_build_array(
        'identity:User',
        concat("rel_shared_grant_7"."user_id")
      ),
      jsonb_build_array(
        'identity:Document',
        concat("rel_shared_grant_7"."document_id")
      )
    )::text
  ) AS "vertex",
  jsonb_build_array(
    jsonb_build_array(
      'readable',
      0,
      jsonb_build_array(
        jsonb_build_array(
          'identity:User',
          concat("rel_shared_grant_7"."user_id")
        ),
        jsonb_build_array(
          'identity:Document',
          concat("rel_shared_grant_7"."document_id")
        )
      ),
      jsonb_build_array(
        jsonb_build_array(
          'user',
          jsonb_build_array(
            'identity:User',
            concat("rel_shared_grant_7"."user_id")
          )
        ),
        jsonb_build_array(
          'document',
          jsonb_build_array(
            'identity:Document',
            concat("rel_shared_grant_7"."document_id")
          )
        )
      ),
      jsonb_build_array(
        jsonb_build_array(
          'shared_grant',
          -1,
          jsonb_build_array(
            jsonb_build_array(
              'identity:User',
              concat("rel_shared_grant_7"."user_id")
            ),
            jsonb_build_array(
              'identity:Document',
              concat("rel_shared_grant_7"."document_id")
            )
          ),
          jsonb_build_array(),
          jsonb_build_array()
        )
      )
    )
  ) AS "premises"
FROM
  "public"."shared_grants" AS "rel_shared_grant_7"
WHERE
  "rel_shared_grant_7"."user_id" IS NOT NULL
  AND "rel_shared_grant_7"."document_id" IS NOT NULL
  AND EXISTS (
    SELECT
      1
    FROM
      "proof_goals" AS "g"
    WHERE
      "g"."candidate" IN (0)
  )
UNION ALL
SELECT
  (
    'verdict_walk_0:' || jsonb_build_array(
      jsonb_build_array('identity:User', concat("r8"."v0")),
      jsonb_build_array(
        'identity:Document',
        concat("rel_parent_9"."child")
      )
    )::text
  ) AS "vertex",
  jsonb_build_array(
    jsonb_build_array(
      'readable',
      1,
      jsonb_build_array(
        jsonb_build_array('identity:User', concat("r8"."v0")),
        jsonb_build_array(
          'identity:Document',
          concat("rel_parent_9"."child")
        )
      ),
      jsonb_build_array(
        jsonb_build_array(
          'user',
          jsonb_build_array('identity:User', concat("r8"."v0"))
        ),
        jsonb_build_array(
          'ancestor',
          jsonb_build_array('identity:Document', concat("r8"."v1"))
        ),
        jsonb_build_array(
          'document',
          jsonb_build_array(
            'identity:Document',
            concat("rel_parent_9"."child")
          )
        )
      ),
      jsonb_build_array(
        (
          'verdict_walk_0:' || jsonb_build_array(
            jsonb_build_array('identity:User', concat("r8"."v0")),
            jsonb_build_array('identity:Document', concat("r8"."v1"))
          )::text
        ),
        jsonb_build_array(
          'parent',
          -1,
          jsonb_build_array(
            jsonb_build_array(
              'identity:Document',
              concat("rel_parent_9"."child")
            ),
            jsonb_build_array(
              'identity:Document',
              concat("rel_parent_9"."parent")
            )
          ),
          jsonb_build_array(),
          jsonb_build_array()
        )
      )
    )
  ) AS "premises"
FROM
  "verdict_walk_0" AS "r8"
  JOIN "public"."parents" AS "rel_parent_9" ON "rel_parent_9"."parent" = "r8"."v1"
WHERE
  "rel_parent_9"."child" IS NOT NULL
  AND EXISTS (
    SELECT
      1
    FROM
      "proof_goals" AS "g"
    WHERE
      "g"."candidate" IN (0)
  )
-- Parameters: ["alice","read","leaf"]
