import type { Table } from "@tanstack/react-table";
import { stringify } from "csv-stringify/browser/esm/sync";

import type { CellId, ColumnOptions } from "metabase/data-grid/types";
import {
  formatCellValueForCopy,
  serializeTsv,
} from "metabase/data-grid/utils/formatting";
import type { RowValue, RowValues } from "metabase-types/api";

export function getShownColumnValues(
  table: Table<RowValues>,
  columnId: string,
): string[] {
  const values: string[] = [];
  for (const row of table.getRowModel().rows) {
    const cell = row
      .getAllCells()
      .find((candidate) => candidate.column.id === columnId);
    if (!cell) {
      continue;
    }
    const clipboardFormatter = cell.column.columnDef.meta?.clipboardFormatter;
    values.push(
      formatCellValueForCopy(
        cell.getValue(),
        clipboardFormatter,
        row.index,
        columnId,
      ),
    );
  }
  return values;
}

export function getSelectedCellsData(
  table: Table<RowValues>,
  columnsOptions: readonly ColumnOptions<RowValues, RowValue>[],
  selectedCells: readonly CellId[],
): { headers: string[]; rows: string[][] } {
  const selectedCellIds = new Set(selectedCells.map((cell) => cell.cellId));
  const selectedColumnIdSet = new Set(
    selectedCells.map((cell) => cell.columnId),
  );
  const selectedRowIdSet = new Set(selectedCells.map((cell) => cell.rowId));

  const orderedColumnIds = table
    .getAllLeafColumns()
    .map((column) => column.id)
    .filter((columnId) => selectedColumnIdSet.has(columnId));

  const titleById = new Map(columnsOptions.map((col) => [col.id, col.name]));
  const headers = orderedColumnIds.map(
    (columnId) => titleById.get(columnId) ?? columnId,
  );

  const rows: string[][] = [];
  for (const row of table.getRowModel().rows) {
    if (!selectedRowIdSet.has(row.id)) {
      continue;
    }
    const cellsByColumnId = new Map(
      row.getAllCells().map((cell) => [cell.column.id, cell]),
    );
    const rowValues = orderedColumnIds.map((columnId) => {
      const cell = cellsByColumnId.get(columnId);
      if (!cell || !selectedCellIds.has(cell.id)) {
        return "";
      }
      const clipboardFormatter = cell.column.columnDef.meta?.clipboardFormatter;
      return formatCellValueForCopy(
        cell.getValue(),
        clipboardFormatter,
        row.index,
        columnId,
      );
    });
    rows.push(rowValues);
  }

  return { headers, rows };
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall back to textarea copy when clipboard API is blocked
    }
  }

  if (typeof document === "undefined") {
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand("copy");
  } finally {
    document.body.removeChild(textarea);
  }
}

export async function copyColumnValues(
  values: readonly string[],
): Promise<void> {
  await copyTextToClipboard(values.join("\n"));
}

export async function copySelectedCells(
  rows: readonly string[][],
): Promise<void> {
  await copyTextToClipboard(serializeTsv(rows.map((row) => [...row])));
}

function toSafeFilename(name: string): string {
  const trimmed = name.trim();
  const sanitized = trimmed
    .replace(/[\\/:*?"<>|]+/g, "_")
    .replace(/\s+/g, "_")
    .replace(/^_+|_+$/g, "");
  return sanitized || "export";
}

function downloadCsv(filenameBase: string, csvRows: string[][]): void {
  const csv = stringify(csvRows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = `${toSafeFilename(filenameBase)}.csv`;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }
}

export function exportColumnCsv(
  columnTitle: string,
  values: readonly string[],
): void {
  downloadCsv(columnTitle, [[columnTitle], ...values.map((value) => [value])]);
}

export function exportSelectedCellsCsv(
  headers: string[],
  rows: string[][],
): void {
  const filenameBase = headers.length === 1 ? headers[0] : "selection";
  downloadCsv(filenameBase, [headers, ...rows]);
}
