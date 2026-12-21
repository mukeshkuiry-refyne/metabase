import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";

import { createMockMetadata } from "__support__/metadata";
import { renderWithProviders, screen } from "__support__/ui";
import {
  SdkQuestionContext,
  type SdkQuestionContextType,
} from "embedding-sdk-bundle/components/private/SdkQuestion/context";
import { EmbeddingSdkMode } from "embedding-sdk-bundle/lib/modes/EmbeddingSdkMode";
import { getEmbeddingMode } from "embedding-sdk-bundle/lib/modes/getEmbeddingMode";
import { createRequiredFilterDatabase } from "metabase/querying/required-filter/test-utils";
import { checkNotNull } from "metabase/utils/types";
import * as Lib from "metabase-lib";
import Question from "metabase-lib/v1/Question";
import { createMockCard } from "metabase-types/api/mocks";
import { ORDERS_ID } from "metabase-types/api/mocks/presets";

import { Filter } from "./Filter";
import { FilterBadgeList } from "./FilterBadgeList";

const REQUIRED_FILTER_LABEL = "Created At is in the previous 30 days";
const REMOVABLE_FILTER_LABEL = "Total is greater than 10";

function createQuestionWithLockedAndRemovableFilters() {
  const database = createRequiredFilterDatabase();
  const metadata = createMockMetadata({ databases: [database] });
  const provider = Lib.metadataProvider(database.id, metadata);
  const tableQuery = Lib.queryFromTableOrCardMetadata(
    provider,
    checkNotNull(Lib.tableOrCardMetadata(provider, ORDERS_ID)),
  );
  const createdAt = checkNotNull(
    Lib.filterableColumns(tableQuery, 0).find(
      (column) => Lib.displayInfo(tableQuery, 0, column).name === "CREATED_AT",
    ),
  );
  const total = checkNotNull(
    Lib.filterableColumns(tableQuery, 0).find(
      (column) => Lib.displayInfo(tableQuery, 0, column).name === "TOTAL",
    ),
  );
  const withRequiredFilter = Lib.filter(
    tableQuery,
    0,
    Lib.relativeDateFilterClause({
      column: createdAt,
      value: -30,
      unit: "day",
      offsetValue: null,
      offsetUnit: null,
      options: {},
    }),
  );
  const withBothFilters = Lib.filter(
    withRequiredFilter,
    0,
    Lib.numberFilterClause({
      operator: ">",
      column: total,
      values: [10],
    }),
  );

  return new Question(
    createMockCard({
      id: undefined,
      dataset_query: Lib.toJsQuery(withBothFilters),
    }),
    metadata,
  );
}

interface SetupOpts {
  ui: ReactElement;
}

function setup({ ui }: SetupOpts) {
  const question = createQuestionWithLockedAndRemovableFilters();
  const updateQuestion = jest.fn<Promise<void>, [Question, { run?: boolean }?]>(
    async () => undefined,
  );

  const contextValue: SdkQuestionContextType = {
    question,
    originalQuestion: undefined,
    parameterValues: {},
    queryResults: undefined,
    isQuestionLoading: false,
    isQueryRunning: false,
    queryQuestion: jest.fn(async () => question),
    updateQuestion,
    updateAndNormalizeQuestion: updateQuestion,
    updateParameterValues: jest.fn(async () => undefined),
    replaceQuestion: jest.fn<void, [Question]>(),
    navigateToNewCard: null,
    plugins: null,
    mode: getEmbeddingMode({ queryMode: EmbeddingSdkMode }),
    originalId: "new",
    token: null,
    lastVisibleStageIndex: 0,
    resetQuestion: jest.fn<void, []>(),
    onReset: jest.fn<void, []>(),
    onCreate: jest.fn(async (nextQuestion: Question) => nextQuestion),
    onSave: jest.fn(async () => undefined),
  };

  renderWithProviders(
    <SdkQuestionContext.Provider value={contextValue}>
      {ui}
    </SdkQuestionContext.Provider>,
  );

  return { updateQuestion };
}

describe("SDK Filter required filter locking", () => {
  it.each<{
    name: string;
    ui: ReactElement;
  }>([
    {
      name: "DropdownFilterBadgeList (InteractiveQuestion.Filter)",
      ui: <Filter />,
    },
    {
      name: "FilterBadgeList",
      ui: (
        <FilterBadgeList
          onRemoveItem={(item) => {
            item.onRemoveFilter();
          }}
        />
      ),
    },
  ])(
    "$name hides the remove button on the locked required filter and only removes the removable filter",
    async ({ ui }) => {
      const { updateQuestion } = setup({ ui });

      expect(screen.getByText(REQUIRED_FILTER_LABEL)).toBeInTheDocument();
      expect(screen.getByText(REMOVABLE_FILTER_LABEL)).toBeInTheDocument();

      expect(screen.getAllByTestId("badge-remove-button")).toHaveLength(1);
      expect(
        screen.queryByRole("button", {
          name: `Remove ${REQUIRED_FILTER_LABEL}`,
        }),
      ).not.toBeInTheDocument();

      const removeRemovableButton = screen.getByRole("button", {
        name: `Remove ${REMOVABLE_FILTER_LABEL}`,
      });
      await userEvent.click(removeRemovableButton);

      expect(updateQuestion).toHaveBeenCalledTimes(1);
      const [updatedQuestion, options] = updateQuestion.mock.calls[0];
      expect(options).toEqual({ run: true });
      const remainingFilters = Lib.filters(updatedQuestion.query(), 0);
      expect(remainingFilters).toHaveLength(1);
      expect(
        Lib.displayInfo(updatedQuestion.query(), 0, remainingFilters[0])
          .displayName,
      ).toBe(REQUIRED_FILTER_LABEL);
    },
  );
});
