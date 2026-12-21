(ns metabase.app-db.worktree
  "The remote sync worktree a thread works in, whose id the app DB rows it inserts through a model carry in
  `worktree_id`."
  (:require
   [metabase.app-db.connection :as mdb.connection]
   [metabase.config.core :as config]
   [metabase.funnysql.core :as funnysql]
   [metabase.funnysql.schema :as funnysql.schema]
   [metabase.models.resolution :as models.resolution]
   [metabase.util.malli :as mu]
   [metabase.util.malli.registry :as mr]
   [toucan2.core :as t2]))

(set! *warn-on-reflection* true)

(def default-worktree-id
  "The id of the default worktree, the row the migration creates and every worktree_id column defaults to."
  1)

(mr/def ::scope
  "The remote sync worktrees a thread works in: one worktree, the default one or another, or every worktree."
  [:multi {:dispatch :type}
   [:worktree [:map {:closed true} [:type [:= :worktree]] [:worktree-id pos-int?]]]
   [:all      [:map {:closed true} [:type [:= :all]]]]])

(def default-worktree-scope
  "The [[::scope]] of the default worktree."
  {:type :worktree :worktree-id default-worktree-id})

#_{:clj-kondo/ignore [:metabase/discourage-dynamic-vars]}
(def ^:dynamic *scope*
  "The remote sync worktrees this thread works in, a [[::scope]]."
  default-worktree-scope)

(defn worktree-scope
  "The [[::scope]] this thread works in."
  []
  *scope*)

(defn worktree-id
  "The id of the worktree this thread works in, or nil when it works in every worktree."
  []
  (:worktree-id *scope*))

(defn non-default-worktree?
  "Whether this thread works in one worktree other than the default one."
  []
  (some-> (worktree-id) (not= default-worktree-id)))

(defn check-default-worktree
  "Throws a 400 with `message` when this thread works in one worktree other than the default one, for a write that only
  the default worktree can make."
  [message]
  (when (non-default-worktree?)
    (throw (ex-info message {:status-code 400}))))

(def all-worktrees-scope
  "The [[::scope]] of every worktree at once."
  {:type :all})

(mu/defn do-with-worktree-scope
  "Calls `thunk` in `scope`, a [[::scope]]."
  [scope :- ::scope
   thunk :- ifn?]
  (binding [*scope* scope]
    (thunk)))

(defmacro with-worktree-scope
  "Runs `body` in the remote sync worktree with `worktree-id`."
  {:style/indent 1}
  [worktree-id & body]
  `(do-with-worktree-scope {:type :worktree :worktree-id ~worktree-id} (^:once fn* [] ~@body)))

(defmacro with-default-worktree-scope
  "Runs `body` in the default remote sync worktree, the main app."
  [& body]
  `(do-with-worktree-scope default-worktree-scope (^:once fn* [] ~@body)))

(defmacro with-all-worktrees-scope
  "Runs `body` in every remote sync worktree at once."
  [& body]
  `(do-with-worktree-scope all-worktrees-scope (^:once fn* [] ~@body)))

#_{:clj-kondo/ignore [:metabase/discourage-dynamic-vars]}
(def ^:dynamic *isolated-schema-tables?*
  "Whether this thread reads and writes the Tables of workspace isolation schemas and their Fields, which the sandbox
  leaves out of every other query. Raw SQL is not filtered, whatever this is."
  false)

(defmacro with-isolated-schema-tables
  "Runs `body` reading and writing the Tables of workspace isolation schemas and their Fields as well."
  [& body]
  `(binding [*isolated-schema-tables?* true] ~@body))

