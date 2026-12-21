import { screen, within } from "__support__/ui";
import { createMockSegment } from "metabase-types/api/mocks";

import { setup } from "./setup";

describe("SegmentList", () => {
  describe("default segment badge", () => {
    it("should display Default badge only on the segment matching table.default_segment_id", () => {
      const segments = [
        createMockSegment({ id: 1, name: "High Value" }),
        createMockSegment({ id: 2, name: "Active Users" }),
      ];

      setup({
        segments,
        table: { default_segment_id: 1 },
      });

      const highValueItem = screen.getByRole("listitem", {
        name: "High Value, default segment",
      });
      const activeUsersItem = screen.getByRole("listitem", {
        name: "Active Users",
      });

      expect(highValueItem).toHaveAttribute(
        "aria-label",
        "High Value, default segment",
      );
      expect(activeUsersItem).toHaveAttribute("aria-label", "Active Users");
      expect(within(highValueItem).getByText("Default")).toBeInTheDocument();
      expect(
        within(activeUsersItem).queryByText("Default"),
      ).not.toBeInTheDocument();
    });

    it.each([null, undefined, 999])(
      "should not display Default badge when table.default_segment_id is %s",
      (defaultSegmentId) => {
        const segments = [
          createMockSegment({ id: 1, name: "High Value" }),
          createMockSegment({ id: 2, name: "Active Users" }),
        ];

        setup({
          segments,
          table: { default_segment_id: defaultSegmentId },
        });

        expect(
          screen.getByRole("listitem", { name: "High Value" }),
        ).toHaveAttribute("aria-label", "High Value");
        expect(
          screen.getByRole("listitem", { name: "Active Users" }),
        ).toHaveAttribute("aria-label", "Active Users");
        expect(screen.queryByText("Default")).not.toBeInTheDocument();
      },
    );

    it("should move and remove Default badge when table.default_segment_id changes", () => {
      const segments = [
        createMockSegment({ id: 1, name: "High Value" }),
        createMockSegment({ id: 2, name: "Active Users" }),
      ];

      const { rerenderTable } = setup({
        segments,
        table: { default_segment_id: 1 },
      });

      const initialHighValue = screen.getByRole("listitem", {
        name: "High Value, default segment",
      });
      const initialActiveUsers = screen.getByRole("listitem", {
        name: "Active Users",
      });
      expect(initialHighValue).toHaveAttribute(
        "aria-label",
        "High Value, default segment",
      );
      expect(within(initialHighValue).getByText("Default")).toBeInTheDocument();
      expect(
        within(initialActiveUsers).queryByText("Default"),
      ).not.toBeInTheDocument();

      rerenderTable({ default_segment_id: 2 });

      const updatedHighValue = screen.getByRole("listitem", {
        name: "High Value",
      });
      const updatedActiveUsers = screen.getByRole("listitem", {
        name: "Active Users, default segment",
      });
      expect(updatedHighValue).toHaveAttribute("aria-label", "High Value");
      expect(updatedActiveUsers).toHaveAttribute(
        "aria-label",
        "Active Users, default segment",
      );
      expect(
        within(updatedHighValue).queryByText("Default"),
      ).not.toBeInTheDocument();
      expect(
        within(updatedActiveUsers).getByText("Default"),
      ).toBeInTheDocument();

      rerenderTable({ default_segment_id: null });

      expect(
        screen.getByRole("listitem", { name: "High Value" }),
      ).toHaveAttribute("aria-label", "High Value");
      expect(
        screen.getByRole("listitem", { name: "Active Users" }),
      ).toHaveAttribute("aria-label", "Active Users");
      expect(screen.queryByText("Default")).not.toBeInTheDocument();
    });
  });
});
