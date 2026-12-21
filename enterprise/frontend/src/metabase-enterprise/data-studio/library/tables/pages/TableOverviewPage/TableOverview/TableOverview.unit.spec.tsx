import fetchMock from "fetch-mock";

import {
  getCallFirstStageFilters,
  setupAdhocQueryEndpoint,
  setupUsersEndpoints,
} from "__support__/server-mocks";
import { createMockState } from "__support__/state";
import { createMockEntitiesState } from "__support__/store";
import {
  mockGetBoundingClientRect,
  renderWithProviders,
  screen,
  within,
} from "__support__/ui";
import {
  DEFAULT_SEGMENT_ID,
  createRequiredFilterDatabase,
  defaultFilterMatcher,
} from "metabase/querying/required-filter/test-utils";
import * as Urls from "metabase/urls";
import { checkNotNull } from "metabase/utils/types";
import { registerVisualizations } from "metabase/visualizations/register";
import type { Dataset, Table } from "metabase-types/api";
import {
  createMockColumn,
  createMockDataset,
  createMockDatasetData,
  createMockNumericColumn,
  createMockUserListResult,
} from "metabase-types/api/mocks";
import {
  ORDERS,
  ORDERS_ID,
  SAMPLE_DB_ID,
} from "metabase-types/api/mocks/presets";

import { TableOverview } from "./TableOverview";

registerVisualizations();

const DEFAULT_FILTER_NOTE =
  "Showing rows where Created At is in the previous 30 days, the default filter for this table.";
const DEFAULT_SEGMENT_NOTE =
  "Showing rows in Big orders, the default segment for this table.";
const DEFAULT_SEGMENT_AND_FILTER_NOTE =
  "Showing rows in Big orders where Created At is in the previous 30 days, the defaults for this table.";

