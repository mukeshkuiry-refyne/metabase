import { createMockMetadata } from "__support__/metadata";
import { getFirstStageFilters } from "__support__/server-mocks";
import { checkNotNull } from "metabase/utils/types";
import * as Lib from "metabase-lib";
import Question from "metabase-lib/v1/Question";
import type { Card, Table } from "metabase-types/api";
import { createMockCard } from "metabase-types/api/mocks";
import { ORDERS, ORDERS_ID, PEOPLE_ID } from "metabase-types/api/mocks/presets";

import {
  AFTER_RULE,
  BEFORE_RULE,
  DEFAULT_SEGMENT_ID,
  createRequiredFilterDatabase,
  defaultFilterMatcher,
} from "./test-utils";

import {
  getPreExistingQuestionId,
  getRequiredColumnName,
  getRequiredFilterState,
  isLockedRequiredFilter,
  withNewQueryDefaults,
  withRequiredFilterDefault,
} from ".";

type SetupOpts = {
  ordersOpts?: Partial<Table>;
  savedCard?: Partial<Card>;
};

function setup({ ordersOpts, savedCard }: SetupOpts = {}) {
  const database = createRequiredFilterDatabase(ordersOpts);
  const metadata = createMockMetadata({ databases: [database] });
  const provider = Lib.metadataProvider(database.id, metadata);
  const table = checkNotNull(Lib.tableOrCardMetadata(provider, ORDERS_ID));
  const query = Lib.queryFromTableOrCardMetadata(provider, table);
  const card = createMockCard({
    dataset_query: Lib.toJsQuery(query),
    ...savedCard,
  });
  const originalQuestion = new Question(card, metadata);
  const newQuestion = new Question(
    { ...card, id: undefined, original_card_id: undefined },
    metadata,
  ).setQuery(query);
  return { query, newQuestion, originalQuestion };
}

describe("getRequiredFilterState", () => {
  it("finds the violation of a new question with no filter", () => {
    const { query, newQuestion } = setup();
    const { isEnforced, violation } = getRequiredFilterState(newQuestion, null);
    expect(isEnforced).toBe(true);
    expect(violation && getRequiredColumnName(query, violation)).toBe(
      "Created At",
    );
  });

  it("does not lock the required filter in an edit of a question that predates the rule", () => {
    const { query, originalQuestion } = setup({
      savedCard: { created_at: BEFORE_RULE },
    });
    const { query: defaulted } = Lib.applyNewQueryDefaults(query);
    const filter = checkNotNull(
      Lib.filters(defaulted, 0).find((filter) =>
        Lib.isRequiredFilterClause(defaulted, 0, filter),
      ),
    );
    const state = getRequiredFilterState(
      originalQuestion.setQuery(defaulted),
      originalQuestion,
    );
    expect(isLockedRequiredFilter(state, defaulted, 0, filter)).toBe(false);
  });

  it("does not apply to an edit of a question that predates the rule", () => {
    const { query, originalQuestion } = setup({
      savedCard: { created_at: BEFORE_RULE },
    });
    const edit = originalQuestion.setQuery(Lib.limit(query, 0, 10));
    expect(getRequiredFilterState(edit, originalQuestion)).toEqual({
      isEnforced: false,
      violation: null,
    });
  });

  it("applies to an edit of a question created after the rule", () => {
    const { query, originalQuestion } = setup({
      savedCard: { created_at: AFTER_RULE },
    });
    const edit = originalQuestion.setQuery(Lib.limit(query, 0, 10));
    expect(getRequiredFilterState(edit, originalQuestion).violation).not.toBe(
      null,
    );
  });

  it("does not block a saved question that runs as stored", () => {
    const { originalQuestion } = setup({
      savedCard: { created_at: AFTER_RULE },
    });
    expect(getRequiredFilterState(originalQuestion, originalQuestion)).toEqual({
      isEnforced: true,
      violation: null,
    });
  });
});

describe("withRequiredFilterDefault", () => {
  it("names the default filter it adds", () => {
    const { query } = setup();
    expect(withRequiredFilterDefault(query)).toMatchObject({
      type: "query",
      defaultFilterName: "Created At is in the previous 30 days",
    });
  });

  it("needs a value when the rule has no default value", () => {
    const { query } = setup({ ordersOpts: { required_filter_default: null } });
    const result = withRequiredFilterDefault(query);
    expect(result).toMatchObject({ type: "needs-value", query });
    expect(
      result.type === "needs-value" &&
        getRequiredColumnName(query, result.violation),
    ).toBe("Created At");
  });

  it("returns the query as given on a Table with no rule", () => {
    const { query } = setup({
      ordersOpts: {
        required_filter_field_id: null,
        required_filter_default: null,
        required_filter_set_at: null,
      },
    });
    expect(withRequiredFilterDefault(query)).toEqual({
      type: "query",
      query,
      defaultFilterName: null,
    });
  });
});

