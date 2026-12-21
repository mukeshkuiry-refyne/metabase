import { useMemo } from "react";
import { match } from "ts-pattern";
import { c, t } from "ttag";

import { ForwardRefLink } from "metabase/common/components/Link";
import { OverviewVisualization } from "metabase/common/data-studio/components/OverviewVisualization";
import {
  useMetadataProvider,
  useQuestionFromOptsBuilder,
} from "metabase/metadata-store";
import {
  DefaultFilterNote,
  RequiredFilterEmptyState,
  type TableQueryWithRequiredFilter,
  withNewQueryDefaults,
} from "metabase/querying/required-filter";
import { Button, Flex, Group, Stack, Text } from "metabase/ui";
import * as Urls from "metabase/urls";
import * as Lib from "metabase-lib";
import type { Table } from "metabase-types/api";

import { DescriptionSection } from "./DescriptionSection";
import S from "./TableOverview.module.css";

type TableOverviewProps = {
  table: Table;
};

export function TableOverview({ table }: TableOverviewProps) {
  const metadataProvider = useMetadataProvider(table.db_id);
  const buildQuestion = useQuestionFromOptsBuilder();
  const overviewQuery = useMemo(
    () => getOverviewQuery(table, metadataProvider),
    [table, metadataProvider],
  );
  const card = useMemo(
    () =>
      overviewQuery?.type === "query"
        ? buildQuestion({
            dataset_query: Lib.toJsQuery(overviewQuery.query),
          }).card()
        : undefined,
    [overviewQuery, buildQuestion],
  );
  const defaultFilterName =
    overviewQuery?.type === "query" ? overviewQuery.defaultFilterName : null;
  const defaultSegmentName = useMemo(
    () =>
      overviewQuery?.type === "query"
        ? getDefaultSegmentName(overviewQuery.query)
        : null,
    [overviewQuery],
  );

  return (
    <Flex flex={1} gap={0}>
      <Flex direction="column" flex={1} mah={700} gap="xs">
        {match(overviewQuery)
          .with({ type: "needs-value" }, ({ query, violation }) => (
            <Flex direction="column" className={S.emptyState}>
              <RequiredFilterEmptyState
                query={query}
                violation={violation}
                action={
                  <Group gap="sm" justify="center">
                    <Button
                      component={ForwardRefLink}
                      to={Urls.queryBuilderTable(table.id, table.db_id)}
                      variant="light"
                    >
                      {t`Open in query builder`}
                    </Button>
                    {table.can_write && (
                      <Button
                        component={ForwardRefLink}
                        to={Urls.dataStudioData({
                          databaseId: table.db_id,
                          schemaName: table.schema ?? "",
                          tableId: table.id,
                        })}
                        variant="default"
                      >
                        {t`Configure table metadata`}
                      </Button>
                    )}
                  </Group>
                }
              />
            </Flex>
          ))
          .with({ type: "query" }, () => (
            <>
              {card && (
                <Flex direction="column" flex={1} mih={0}>
                  <OverviewVisualization card={card} />
                </Flex>
              )}
              <TableDefaultsNote
                filterName={defaultFilterName}
                segmentName={defaultSegmentName}
              />
            </>
          ))
          .with(undefined, () => null)
          .exhaustive()}
      </Flex>
      <Stack flex="0 0 360px" className={S.descriptionSection} mah={700}>
        <DescriptionSection table={table} />
      </Stack>
    </Flex>
  );
}

type TableDefaultsNoteProps = {
  filterName: string | null;
  segmentName: string | null;
};

function TableDefaultsNote({
  filterName,
  segmentName,
}: TableDefaultsNoteProps) {
  if (segmentName != null && filterName != null) {
    return (
      <Text size="sm" c="text-secondary">
        {c("{0} is a segment name and {1} is a filter description")
          .t`Showing rows in ${segmentName} where ${filterName}, the defaults for this table.`}
      </Text>
    );
  }
  if (filterName != null) {
    return <DefaultFilterNote filterName={filterName} />;
  }
  if (segmentName != null) {
    return (
      <Text size="sm" c="text-secondary">
        {c("{0} is a segment name")
          .t`Showing rows in ${segmentName}, the default segment for this table.`}
      </Text>
    );
  }
  return null;
}

function getDefaultSegmentName(query: Lib.Query): string | null {
  const defaultSegment = Lib.filters(query, 0).find((filter) =>
    Lib.isSegmentFilter(query, 0, filter),
  );
  return defaultSegment
    ? Lib.displayInfo(query, 0, defaultSegment).displayName
    : null;
}

function getOverviewQuery(
  table: Table,
  metadataProvider: Lib.MetadataProvider,
): TableQueryWithRequiredFilter | undefined {
  const tableMetadata = Lib.tableOrCardMetadata(metadataProvider, table.id);
  if (tableMetadata == null) {
    return undefined;
  }

  const query = Lib.queryFromTableOrCardMetadata(
    metadataProvider,
    tableMetadata,
  );
  return withNewQueryDefaults(query);
}
