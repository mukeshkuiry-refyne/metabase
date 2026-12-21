import userEvent from "@testing-library/user-event";
import fetchMock from "fetch-mock";

import {
  setupDatabaseEndpoints,
  setupFieldEndpoints,
  setupGetFieldEndpoint,
} from "__support__/server-mocks";
import { createMockState } from "__support__/state";
import { createMockEntitiesState } from "__support__/store";
import { renderWithProviders, screen, waitFor, within } from "__support__/ui";
import { UndoListing } from "metabase/common/components/UndoListing";
import { getLastRequestBody } from "metabase/metadata/pages/shared/tests/setup-data-model-backend";
import { defer } from "metabase/utils/promise";
import type {
  Field,
  Table,
  TableRequiredFilterDefault,
} from "metabase-types/api";
import {
  createMockDatabase,
  createMockField,
  createMockSegment,
  createMockTable,
} from "metabase-types/api/mocks";

import { TableRequiredFilterSettings } from "./TableRequiredFilterSettings";

const TABLE_ID = 1;
const PUT_ROUTE = `table-${TABLE_ID}-put`;

const CREATED_AT = createMockField({
  id: 11,
  table_id: TABLE_ID,
  display_name: "Created At",
  base_type: "type/DateTime",
  effective_type: "type/DateTime",
});
const UPDATED_AT = createMockField({
  id: 12,
  table_id: TABLE_ID,
  display_name: "Updated At",
  base_type: "type/DateTime",
  effective_type: "type/DateTime",
});
const NAME = createMockField({
  id: 13,
  table_id: TABLE_ID,
  name: "NAME",
  display_name: "Name",
  base_type: "type/Text",
  effective_type: "type/Text",
  has_field_values: "none",
});
const TOTAL = createMockField({
  id: 19,
  table_id: TABLE_ID,
  name: "TOTAL",
  display_name: "Total",
  base_type: "type/Float",
  effective_type: "type/Float",
  has_field_values: "none",
});
const LATITUDE = createMockField({
  id: 23,
  table_id: TABLE_ID,
  name: "LATITUDE",
  display_name: "Latitude",
  base_type: "type/Float",
  effective_type: "type/Float",
  semantic_type: "type/Latitude",
  has_field_values: "none",
});
const IS_ACTIVE = createMockField({
  id: 20,
  table_id: TABLE_ID,
  name: "IS_ACTIVE",
  display_name: "Is Active",
  base_type: "type/Boolean",
  effective_type: "type/Boolean",
});
const OPENS_AT = createMockField({
  id: 14,
  table_id: TABLE_ID,
  name: "OPENS_AT",
  display_name: "Opens At",
  base_type: "type/Time",
  effective_type: "type/Time",
});
const PASSWORD = createMockField({
  id: 15,
  table_id: TABLE_ID,
  display_name: "Password",
  visibility_type: "sensitive",
});
const LEGACY_ID = createMockField({
  id: 16,
  table_id: TABLE_ID,
  display_name: "Legacy ID",
  visibility_type: "retired",
});
const DELETED_AT = createMockField({
  id: 17,
  table_id: TABLE_ID,
  display_name: "Deleted At",
  base_type: "type/DateTime",
  effective_type: "type/DateTime",
  active: false,
});

const SEGMENTS = [
  createMockSegment({ id: 21, table_id: TABLE_ID, name: "Recent orders" }),
  createMockSegment({ id: 22, table_id: TABLE_ID, name: "Big orders" }),
];

const LAST_30_DAYS: TableRequiredFilterDefault = {
  type: "filter",
  operator: "time-interval",
  args: [-30, "day"],
};

type SetupOpts = {
  table?: Partial<Table>;
  inactiveField?: Field;
  disabled?: boolean;
  hydrateMetadata?: boolean;
  createSegmentHref?: string;
  onCreateSegmentClick?: () => void;
  onUpdate?: () => void;
};

function setup({
  table: tableOpts,
  inactiveField,
  disabled,
  hydrateMetadata = true,
  createSegmentHref,
  onCreateSegmentClick,
  onUpdate,
}: SetupOpts = {}) {
  const table = createMockTable({
    id: TABLE_ID,
    fields: [
      CREATED_AT,
      UPDATED_AT,
      NAME,
      TOTAL,
      IS_ACTIVE,
      OPENS_AT,
      PASSWORD,
      LEGACY_ID,
    ],
    segments: SEGMENTS,
    ...tableOpts,
  });
  const database = createMockDatabase({
    id: table.db_id,
    tables: [table],
  });
  setupDatabaseEndpoints(database);
  if (inactiveField) {
    setupFieldEndpoints(inactiveField);
  }

  const renderElement = (currentTable: Table) => (
    <>
      <TableRequiredFilterSettings
        table={currentTable}
        disabled={disabled}
        createSegmentHref={createSegmentHref}
        onCreateSegmentClick={onCreateSegmentClick}
        onUpdate={onUpdate}
      />
      <UndoListing />
    </>
  );

  const view = renderWithProviders(renderElement(table), {
    withRouter: createSegmentHref !== undefined,
    storeInitialState: createMockState({
      entities: createMockEntitiesState({
        databases: hydrateMetadata ? [database] : [],
      }),
    }),
  });

  return {
    table,
    ...view,
    rerenderTable: (nextTable: Table) =>
      view.rerender(renderElement(nextTable)),
  };
}

