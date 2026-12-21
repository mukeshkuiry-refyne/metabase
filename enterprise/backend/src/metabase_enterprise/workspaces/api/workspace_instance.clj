(ns metabase-enterprise.workspaces.api.workspace-instance
  "EE API endpoints for the workspaces that this instance uses, served under
   `/api/ee/workspace-instance`. See [[metabase-enterprise.workspaces.api.workspace-manager]]
   for the manager-side admin operations."
  (:require
   [metabase-enterprise.workspaces.core :as ws]
   [metabase-enterprise.workspaces.worktree-workspace :as worktree-workspace]
   [metabase.api.common :as api]
   [metabase.api.macros :as api.macros]
   [metabase.lib.schema.id :as lib.schema.id]
   [metabase.util.malli.schema :as ms]))

;;; ----------------------------------------------- Schemas ----------------------------------------------------

(def ^:private TableRemapping
  [:map
   [:id              ms/PositiveInt]
   [:database_id     ::lib.schema.id/database]
   [:from_schema     [:maybe :string]]
   [:from_table_name ms/NonBlankString]
   [:to_schema       [:maybe :string]]
   [:to_table_name   ms/NonBlankString]
   [:created_at      :any]])

(def ^:private WorktreeRouteParams
  [:map {:closed true} [:worktree-id ms/PositiveInt]])

(def ^:private GiveWorkspaceParams
  [:map {:closed true}
   [:databases [:sequential {:min 1} ::worktree-workspace/given-database]]])

(def ^:private WorktreeWorkspace
  [:map {:closed true}
   [:worktree_id ms/PositiveInt]
   [:databases   [:sequential
                  [:map {:closed true}
                   [:database_id      ::lib.schema.id/database]
                   [:name             ms/NonBlankString]
                   [:engine           :keyword]
                   [:output_namespace ms/NonBlankString]
                   [:input_schemas    [:sequential ms/NonBlankString]]]]]])

;;; -------------------------------------------- Presentation --------------------------------------------------

(defn- present-worktree-workspace
  "`workspace`, the Workspace of a worktree, as the API returns it, without the login."
  [{:keys [worktree_id databases]}]
  {:worktree_id worktree_id
   :databases   (mapv (fn [{:keys [database] :as wsd}]
                        (merge (select-keys wsd [:database_id :output_namespace :input_schemas])
                               (select-keys database [:name :engine])))
                      databases)})

(defn- present-remapping [row]
  (select-keys row [:id :database_id
                    :from_schema :from_table_name
                    :to_schema :to_table_name
                    :created_at]))

;;; ---------------------------------------------- Endpoints ---------------------------------------------------

(api.macros/defendpoint :get "/table-remappings" :- [:sequential TableRemapping]
  "Return the table remappings of the worktree of the request, ordered by id."
  []
  (api/check-superuser)
  (mapv present-remapping (ws/list-remappings)))

(api.macros/defendpoint :get "/worktree/:worktree-id" :- WorktreeWorkspace
  "The workspace of the remote sync worktree with `worktree-id`, without the login. 404 when it has none."
  [{:keys [worktree-id]} :- WorktreeRouteParams]
  (api/check-superuser)
  (present-worktree-workspace (api/check-404 (worktree-workspace/worktree-workspace worktree-id))))

(api.macros/defendpoint :put "/worktree/:worktree-id" :- WorktreeWorkspace
  "Give the remote sync worktree with `worktree-id` a workspace, in place of the one it has. The body is the
  `workspace` section of `GET /api/ee/workspace-manager/:id/config`, as it is.

  Each database is the one of this instance with the same name and engine, and 400 when there is none or several. 400
  for the default worktree, which cannot have a workspace. No call to a warehouse checks the login or the schemas.

  The worktree keeps the copies that its transform runs wrote to a database whose `output_namespace` stays the same,
  so a new login changes nothing else. For any other database, it reads the real tables again until its next runs."
  [{:keys [worktree-id]} :- WorktreeRouteParams
   _query-params
   {:keys [databases]} :- GiveWorkspaceParams]
  (api/check-superuser)
  (present-worktree-workspace
   (worktree-workspace/set-worktree-workspace! worktree-id api/*current-user-id* databases)))

(api.macros/defendpoint :delete "/worktree/:worktree-id" :- :nil
  "Take the workspace of the remote sync worktree with `worktree-id` away, so the worktree reads the real tables again.
  The schemas and the login stay in the warehouse: the instance that made the workspace removes them. 204, also when
  the worktree has no workspace."
  [{:keys [worktree-id]} :- WorktreeRouteParams]
  (api/check-superuser)
  (worktree-workspace/delete-worktree-workspace! worktree-id)
  nil)