(defmacro without-isolated-schema-tables
  "Runs `body` leaving out the Tables of workspace isolation schemas and their Fields, also on a thread that reads them."
  [& body]
  `(binding [*isolated-schema-tables?* false] ~@body))

(def ^:private worktree-tables
  "The tables of the models with `:hook/worktree-id`, nil until [[init-worktree-tables!]] has loaded every model."
  (atom nil))

(defn init-worktree-tables!
  "Load every model and record the tables of those with `:hook/worktree-id`, which the sandbox keeps to a worktree."
  []
  (models.resolution/load-all-models!)
  (reset! worktree-tables (into (sorted-set)
                                (comp (filter #(= "model" (namespace %)))
                                      (map t2/table-name))
                                (descendants :hook/worktree-id))))

(def ^:private view-substitutions
  "The views a query in a worktree other than the default one reads in place of the Table, Field and FieldValues tables,
  which overlay them with the worktree's user settings and its copies of tables."
  {:metabase_table       :v_worktree_table
   :metabase_field       :v_worktree_field
   :metabase_fieldvalues :v_worktree_fieldvalues})

(mu/defn- row-filters :- [:map-of :keyword [:sequential ::funnysql.schema/sandbox.row-filter]]
  "A filter on `worktree_id` keeping the rows of the worktree with `worktree-id` for each of `tables`."
  [tables      :- [:sequential :keyword]
   worktree-id :- pos-int?]
  (into {} (map (fn [table] [table [{:column :worktree_id :value worktree-id}]])) tables))

(def ^:private isolated-schema-prefix
  "The prefix of the schemas of workspace isolation namespaces, the one `metabase.driver.util` names them with, which
  this module cannot require."
  "mb__isolation_")

(def ^:private isolated-schema-filters
  "The row filters that leave out the Tables of workspace isolation schemas, and the Fields of those Tables. A worktree
  other than the default one reads views in place of the two tables, and the sandbox looks filters up by the name that
  is read, so each view has an entry too."
  {:metabase_table   [{:column :schema :not-prefix isolated-schema-prefix}]
   :v_worktree_table [{:column :schema :not-prefix isolated-schema-prefix}]
   :metabase_field   [{:column :table_id :references :metabase_table}]
   :v_worktree_field [{:column :table_id :references :metabase_table}]})

(defn- with-isolated-schema-filters
  "`row-filters` with [[isolated-schema-filters]] added, unless this thread reads the Tables of isolation schemas."
  [row-filters]
  (cond->> row-filters
    (not *isolated-schema-tables?*) (merge-with into isolated-schema-filters)))

(mu/defn- all-options :- ::funnysql.schema/sandbox.options
  "The options of a query across every worktree, which reads the stored Table and Field rows."
  []
  {:row-filters (with-isolated-schema-filters {})})

(mu/defn- main-options :- ::funnysql.schema/sandbox.options
  "The options that keep a query to the rows of the default worktree, which reads the stored Table and Field rows."
  []
  {:row-filters (with-isolated-schema-filters (row-filters (vec @worktree-tables) default-worktree-id))})

(mu/defn- worktree-options :- ::funnysql.schema/sandbox.options
  "The options that keep a query to the rows of the worktree with `worktree-id`, reading Tables and Fields through the
  views that overlay them with its user settings."
  [worktree-id :- pos-int?]
  {:table-substitutions view-substitutions
   :row-filters         (with-isolated-schema-filters
                          (row-filters (into (vec @worktree-tables) (vals view-substitutions)) worktree-id))})

(mu/defn sandbox-worktree-query :- ::funnysql.schema/query
  "`query` kept to the rows of the worktree this thread works in, or across every worktree, leaving out the Tables of
  workspace isolation schemas and their Fields unless this thread reads them.

  Two kinds of query need no filter: one before the worktree tables are known, and one across every worktree in a
  thread that reads those Tables. A production build runs them unchanged. A development or test build passes them
  through the sandbox with no options, so that they keep to its restrictions."
  [query :- ::funnysql.schema/query]
  (let [worktree-id (when @worktree-tables (worktree-id))]
    (cond
      (and (nil? worktree-id) (or (nil? @worktree-tables) *isolated-schema-tables?*))
      (if config/is-prod? query (funnysql/sandbox-query (mdb.connection/db-type) query {}))

      (nil? worktree-id)                  (funnysql/sandbox-query (mdb.connection/db-type) query (all-options))
      (= default-worktree-id worktree-id) (funnysql/sandbox-query (mdb.connection/db-type) query (main-options))
      :else                               (funnysql/sandbox-query (mdb.connection/db-type) query
                                                                  (worktree-options worktree-id)))))
