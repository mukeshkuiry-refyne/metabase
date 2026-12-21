import type { ReactNode } from "react";

import { createMockMetadata } from "__support__/metadata";
import { renderWithProviders, screen } from "__support__/ui";
import { checkNotNull } from "metabase/utils/types";
import * as Lib from "metabase-lib";
import { ORDERS_ID } from "metabase-types/api/mocks/presets";

import { createRequiredFilterDatabase } from "../../test-utils";

import { RequiredFilterEmptyState } from "./RequiredFilterEmptyState";

type SetupOpts = {
  action?: ReactNode;
};

function setup({ action }: SetupOpts = {}) {
  const database = createRequiredFilterDatabase({
    required_filter_default: null,
  });
  const metadata = createMockMetadata({ databases: [database] });
  const provider = Lib.metadataProvider(database.id, metadata);
  const query = Lib.queryFromTableOrCardMetadata(
    provider,
    checkNotNull(Lib.tableOrCardMetadata(provider, ORDERS_ID)),
  );
  const violation = checkNotNull(Lib.requiredFilterViolation(query));

  renderWithProviders(
    <RequiredFilterEmptyState
      query={query}
      violation={violation}
      action={action}
    />,
  );
}

describe("RequiredFilterEmptyState", () => {
  it("names the Table and the required field", () => {
    setup();

    expect(screen.getByText("This table needs a filter")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Queries on Orders need a filter on Created At, and it has no default value.",
      ),
    ).toBeInTheDocument();
  });

  it("renders the optional action below the message", () => {
    setup({ action: <a href="/question">Open in query builder</a> });

    expect(
      screen.getByRole("link", { name: "Open in query builder" }),
    ).toHaveAttribute("href", "/question");
  });
});