function expectBeforeInDom(first: HTMLElement, second: HTMLElement) {
  expect(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
}

const ORDERS_DATASET = createMockDataset({
  data: createMockDatasetData({
    cols: [
      createMockNumericColumn({ name: "ID", display_name: "ID" }),
      createMockColumn({
        name: "PRODUCT",
        display_name: "Product",
        base_type: "type/Text",
      }),
    ],
    rows: [[1, "Widget"]],
  }),
});

type SetupOpts = {
  ordersOpts?: Partial<Table>;
  datasetResponse?: Dataset | Response;
};

function setup({
  ordersOpts,
  datasetResponse = ORDERS_DATASET,
}: SetupOpts = {}) {
  mockGetBoundingClientRect();
  const database = createRequiredFilterDatabase(ordersOpts);
  const table = checkNotNull(
    database.tables?.find((entry) => entry.id === ORDERS_ID),
  );
  setupUsersEndpoints([createMockUserListResult()]);
  setupAdhocQueryEndpoint(datasetResponse, { name: "dataset-post" });

  renderWithProviders(<TableOverview table={table} />, {
    withRouter: true,
    storeInitialState: createMockState({
      entities: createMockEntitiesState({ databases: [database] }),
    }),
  });

  return { table };
}

describe("TableOverview", () => {
  it("shows the required filter empty state with a query builder link and hides table metadata link when can_write is false", () => {
    setup({
      ordersOpts: {
        can_write: false,
        required_filter_default: null,
        default_segment_id: null,
      },
    });

    expect(screen.getByText("This table needs a filter")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Queries on Orders need a filter on Created At, and it has no default value.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open in query builder" }),
    ).toHaveAttribute("href", Urls.queryBuilderTable(ORDERS_ID, SAMPLE_DB_ID));
    expect(
      screen.queryByRole("link", { name: "Configure table metadata" }),
    ).not.toBeInTheDocument();
    expect(fetchMock.callHistory.calls("dataset-post")).toHaveLength(0);
  });

  it("shows a link to the table metadata panel next to the query builder link when can_write is true", () => {
    setup({
      ordersOpts: {
        can_write: true,
        schema: "PUBLIC",
        required_filter_default: null,
        default_segment_id: null,
      },
    });

    expect(
      screen.getByRole("link", { name: "Open in query builder" }),
    ).toHaveAttribute("href", Urls.queryBuilderTable(ORDERS_ID, SAMPLE_DB_ID));
    expect(
      screen.getByRole("link", { name: "Configure table metadata" }),
    ).toHaveAttribute(
      "href",
      `/data-studio/data/database/${SAMPLE_DB_ID}/schema/${SAMPLE_DB_ID}:PUBLIC/table/${ORDERS_ID}`,
    );
  });

  it("links to the table metadata panel even when the table has no schema", () => {
    setup({
      ordersOpts: {
        can_write: true,
        schema: undefined,
        required_filter_default: null,
        default_segment_id: null,
      },
    });

    expect(
      screen.getByRole("link", { name: "Configure table metadata" }),
    ).toHaveAttribute(
      "href",
      `/data-studio/data/database/${SAMPLE_DB_ID}/schema/${SAMPLE_DB_ID}:/table/${ORDERS_ID}`,
    );
  });

  it("still shows the required filter empty state and sends no query when a table has a default segment but its required filter has no default value", () => {
    setup({
      ordersOpts: {
        required_filter_default: null,
      },
    });

    expect(screen.getByText("This table needs a filter")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Queries on Orders need a filter on Created At, and it has no default value.",
      ),
    ).toBeInTheDocument();
    expect(fetchMock.callHistory.calls("dataset-post")).toHaveLength(0);
  });

  it("applies the required filter default once and displays the default filter note in the left panel before the description sidebar", async () => {
    setup({
      ordersOpts: {
        default_segment_id: null,
      },
    });

    const cell = await screen.findByText("Widget");
    const note = screen.getByText(DEFAULT_FILTER_NOTE);
    const sidebar = screen.getByTestId("table-description-sidebar");
    expect(note).toBeInTheDocument();
    expectBeforeInDom(cell, note);
    expectBeforeInDom(note, sidebar);

    const calls = fetchMock.callHistory.calls("dataset-post");
    expect(calls).toHaveLength(1);
    expect(getCallFirstStageFilters(calls[0])).toEqual([
      defaultFilterMatcher(ORDERS.CREATED_AT),
    ]);
  });

  it("applies the default segment once and displays the default segment note when there is no required filter", async () => {
    setup({
      ordersOpts: {
        required_filter_field_id: null,
        required_filter_default: null,
        required_filter_set_at: null,
      },
    });

    const cell = await screen.findByText("Widget");
    const note = screen.getByText(DEFAULT_SEGMENT_NOTE);
    const sidebar = screen.getByTestId("table-description-sidebar");
    expect(note).toBeInTheDocument();
    expectBeforeInDom(cell, note);
    expectBeforeInDom(note, sidebar);

    const calls = fetchMock.callHistory.calls("dataset-post");
    expect(calls).toHaveLength(1);
    expect(getCallFirstStageFilters(calls[0])).toEqual([
      ["segment", expect.anything(), DEFAULT_SEGMENT_ID],
    ]);
  });

  it("applies both the default segment and required filter default once and displays the combined defaults note", async () => {
    setup();

    const cell = await screen.findByText("Widget");
    const note = screen.getByText(DEFAULT_SEGMENT_AND_FILTER_NOTE);
    const sidebar = screen.getByTestId("table-description-sidebar");
    expect(note).toBeInTheDocument();
    expectBeforeInDom(cell, note);
    expectBeforeInDom(note, sidebar);

    const calls = fetchMock.callHistory.calls("dataset-post");
    expect(calls).toHaveLength(1);
    const filters = getCallFirstStageFilters(calls[0]);
    expect(filters).toHaveLength(2);
    expect(filters).toEqual(
      expect.arrayContaining([
        ["segment", expect.anything(), DEFAULT_SEGMENT_ID],
        defaultFilterMatcher(ORDERS.CREATED_AT),
      ]),
    );
  });

  it("runs an unfiltered query and renders the table for an ordinary table with no defaults", async () => {
    setup({
      ordersOpts: {
        required_filter_field_id: null,
        required_filter_default: null,
        required_filter_set_at: null,
        default_segment_id: null,
      },
    });

    expect(await screen.findByText("Widget")).toBeInTheDocument();
    expect(screen.queryByText(/Showing rows/)).not.toBeInTheDocument();

    const calls = fetchMock.callHistory.calls("dataset-post");
    expect(calls).toHaveLength(1);
    expect(getCallFirstStageFilters(calls[0])).toEqual([]);
  });

  it("renders a visible error alert when the dataset request fails with HTTP 500", async () => {
    setup({
      ordersOpts: {
        required_filter_field_id: null,
        required_filter_default: null,
        required_filter_set_at: null,
        default_segment_id: null,
      },
      datasetResponse: new Response(
        JSON.stringify({ message: "Warehouse query timed out" }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        },
      ),
    });

    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("There was a problem with this query"),
    ).toBeInTheDocument();
    expect(
      within(alert).getByText("Warehouse query timed out"),
    ).toBeInTheDocument();
  });

  it("renders a visible error when the dataset response has status failed", async () => {
    setup({
      ordersOpts: {
        required_filter_field_id: null,
        required_filter_default: null,
        required_filter_set_at: null,
        default_segment_id: null,
      },
      datasetResponse: createMockDataset({
        status: "failed",
        error: "Column not found",
      }),
    });

    expect(await screen.findByText("Column not found")).toBeInTheDocument();
  });
});
