(ns metabase.transforms-base.workspace-hooks
  "Workspace-isolation hooks for transform execution paths that bypass the QP middleware
   pipeline. EE implementations live in `metabase-enterprise.workspaces.transform-hooks`."
  (:require
   [metabase.premium-features.core :refer [defenterprise]]))

(set! *warn-on-reflection* true)

(defenterprise rewrite-native-sql-for-workspace
  "Rewrite canonical table references in `sql` to their workspace-isolation counterparts.

   Hook for native-transform exec paths that hand compiled SQL directly to
   `driver/run-transform!` and bypass the QP's Phase 2 SQL rewriter.

   OSS / no-workspace fallback: returns the SQL unchanged."
  metabase-enterprise.workspaces.transform-hooks
  [_driver _db-id sql]
  sql)

(defenterprise worktree-writable-database-ids
  "The set of ids of the Databases that a transform run in the remote sync worktree of this thread, other than the
   default one, can write to: those that the worktree has a workspace for.

   OSS / no-workspace fallback: none."
  metabase-enterprise.workspaces.transform-hooks
  []
  #{})

(defenterprise workspace-transform-target
  "The target a transform targeting `target` on `db-id` would write to, without recording
   anything. On a workspaced database that is the workspace's remapped copy; checks such as
   \"does the target table already exist\" must ask about that table, not the canonical one.

   OSS / no-workspace fallback: returns `target` unchanged."
  metabase-enterprise.workspaces.transform-hooks
  [_db-id target]
  target)

(defenterprise record-workspace-target-remapping!
  "Record the `TableRemapping` from the canonical `target` on `db-id` to `copy`, the workspace copy that a run wrote.
  Idempotent. Throws a 409 when the workspace has changed since, as [[check-workspace-copy!]] does.

  OSS / no-workspace fallback: no-op."
  metabase-enterprise.workspaces.transform-hooks
  [_db-id _target _copy]
  nil)

(defenterprise check-workspace-copy!
  "Throws a 409 unless `copy` is still what [[workspace-transform-target]] resolves the canonical `target` on `db-id`
  to. It is not once the worktree's workspace writes to another schema or is gone. Otherwise the workspace stays as it
  is until the current transaction ends.

  OSS / no-workspace fallback: no-op."
  metabase-enterprise.workspaces.transform-hooks
  [_db-id _target _copy]
  nil)

(defenterprise sync-workspace-copy!
  "Sync `copy`, the table on `db-id` that a run in a remote sync worktree wrote in place of the canonical `target`, and
  show it in the worktree as `target`. Returns the Table row of `target`, which stays as the main app has it, whether or
  not the sync found the copy, or nil when a step of the sync failed.

  OSS / no-workspace fallback: returns nil, since a run writes no copy."
  metabase-enterprise.workspaces.transform-hooks
  [_db-id _target _copy]
  nil)

(defenterprise forget-workspace-target-remapping!
  "Delete the `TableRemapping` of the canonical `target` on `db-id`, whose workspace copy is gone.

  OSS / no-workspace fallback: no-op."
  metabase-enterprise.workspaces.transform-hooks
  [_db-id _target]
  nil)