describe("withNewQueryDefaults", () => {
  it("adds only the required filter default and names it when there is no default segment", () => {
    const { query } = setup({ ordersOpts: { default_segment_id: null } });
    const result = withNewQueryDefaults(query);

    expect(result).toMatchObject({
      type: "query",
      defaultFilterName: "Created At is in the previous 30 days",
    });
    expect(Lib.filters(result.query, 0)).toHaveLength(1);
    expect(getFirstStageFilters(Lib.toJsQuery(result.query))).toEqual([
      defaultFilterMatcher(ORDERS.CREATED_AT),
    ]);
  });

  it("adds only the default segment with no defaultFilterName when there is no required filter", () => {
    const { query } = setup({
      ordersOpts: {
        required_filter_field_id: null,
        required_filter_default: null,
        required_filter_set_at: null,
      },
    });
    const result = withNewQueryDefaults(query);

    expect(result).toMatchObject({
      type: "query",
      defaultFilterName: null,
    });
    expect(Lib.filters(result.query, 0)).toHaveLength(1);
    expect(getFirstStageFilters(Lib.toJsQuery(result.query))).toEqual([
      ["segment", expect.anything(), DEFAULT_SEGMENT_ID],
    ]);
  });

  it("adds both the default segment and required filter default once, naming the required filter", () => {
    const { query } = setup();
    const result = withNewQueryDefaults(query);

    expect(result).toMatchObject({
      type: "query",
      defaultFilterName: "Created At is in the previous 30 days",
    });
    expect(Lib.filters(result.query, 0)).toHaveLength(2);
    expect(getFirstStageFilters(Lib.toJsQuery(result.query))).toEqual(
      expect.arrayContaining([
        ["segment", expect.anything(), DEFAULT_SEGMENT_ID],
        defaultFilterMatcher(ORDERS.CREATED_AT),
      ]),
    );
  });

  it.each<{ label: string; ordersOpts: Partial<Table> }>([
    {
      label: "without a default segment",
      ordersOpts: {
        required_filter_default: null,
        default_segment_id: null,
      },
    },
    {
      label: "with a default segment",
      ordersOpts: {
        required_filter_default: null,
      },
    },
  ])(
    "needs a value when the required filter has no default ($label)",
    ({ ordersOpts }) => {
      const { query } = setup({ ordersOpts });
      const result = withNewQueryDefaults(query);

      expect(result).toMatchObject({ type: "needs-value", query });
      expect(
        result.type === "needs-value" &&
          getRequiredColumnName(query, result.violation),
      ).toBe("Created At");
    },
  );

  it("returns the query as given on an ordinary table with no defaults", () => {
    const { query } = setup({
      ordersOpts: {
        required_filter_field_id: null,
        required_filter_default: null,
        required_filter_set_at: null,
        default_segment_id: null,
      },
    });
    expect(withNewQueryDefaults(query)).toEqual({
      type: "query",
      query,
      defaultFilterName: null,
    });
  });
});

describe("getPreExistingQuestionId", () => {
  it("is the id of a question that predates the rule", () => {
    const { originalQuestion } = setup({
      savedCard: { id: 1, created_at: BEFORE_RULE },
    });
    expect(getPreExistingQuestionId(originalQuestion)).toBe(1);
  });

  it("is undefined for a question created after the rule", () => {
    const { originalQuestion } = setup({
      savedCard: { id: 1, created_at: AFTER_RULE },
    });
    expect(getPreExistingQuestionId(originalQuestion)).toBeUndefined();
  });

  it("is undefined when an edited pre-existing question changes its source table", () => {
    const database = createRequiredFilterDatabase();
    const metadata = createMockMetadata({ databases: [database] });
    const provider = Lib.metadataProvider(database.id, metadata);
    const ordersQuery = Lib.queryFromTableOrCardMetadata(
      provider,
      checkNotNull(Lib.tableOrCardMetadata(provider, ORDERS_ID)),
    );
    const peopleQuery = Lib.queryFromTableOrCardMetadata(
      provider,
      checkNotNull(Lib.tableOrCardMetadata(provider, PEOPLE_ID)),
    );
    const originalQuestion = new Question(
      createMockCard({
        id: 1,
        created_at: BEFORE_RULE,
        dataset_query: Lib.toJsQuery(ordersQuery),
      }),
      metadata,
    );
    const editedOnOtherTable = originalQuestion.setQuery(peopleQuery);

    expect(
      getPreExistingQuestionId(originalQuestion, editedOnOtherTable),
    ).toBeUndefined();
  });
});
