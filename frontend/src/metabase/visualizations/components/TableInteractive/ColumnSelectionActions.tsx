import { useEffect, useState } from "react";
import { t } from "ttag";

import {
  ActionIcon,
  Box,
  Button,
  Group,
  Icon,
  Paper,
  Portal,
  Text,
} from "metabase/ui";

export interface ColumnSelectionActionsProps {
  label: string;
  countLabel: string;
  onCopy: () => Promise<void> | void;
  onExport: () => void;
  onClear: () => void;
}

export const ColumnSelectionActions = ({
  label,
  countLabel,
  onCopy,
  onExport,
  onClear,
}: ColumnSelectionActionsProps) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [label, countLabel]);

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const handleCopyClick = async () => {
    await onCopy();
    setCopied(true);
  };

  return (
    <Portal>
      <Paper
        data-column-selection-actions=""
        data-testid="column-selection-actions"
        shadow="xl"
        radius="xl"
        withBorder
        px="md"
        py="xs"
        style={{
          position: "fixed",
          bottom: 24,
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 400,
          backdropFilter: "blur(8px)",
        }}
      >
        <Group gap="sm" wrap="nowrap">
          <Group gap={6} wrap="nowrap">
            <Box
              w={8}
              h={8}
              style={{
                borderRadius: "999px",
                backgroundColor: "var(--mb-color-core-brand)",
                flexShrink: 0,
              }}
            />
            <Text size="xs" fw={600} maw={180} truncate>
              {label}
            </Text>
            <Text size="xs" c="text-secondary" style={{ whiteSpace: "nowrap" }}>
              {countLabel}
            </Text>
          </Group>

          <Box
            w={1}
            h={18}
            style={{
              backgroundColor: "var(--mb-color-border-neutral-subtle)",
              flexShrink: 0,
            }}
          />

          <Group gap="xs" wrap="nowrap">
            <Button
              size="xs"
              radius="xl"
              variant={copied ? "filled" : "light"}
              color={copied ? "success" : undefined}
              leftSection={
                <Icon name={copied ? "check" : "copy"} size={14} aria-hidden />
              }
              onClick={handleCopyClick}
            >
              {copied ? t`Copied` : t`Copy`}
            </Button>
            <Button
              size="xs"
              radius="xl"
              variant="filled"
              leftSection={<Icon name="download" size={14} aria-hidden />}
              onClick={onExport}
            >
              {t`Export`}
            </Button>
            <ActionIcon
              size="sm"
              radius="xl"
              variant="subtle"
              color="text-secondary"
              aria-label={t`Clear column selection`}
              onClick={onClear}
            >
              <Icon name="close" size={14} aria-hidden />
            </ActionIcon>
          </Group>
        </Group>
      </Paper>
    </Portal>
  );
};