function getFieldSelect() {
  return screen.getByRole("combobox", { name: "Required field" });
}

function getDefaultValueButton() {
  return screen.getByRole("button", { name: /^Default value \(optional\)/ });
}

function getSegmentSelect() {
  return screen.getByRole("combobox", { name: "Default segment" });
}

async function getToast(message: string) {
  return within(await screen.findByTestId("undo-list")).findByText(message);
}

async function expectPutBody(body: unknown) {
  await waitFor(() => expect(getLastRequestBody(PUT_ROUTE)).toEqual(body));
}

describe("TableRequiredFilterSettings", () => {
  describe("required field", () => {
    it("offers no required field first, then the fields that can be required", async () => {
      setup();

      await userEvent.click(getFieldSelect());

      const options = (await screen.findAllByRole("option")).map(
        (option) => option.textContent,
      );
      expect(options).toEqual([
        "No required field",
        "Created At",
        "Updated At",
        "Name",
        "Total",
        "Is Active",
        "Opens At",
      ]);
    });

    it("preserves a relative-date default when switching between two date fields", async () => {
      setup({
        table: {
          required_filter_field_id: CREATED_AT.id,
          required_filter_default: LAST_30_DAYS,
        },
      });

      await userEvent.click(getFieldSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Updated At" }),
      );

      await expectPutBody({ required_filter_field_id: UPDATED_AT.id });
      expect(await getToast("Required field updated")).toBeInTheDocument();
    });

    it("clears a relative-date default and notifies when switching from a date field to a non-date field", async () => {
      setup({
        table: {
          required_filter_field_id: CREATED_AT.id,
          required_filter_default: LAST_30_DAYS,
        },
      });

      await userEvent.click(getFieldSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Name" }),
      );

      await expectPutBody({
        required_filter_field_id: NAME.id,
        required_filter_default: null,
      });
      expect(
        await getToast("Required field updated and default value removed"),
      ).toBeInTheDocument();
    });

    it("clears a non-date default and notifies when switching between two text fields", async () => {
      const descriptionField = createMockField({
        id: 24,
        table_id: TABLE_ID,
        name: "DESCRIPTION",
        display_name: "Description",
        base_type: "type/Text",
        effective_type: "type/Text",
        has_field_values: "none",
      });

      setup({
        table: {
          fields: [CREATED_AT, NAME, descriptionField],
          required_filter_field_id: NAME.id,
          required_filter_default: {
            type: "filter",
            operator: "contains",
            args: ["vip"],
            options: { "case-sensitive": false },
          },
        },
      });

      await userEvent.click(getFieldSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Description" }),
      );

      await expectPutBody({
        required_filter_field_id: descriptionField.id,
        required_filter_default: null,
      });
      expect(
        await getToast("Required field updated and default value removed"),
      ).toBeInTheDocument();
    });

    it("clears a non-date default when switching to another field", async () => {
      setup({
        table: {
          required_filter_field_id: NAME.id,
          required_filter_default: {
            type: "filter",
            operator: "contains",
            args: ["vip"],
            options: { "case-sensitive": false },
          },
        },
      });

      await userEvent.click(getFieldSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Total" }),
      );

      await expectPutBody({
        required_filter_field_id: TOTAL.id,
        required_filter_default: null,
      });
      expect(
        await getToast("Required field updated and default value removed"),
      ).toBeInTheDocument();
    });

    it("clears a non-date default when switching from a text field to a date field", async () => {
      setup({
        table: {
          required_filter_field_id: NAME.id,
          required_filter_default: {
            type: "filter",
            operator: "=",
            args: ["vip"],
          },
        },
      });

      await userEvent.click(getFieldSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Created At" }),
      );

      await expectPutBody({
        required_filter_field_id: CREATED_AT.id,
        required_filter_default: null,
      });
      expect(
        await getToast("Required field updated and default value removed"),
      ).toBeInTheDocument();
    });

    it("does not keep a dormant relative-date default when switching from a non-date field to a date field", async () => {
      setup({
        table: {
          required_filter_field_id: NAME.id,
          required_filter_default: LAST_30_DAYS,
        },
      });

      await userEvent.click(getFieldSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Created At" }),
      );

      await expectPutBody({
        required_filter_field_id: CREATED_AT.id,
        required_filter_default: null,
      });
      expect(
        await getToast("Required field updated and default value removed"),
      ).toBeInTheDocument();
    });

    it("sets a field that is not a date and clears the default", async () => {
      setup();

      await userEvent.click(getFieldSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Name" }),
      );

      await expectPutBody({
        required_filter_field_id: NAME.id,
        required_filter_default: null,
      });
    });

    it("clears the field, with no undo", async () => {
      setup({ table: { required_filter_field_id: CREATED_AT.id } });

      await userEvent.click(getFieldSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "No required field" }),
      );

      await expectPutBody({
        required_filter_field_id: null,
        required_filter_default: null,
      });
      expect(await getToast("Required field updated")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Undo" }),
      ).not.toBeInTheDocument();
    });

    it("shows the message of the server when a save fails", async () => {
      setup();
      fetchMock.modifyRoute(PUT_ROUTE, {
        response: {
          status: 400,
          body: "The required filter field must be active.",
        },
      });

      await userEvent.click(getFieldSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Name" }),
      );

      expect(
        await getToast("The required filter field must be active."),
      ).toBeInTheDocument();
    });

    it("says the rule is off when the stored field is sensitive", () => {
      setup({ table: { required_filter_field_id: PASSWORD.id } });

      expect(getFieldSelect()).toHaveValue("");
      expect(getFieldSelect()).toHaveAttribute(
        "placeholder",
        "Password (sensitive)",
      );
      expect(
        screen.getByText("Password is sensitive, so this rule is off"),
      ).toBeInTheDocument();
    });

    it("says the rule is off when the stored field is retired", () => {
      setup({ table: { required_filter_field_id: LEGACY_ID.id } });

      expect(getFieldSelect()).toHaveValue("");
      expect(getFieldSelect()).toHaveAttribute(
        "placeholder",
        "Legacy ID (retired)",
      );
      expect(
        screen.getByText("Legacy ID is retired, so this rule is off"),
      ).toBeInTheDocument();
    });

    it("shows loading, error with retry, and recovers when fetching an inactive stored field fails", async () => {
      const pendingField = defer<Field>();
      setupGetFieldEndpoint(DELETED_AT.id, () => pendingField.promise, {
        once: true,
      });

      setup({
        table: {
          required_filter_field_id: DELETED_AT.id,
          required_filter_default: LAST_30_DAYS,
        },
      });

      expect(getFieldSelect()).toHaveAttribute("placeholder", "Loading…");
      expect(getFieldSelect()).toBeDisabled();

      pendingField.reject(new Error("Network error"));

      const alert = await screen.findByRole("alert");
      expect(
        within(alert).getByRole("button", { name: "Retry" }),
      ).toBeInTheDocument();
      expect(getFieldSelect()).toHaveAttribute(
        "placeholder",
        "Unable to load required field",
      );
      expect(getFieldSelect()).not.toHaveAttribute("aria-invalid", "true");

      setupFieldEndpoints(DELETED_AT);
      await userEvent.click(
        within(alert).getByRole("button", { name: "Retry" }),
      );

      expect(
        await screen.findByText("Deleted At is inactive, so this rule is off"),
      ).toBeInTheDocument();
    });

    it("does not display the previous inactive field while switching to a different inactive field", async () => {
      const otherDeletedField = createMockField({
        id: 18,
        table_id: TABLE_ID,
        display_name: "Archived At",
        base_type: "type/DateTime",
        effective_type: "type/DateTime",
        active: false,
      });
      const pendingSecondField = defer<Field>();

      const { table, rerenderTable } = setup({
        table: { required_filter_field_id: DELETED_AT.id },
        inactiveField: DELETED_AT,
      });

      expect(
        await screen.findByText("Deleted At is inactive, so this rule is off"),
      ).toBeInTheDocument();

      setupGetFieldEndpoint(
        otherDeletedField.id,
        () => pendingSecondField.promise,
        { once: true },
      );

      rerenderTable({
        ...table,
        required_filter_field_id: otherDeletedField.id,
      });

      expect(getFieldSelect()).toHaveAttribute("placeholder", "Loading…");
      expect(
        screen.queryByText("Deleted At is inactive, so this rule is off"),
      ).not.toBeInTheDocument();

      pendingSecondField.resolve(otherDeletedField);
      expect(
        await screen.findByText("Archived At is inactive, so this rule is off"),
      ).toBeInTheDocument();
    });

    it("fetches an inactive stored field and says the rule is off", async () => {
      setup({
        table: {
          required_filter_field_id: DELETED_AT.id,
          required_filter_default: LAST_30_DAYS,
        },
        inactiveField: DELETED_AT,
      });

      expect(
        await screen.findByText("Deleted At is inactive, so this rule is off"),
      ).toBeInTheDocument();
      expect(getFieldSelect()).toHaveAttribute(
        "placeholder",
        "Deleted At (inactive)",
      );
      expect(getDefaultValueButton()).toHaveTextContent("Previous 30 days");
    });
  });

  describe("default value", () => {
    it("configures a text field default with undo and displays its human-readable label", async () => {
      const { table, rerenderTable } = setup({
        table: { required_filter_field_id: NAME.id },
      });

      expect(getDefaultValueButton()).toHaveTextContent("No default value");

      await userEvent.click(getDefaultValueButton());
      await userEvent.click(
        await screen.findByRole("button", { name: "Filter operator" }),
      );
      await userEvent.click(
        await screen.findByRole("menuitem", { name: "Contains" }),
      );

      const textInput = await screen.findByPlaceholderText("Enter some text");
      await userEvent.type(textInput, "vip{enter}");
      await userEvent.click(screen.getByRole("button", { name: "Add filter" }));

      const expectedDefault: TableRequiredFilterDefault = {
        type: "filter",
        operator: "contains",
        args: ["vip"],
        options: { "case-sensitive": false },
      };
      await expectPutBody({ required_filter_default: expectedDefault });
      expect(await getToast("Default value updated")).toBeInTheDocument();

      rerenderTable({ ...table, required_filter_default: expectedDefault });
      expect(getDefaultValueButton()).toHaveTextContent("Name contains vip");

      await userEvent.click(screen.getByRole("button", { name: "Undo" }));
      await expectPutBody({ required_filter_default: null });
    });

    it("configures a numeric field default and displays its label", async () => {
      const { table, rerenderTable } = setup({
        table: { required_filter_field_id: TOTAL.id },
      });

      await userEvent.click(getDefaultValueButton());
      await userEvent.click(
        await screen.findByRole("button", { name: "Filter operator" }),
      );
      await userEvent.click(
        await screen.findByRole("menuitem", { name: "Greater than" }),
      );

      const numberInput = await screen.findByPlaceholderText("Enter a number");
      await userEvent.type(numberInput, "100");
      await userEvent.click(screen.getByRole("button", { name: "Add filter" }));

      const expectedDefault: TableRequiredFilterDefault = {
        type: "filter",
        operator: ">",
        args: [100],
      };
      await expectPutBody({ required_filter_default: expectedDefault });

      rerenderTable({ ...table, required_filter_default: expectedDefault });
      expect(getDefaultValueButton()).toHaveTextContent(
        "Total is greater than 100",
      );
    });

    it("configures a boolean field default and displays its label", async () => {
      const { table, rerenderTable } = setup({
        table: { required_filter_field_id: IS_ACTIVE.id },
      });

      await userEvent.click(getDefaultValueButton());
      await userEvent.click(await screen.findByRole("radio", { name: "True" }));
      await userEvent.click(screen.getByRole("button", { name: "Add filter" }));

      const expectedDefault: TableRequiredFilterDefault = {
        type: "filter",
        operator: "=",
        args: [true],
      };
      await expectPutBody({ required_filter_default: expectedDefault });

      rerenderTable({ ...table, required_filter_default: expectedDefault });
      expect(getDefaultValueButton()).toHaveTextContent("Is Active is true");
    });

    it("edits an existing non-date default and preserves pre-filled values", async () => {
      setup({
        table: {
          required_filter_field_id: TOTAL.id,
          required_filter_default: {
            type: "filter",
            operator: ">",
            args: [100],
          },
        },
      });

      expect(getDefaultValueButton()).toHaveTextContent(
        "Total is greater than 100",
      );

      await userEvent.click(getDefaultValueButton());
      const numberInput = await screen.findByDisplayValue("100");
      await userEvent.clear(numberInput);
      await userEvent.type(numberInput, "250");
      await userEvent.click(
        screen.getByRole("button", { name: "Update filter" }),
      );

      await expectPutBody({
        required_filter_default: {
          type: "filter",
          operator: ">",
          args: [250],
        },
      });
    });

    it("uses single-column numeric operators for coordinate fields without offering Inside", async () => {
      setup({
        table: {
          fields: [CREATED_AT, LATITUDE],
          required_filter_field_id: LATITUDE.id,
        },
      });

      await userEvent.click(getDefaultValueButton());
      await userEvent.click(
        await screen.findByRole("button", { name: "Filter operator" }),
      );

      expect(
        screen.queryByRole("menuitem", { name: "Inside" }),
      ).not.toBeInTheDocument();
      await userEvent.click(
        await screen.findByRole("menuitem", { name: "Greater than" }),
      );

      const numberInput = await screen.findByPlaceholderText("Enter a number");
      await userEvent.type(numberInput, "35");
      await userEvent.click(screen.getByRole("button", { name: "Add filter" }));

      await expectPutBody({
        required_filter_default: {
          type: "filter",
          operator: ">",
          args: [35],
        },
      });
    });

    it("selects a date field without auto-opening the picker, then applies the pre-filled default", async () => {
      const { table, rerenderTable } = setup({
        table: { required_filter_field_id: null },
      });

      await userEvent.click(getFieldSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Created At" }),
      );

      await expectPutBody({
        required_filter_field_id: CREATED_AT.id,
        required_filter_default: null,
      });
      expect(fetchMock.callHistory.calls(PUT_ROUTE)).toHaveLength(1);
      expect(
        screen.queryByRole("button", { name: "Apply" }),
      ).not.toBeInTheDocument();

      rerenderTable({ ...table, required_filter_field_id: CREATED_AT.id });
      expect(
        screen.queryByRole("button", { name: "Apply" }),
      ).not.toBeInTheDocument();

      await userEvent.click(getDefaultValueButton());
      expect(await screen.findByDisplayValue("30")).toBeInTheDocument();
      expect(screen.getByDisplayValue("days")).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Apply" }));

      await waitFor(() =>
        expect(fetchMock.callHistory.calls(PUT_ROUTE)).toHaveLength(2),
      );
      await expectPutBody({ required_filter_default: LAST_30_DAYS });
    });

    it("sets a default with undo", async () => {
      setup({ table: { required_filter_field_id: CREATED_AT.id } });

      await userEvent.click(getDefaultValueButton());
      await userEvent.click(
        await screen.findByRole("button", { name: "Apply" }),
      );

      await expectPutBody({ required_filter_default: LAST_30_DAYS });
      expect(await getToast("Default value updated")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Undo" }));
      await expectPutBody({ required_filter_default: null });
    });

    it("clears the default without opening the picker", async () => {
      setup({
        table: {
          required_filter_field_id: CREATED_AT.id,
          required_filter_default: LAST_30_DAYS,
        },
      });

      await userEvent.click(
        screen.getByRole("button", { name: "Clear default value" }),
      );

      await expectPutBody({ required_filter_default: null });
      expect(
        screen.queryByRole("button", { name: "Apply" }),
      ).not.toBeInTheDocument();
    });

    it("displays a stored default with an unsupported unit instead of 'No default value' and allows replacing", async () => {
      setup({
        table: {
          required_filter_field_id: CREATED_AT.id,
          required_filter_default: {
            type: "filter",
            operator: "time-interval",
            args: [-30, "second"],
          },
        },
      });

      const button = getDefaultValueButton();
      expect(button).toHaveTextContent("Previous 30 seconds");
      expect(button).not.toHaveTextContent("No default value");

      await userEvent.click(button);
      expect(
        await screen.findByText(/uses a unit this picker cannot edit/i),
      ).toBeInTheDocument();

      await userEvent.click(
        await screen.findByRole("button", { name: "Apply" }),
      );
      await expectPutBody({ required_filter_default: LAST_30_DAYS });
    });

    it("allows clearing a stored default with an unsupported unit", async () => {
      setup({
        table: {
          required_filter_field_id: CREATED_AT.id,
          required_filter_default: {
            type: "filter",
            operator: "time-interval",
            args: [-30, "second"],
          },
        },
      });

      await userEvent.click(
        screen.getByRole("button", { name: "Clear default value" }),
      );

      await expectPutBody({ required_filter_default: null });
      expect(
        screen.queryByRole("button", { name: "Apply" }),
      ).not.toBeInTheDocument();
    });

    it("includes the current value or placeholder in the trigger button accessible name", () => {
      const { table, rerenderTable } = setup({
        table: { required_filter_field_id: CREATED_AT.id },
      });

      expect(getDefaultValueButton()).toHaveAccessibleName(
        "Default value (optional) No default value",
      );
      expect(getDefaultValueButton()).not.toHaveAttribute("aria-disabled");

      rerenderTable({
        ...table,
        required_filter_default: LAST_30_DAYS,
      });

      expect(getDefaultValueButton()).toHaveAccessibleName(
        "Default value (optional) Previous 30 days",
      );
    });

    it("marks the default value button aria-disabled when non-date field metadata is unavailable", () => {
      setup({
        table: { required_filter_field_id: NAME.id },
        hydrateMetadata: false,
      });

      expect(getDefaultValueButton()).toHaveAttribute("aria-disabled", "true");
    });

    it("focuses the value input and omits the Back button when opening a non-date picker", async () => {
      const { table, rerenderTable } = setup({
        table: {
          required_filter_field_id: TOTAL.id,
          required_filter_default: {
            type: "filter",
            operator: ">",
            args: [100],
          },
        },
      });

      await userEvent.click(getDefaultValueButton());

      const numberInput = await screen.findByDisplayValue("100");
      expect(numberInput).toHaveFocus();
      expect(
        screen.queryByRole("button", { name: "Total" }),
      ).not.toBeInTheDocument();

      rerenderTable({
        ...table,
        required_filter_field_id: OPENS_AT.id,
        required_filter_default: {
          type: "filter",
          operator: ">",
          args: ["09:30"],
        },
      });

      await userEvent.click(getDefaultValueButton());

      const timeInput = await screen.findByDisplayValue("09:30");
      expect(timeInput).toHaveFocus();
      expect(
        screen.queryByRole("button", { name: "Opens At" }),
      ).not.toBeInTheDocument();
    });

    it("shows an inline error when submitting a filter value that cannot be saved as a default", async () => {
      setup({
        table: { required_filter_field_id: TOTAL.id },
      });

      await userEvent.click(getDefaultValueButton());
      await userEvent.click(
        await screen.findByRole("button", { name: "Filter operator" }),
      );
      await userEvent.click(
        await screen.findByRole("menuitem", { name: "Greater than" }),
      );

      const numberInput = await screen.findByPlaceholderText("Enter a number");
      await userEvent.type(numberInput, "9007199254740993");
      await userEvent.click(screen.getByRole("button", { name: "Add filter" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "This filter value cannot be saved as a default value.",
      );
      expect(fetchMock.callHistory.calls(PUT_ROUTE)).toHaveLength(0);

      await userEvent.clear(numberInput);
      await userEvent.type(numberInput, "42");
      await userEvent.click(screen.getByRole("button", { name: "Add filter" }));

      await expectPutBody({
        required_filter_default: {
          type: "filter",
          operator: ">",
          args: [42],
        },
      });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("displays 'Unavailable default' and a replacement notice for an unparseable non-date default", async () => {
      setup({
        table: {
          required_filter_field_id: TOTAL.id,
          required_filter_default: {
            type: "filter",
            operator: "contains",
            args: ["vip"],
          },
        },
      });

      expect(getDefaultValueButton()).toHaveAccessibleName(
        "Default value (optional) Unavailable default",
      );

      await userEvent.click(getDefaultValueButton());
      expect(
        await screen.findByText(
          "Current default cannot be edited by this picker. Pick a new value to replace it or clear it.",
        ),
      ).toBeInTheDocument();
    });

    it("round-trips a multi-value text (in) default", async () => {
      const initialDefault: TableRequiredFilterDefault = {
        type: "filter",
        operator: "in",
        args: ["alpha", "beta"],
      };
      setup({
        table: {
          required_filter_field_id: NAME.id,
          required_filter_default: initialDefault,
        },
      });

      expect(getDefaultValueButton()).toHaveTextContent("Name is 2 selections");

      await userEvent.click(getDefaultValueButton());
      expect(await screen.findByText("alpha")).toBeInTheDocument();
      expect(screen.getByText("beta")).toBeInTheDocument();

      const textInput = screen.getByRole("combobox", { name: "Filter value" });
      await userEvent.type(textInput, "gamma{enter}");
      await userEvent.click(
        screen.getByRole("button", { name: "Update filter" }),
      );

      await expectPutBody({
        required_filter_default: {
          type: "filter",
          operator: "in",
          args: ["alpha", "beta", "gamma"],
        },
      });
    });

    it("round-trips a numeric between default", async () => {
      setup({
        table: {
          required_filter_field_id: TOTAL.id,
          required_filter_default: {
            type: "filter",
            operator: "between",
            args: [10, 50],
          },
        },
      });

      expect(getDefaultValueButton()).toHaveTextContent(
        "Total is between 10 and 50",
      );

      await userEvent.click(getDefaultValueButton());
      expect(await screen.findByDisplayValue("10")).toBeInTheDocument();
      const maxInput = screen.getByDisplayValue("50");
      await userEvent.clear(maxInput);
      await userEvent.type(maxInput, "75");
      await userEvent.click(
        screen.getByRole("button", { name: "Update filter" }),
      );

      await expectPutBody({
        required_filter_default: {
          type: "filter",
          operator: "between",
          args: [10, 75],
        },
      });
    });

    it("round-trips a boolean false default", async () => {
      setup({
        table: {
          required_filter_field_id: IS_ACTIVE.id,
          required_filter_default: {
            type: "filter",
            operator: "=",
            args: [false],
          },
        },
      });

      expect(getDefaultValueButton()).toHaveTextContent("Is Active is false");

      await userEvent.click(getDefaultValueButton());
      expect(await screen.findByRole("radio", { name: "False" })).toBeChecked();
      await userEvent.click(screen.getByRole("radio", { name: "True" }));
      await userEvent.click(
        screen.getByRole("button", { name: "Update filter" }),
      );

      await expectPutBody({
        required_filter_default: {
          type: "filter",
          operator: "=",
          args: [true],
        },
      });
    });

    it("round-trips a time filter default", async () => {
      setup({
        table: {
          required_filter_field_id: OPENS_AT.id,
          required_filter_default: {
            type: "filter",
            operator: ">",
            args: ["09:30"],
          },
        },
      });

      expect(getDefaultValueButton()).toHaveTextContent(
        "Opens At is after 9:30 AM",
      );

      await userEvent.click(getDefaultValueButton());
      const timeInput = await screen.findByDisplayValue("09:30");
      await userEvent.type(timeInput, "10:15", {
        initialSelectionStart: 0,
        initialSelectionEnd: 5,
      });
      await userEvent.click(
        screen.getByRole("button", { name: "Update filter" }),
      );

      await expectPutBody({
        required_filter_default: {
          type: "filter",
          operator: ">",
          args: ["10:15"],
        },
      });
    });

    it("round-trips a coordinate field default using single-column numeric operators", async () => {
      setup({
        table: {
          fields: [CREATED_AT, LATITUDE],
          required_filter_field_id: LATITUDE.id,
          required_filter_default: {
            type: "filter",
            operator: ">",
            args: [35],
          },
        },
      });

      expect(getDefaultValueButton()).toHaveTextContent(
        "Latitude is greater than 35",
      );

      await userEvent.click(getDefaultValueButton());
      const numberInput = await screen.findByDisplayValue("35");
      await userEvent.clear(numberInput);
      await userEvent.type(numberInput, "40");
      await userEvent.click(
        screen.getByRole("button", { name: "Update filter" }),
      );

      await expectPutBody({
        required_filter_default: {
          type: "filter",
          operator: ">",
          args: [40],
        },
      });
    });

    it("round-trips an is-empty text default", async () => {
      setup({
        table: {
          required_filter_field_id: NAME.id,
          required_filter_default: {
            type: "filter",
            operator: "is-empty",
            args: [],
          },
        },
      });

      expect(getDefaultValueButton()).toHaveTextContent("Name is empty");

      await userEvent.click(getDefaultValueButton());
      const operatorButton = await screen.findByRole("button", {
        name: "Filter operator",
      });
      expect(operatorButton).toHaveTextContent("Is empty");

      await userEvent.click(operatorButton);
      await userEvent.click(
        await screen.findByRole("menuitem", { name: "Not empty" }),
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Update filter" }),
      );

      await expectPutBody({
        required_filter_default: {
          type: "filter",
          operator: "not-empty",
          args: [],
        },
      });
    });
  });

  describe("default segment", () => {
    it("offers no default segment first, then the segments of the table", async () => {
      setup();

      await userEvent.click(getSegmentSelect());

      const options = (await screen.findAllByRole("option")).map(
        (option) => option.textContent,
      );
      expect(options).toEqual([
        "No default segment",
        "Recent orders",
        "Big orders",
      ]);
    });

    it("filters segments by search and shows a no-match message without the empty-table message", async () => {
      setup();

      const select = getSegmentSelect();
      await userEvent.click(select);
      await userEvent.clear(select);
      await userEvent.type(select, "Big");

      const matchingOptions = (await screen.findAllByRole("option")).map(
        (option) => option.textContent,
      );
      expect(matchingOptions).toEqual(["Big orders"]);

      await userEvent.clear(select);
      await userEvent.type(select, "Nonexistent");

      expect(
        await screen.findByText("No matching segments"),
      ).toBeInTheDocument();
      expect(
        screen.queryByText("This table has no segments yet."),
      ).not.toBeInTheDocument();
    });

    it("hides the select and shows an empty-table message with a create link when createSegmentHref is provided", async () => {
      const onCreateSegmentClick = jest.fn<void, []>();
      setup({
        table: { segments: [] },
        createSegmentHref: "/data-studio/data/database/1/table/1/segments/new",
        onCreateSegmentClick,
      });

      expect(screen.getByText("Default segment")).toBeInTheDocument();
      expect(
        screen.queryByRole("combobox", { name: "Default segment" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText(
          "New questions start with this segment. People can remove it.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText("This table has no segments yet."),
      ).toBeInTheDocument();

      const createLink = screen.getByRole("link", {
        name: "Create a segment",
      });
      expect(createLink).toHaveAttribute(
        "href",
        "/data-studio/data/database/1/table/1/segments/new",
      );
      await userEvent.click(createLink);
      expect(onCreateSegmentClick).toHaveBeenCalledTimes(1);
    });

    it("hides the select and shows the empty-table message without a create link when createSegmentHref is omitted", () => {
      setup({ table: { segments: [] } });

      expect(screen.getByText("Default segment")).toBeInTheDocument();
      expect(
        screen.queryByRole("combobox", { name: "Default segment" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText("This table has no segments yet."),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "Create a segment" }),
      ).not.toBeInTheDocument();
    });

    it("shows Unavailable segment placeholder when default_segment_id is not in table segments and allows clearing", async () => {
      setup({
        table: {
          default_segment_id: 999,
        },
      });

      expect(getSegmentSelect()).toBeEnabled();
      expect(getSegmentSelect()).toHaveValue("");
      expect(getSegmentSelect()).toHaveAttribute(
        "placeholder",
        "Unavailable segment",
      );

      await userEvent.click(getSegmentSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "No default segment" }),
      );

      await expectPutBody({ default_segment_id: null });
    });

    it("keeps the segment select enabled to clear an existing default when the table has no segments", async () => {
      setup({
        table: {
          segments: [],
          default_segment_id: SEGMENTS[0].id,
        },
      });

      expect(getSegmentSelect()).toBeEnabled();
      expect(getSegmentSelect()).toHaveAttribute(
        "placeholder",
        "Unavailable segment",
      );
      await userEvent.click(getSegmentSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "No default segment" }),
      );

      await expectPutBody({ default_segment_id: null });
    });

    it("sets a segment with undo", async () => {
      setup();

      await userEvent.click(getSegmentSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Big orders" }),
      );

      await expectPutBody({ default_segment_id: SEGMENTS[1].id });
      expect(await getToast("Default segment updated")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Undo" }));
      await expectPutBody({ default_segment_id: null });
    });

    it("tells the page after a save and after an undo, but not after a failed save", async () => {
      const onUpdate = jest.fn<void, []>();
      setup({ onUpdate });

      await userEvent.click(getSegmentSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Big orders" }),
      );
      expect(await getToast("Default segment updated")).toBeInTheDocument();
      expect(onUpdate).toHaveBeenCalledTimes(1);

      await userEvent.click(screen.getByRole("button", { name: "Undo" }));
      expect(await getToast("Change undone")).toBeInTheDocument();
      expect(onUpdate).toHaveBeenCalledTimes(2);

      fetchMock.modifyRoute(PUT_ROUTE, {
        response: {
          status: 400,
          body: "The default segment must not be archived.",
        },
      });
      await userEvent.click(getSegmentSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Recent orders" }),
      );
      expect(
        await getToast("The default segment must not be archived."),
      ).toBeInTheDocument();
      expect(onUpdate).toHaveBeenCalledTimes(2);
    });

    it("keeps controls focusable while blocking overlapping writes during a pending save", async () => {
      const pendingPut = defer<Table>();
      const { table, rerenderTable } = setup({
        table: {
          required_filter_field_id: CREATED_AT.id,
          required_filter_default: LAST_30_DAYS,
          default_segment_id: SEGMENTS[0].id,
        },
      });
      fetchMock.modifyRoute(PUT_ROUTE, {
        response: () => pendingPut.promise,
      });

      await userEvent.click(getSegmentSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Big orders" }),
      );

      expect(getFieldSelect()).toBeEnabled();
      expect(getFieldSelect()).toHaveAttribute("readonly");
      expect(getFieldSelect()).toHaveAttribute("aria-busy", "true");

      expect(getSegmentSelect()).toBeEnabled();
      expect(getSegmentSelect()).toHaveAttribute("readonly");
      expect(getSegmentSelect()).toHaveAttribute("aria-busy", "true");

      expect(getDefaultValueButton()).toBeEnabled();
      expect(getDefaultValueButton()).toHaveAttribute("aria-disabled", "true");
      expect(getDefaultValueButton()).toHaveAttribute("aria-busy", "true");
      expect(
        screen.queryByRole("button", { name: "Clear default value" }),
      ).not.toBeInTheDocument();

      getSegmentSelect().focus();
      expect(getSegmentSelect()).toHaveFocus();

      await userEvent.click(getDefaultValueButton());
      expect(
        screen.queryByRole("button", { name: "Apply" }),
      ).not.toBeInTheDocument();
      expect(fetchMock.callHistory.calls(PUT_ROUTE)).toHaveLength(1);

      const updatedTable = { ...table, default_segment_id: SEGMENTS[1].id };
      pendingPut.resolve(updatedTable);

      await waitFor(() =>
        expect(getSegmentSelect()).not.toHaveAttribute("aria-busy"),
      );
      expect(getSegmentSelect()).not.toHaveAttribute("readonly");
      expect(await getToast("Default segment updated")).toBeInTheDocument();

      rerenderTable(updatedTable);
      fetchMock.modifyRoute(PUT_ROUTE, {
        response: { ...updatedTable, default_segment_id: null },
      });

      await userEvent.click(getSegmentSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "No default segment" }),
      );
      await expectPutBody({ default_segment_id: null });

      await waitFor(() =>
        expect(screen.getAllByRole("button", { name: "Undo" })).toHaveLength(2),
      );
      const undoButtons = screen.getAllByRole("button", { name: "Undo" });
      await userEvent.click(undoButtons[undoButtons.length - 1]);
      await expectPutBody({ default_segment_id: SEGMENTS[1].id });
    });

    it("ignores stale Undo clicks and Undo clicks while another save is in flight", async () => {
      const { table, rerenderTable } = setup({
        table: { default_segment_id: null },
      });

      await userEvent.click(getSegmentSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Big orders" }),
      );
      await expectPutBody({ default_segment_id: SEGMENTS[1].id });
      await waitFor(() =>
        expect(screen.getAllByRole("button", { name: "Undo" })).toHaveLength(1),
      );

      rerenderTable({ ...table, default_segment_id: SEGMENTS[1].id });

      await userEvent.click(getSegmentSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "Recent orders" }),
      );
      await expectPutBody({ default_segment_id: SEGMENTS[0].id });
      await waitFor(() =>
        expect(screen.getAllByRole("button", { name: "Undo" })).toHaveLength(2),
      );
      expect(fetchMock.callHistory.calls(PUT_ROUTE)).toHaveLength(2);

      // Clicking the earlier toast's Undo must not issue a stale PUT.
      const undoButtons = screen.getAllByRole("button", { name: "Undo" });
      await userEvent.click(undoButtons[0]);
      expect(fetchMock.callHistory.calls(PUT_ROUTE)).toHaveLength(2);
      await waitFor(() =>
        expect(screen.getAllByRole("button", { name: "Undo" })).toHaveLength(1),
      );

      // Start a third save and click the previous toast's Undo while it is in flight.
      rerenderTable({ ...table, default_segment_id: SEGMENTS[0].id });
      const pendingSave = defer<Table>();
      fetchMock.modifyRoute(PUT_ROUTE, {
        response: () => pendingSave.promise,
      });

      await userEvent.click(getSegmentSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "No default segment" }),
      );
      await waitFor(() =>
        expect(fetchMock.callHistory.calls(PUT_ROUTE)).toHaveLength(3),
      );

      await userEvent.click(screen.getByRole("button", { name: "Undo" }));
      expect(fetchMock.callHistory.calls(PUT_ROUTE)).toHaveLength(3);
      await waitFor(() =>
        expect(
          screen.queryByRole("button", { name: "Undo" }),
        ).not.toBeInTheDocument(),
      );

      const clearedTable = { ...table, default_segment_id: null };
      pendingSave.resolve(clearedTable);
      await waitFor(() =>
        expect(getSegmentSelect()).not.toHaveAttribute("aria-busy"),
      );

      // The newest toast's Undo works once settled, and double-clicking it sends only one PUT.
      const pendingUndo = defer<Table>();
      fetchMock.modifyRoute(PUT_ROUTE, {
        response: () => pendingUndo.promise,
      });
      const latestUndo = await screen.findByRole("button", { name: "Undo" });
      await userEvent.click(latestUndo);
      await waitFor(() =>
        expect(fetchMock.callHistory.calls(PUT_ROUTE)).toHaveLength(4),
      );
      await userEvent.click(latestUndo);
      expect(fetchMock.callHistory.calls(PUT_ROUTE)).toHaveLength(4);

      pendingUndo.resolve({ ...table, default_segment_id: SEGMENTS[0].id });
      await expectPutBody({ default_segment_id: SEGMENTS[0].id });
      expect(await getToast("Change undone")).toBeInTheDocument();
    });

    it("disables all controls when disabled is true", () => {
      setup({
        table: {
          required_filter_field_id: CREATED_AT.id,
          required_filter_default: LAST_30_DAYS,
        },
        disabled: true,
      });

      expect(getFieldSelect()).toBeDisabled();
      expect(getDefaultValueButton()).toBeDisabled();
      expect(getSegmentSelect()).toBeDisabled();
      expect(
        screen.queryByRole("button", { name: "Clear default value" }),
      ).not.toBeInTheDocument();
    });

    it("clears the segment", async () => {
      setup({ table: { default_segment_id: SEGMENTS[0].id } });

      await userEvent.click(getSegmentSelect());
      await userEvent.click(
        await screen.findByRole("option", { name: "No default segment" }),
      );

      await expectPutBody({ default_segment_id: null });
    });
  });

  describe("helper text", () => {
    it("shows persistent accessible helper text for required field, optional default value, and default segment", () => {
      setup({
        table: { required_filter_field_id: CREATED_AT.id },
      });

      expect(getFieldSelect()).toHaveAccessibleDescription(
        "New questions on this table must filter on this field. Existing questions are not changed.",
      );
      expect(screen.getByText("Default value (optional)")).toBeInTheDocument();
      expect(getDefaultValueButton()).toHaveAccessibleDescription(
        "People can change this value, but they can't remove the filter. Without a default, they'll need to choose a value before running a question.",
      );
      expect(getSegmentSelect()).toHaveAccessibleDescription(
        "New questions start with this segment. People can remove it.",
      );
    });
  });
});
