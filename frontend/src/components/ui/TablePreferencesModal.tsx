"use client";

import { useCallback, useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "./Button";
import { Modal } from "./Modal";
import type { TableDensity } from "./Table";

export interface TableColumnPreferenceOption {
  key: string;
  label: string;
  alwaysVisible?: boolean;
}

export interface TablePreferencesValue {
  pageSize: number;
  density: TableDensity;
  wrapLines: boolean;
  visibleColumns: readonly string[];
}

export interface TablePreferencesModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  resourceLabel: string;
  pageSizeOptions?: readonly number[];
  columnOptions: readonly TableColumnPreferenceOption[];
  value: TablePreferencesValue;
  defaultValue?: TablePreferencesValue;
  onConfirm: (next: TablePreferencesValue) => void;
}

const DEFAULT_PAGE_SIZES = [10, 20, 50, 100] as const;

export function usePersistedTablePreferences(
  storageKey: string,
  defaults: TablePreferencesValue,
  allowedColumnKeys: readonly string[],
  allowedPageSizes: readonly number[] = DEFAULT_PAGE_SIZES
): {
  preferences: TablePreferencesValue;
  setPreferences: (next: TablePreferencesValue) => void;
  resetPreferences: () => void;
} {
  const [preferences, setPreferencesState] = useState<TablePreferencesValue>(
    () => {
      if (typeof window === "undefined") {
        return defaults;
      }
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (!raw) {
          return defaults;
        }
        const parsed = JSON.parse(raw) as Partial<TablePreferencesValue>;
        const pageSize =
          typeof parsed.pageSize === "number" &&
          allowedPageSizes.includes(parsed.pageSize)
            ? parsed.pageSize
            : defaults.pageSize;
        const density: TableDensity =
          parsed.density === "compact" || parsed.density === "comfortable"
            ? parsed.density
            : defaults.density;
        const wrapLines =
          typeof parsed.wrapLines === "boolean"
            ? parsed.wrapLines
            : defaults.wrapLines;
        const allowedSet = new Set(allowedColumnKeys);
        const visibleColumns = Array.isArray(parsed.visibleColumns)
          ? parsed.visibleColumns.filter(
              (col): col is string =>
                typeof col === "string" && allowedSet.has(col)
            )
          : [...defaults.visibleColumns];
        return {
          pageSize,
          density,
          wrapLines,
          visibleColumns:
            visibleColumns.length > 0
              ? visibleColumns
              : [...defaults.visibleColumns],
        };
      } catch {
        return defaults;
      }
    }
  );

  const setPreferences = useCallback(
    (next: TablePreferencesValue) => {
      setPreferencesState(next);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota or private-mode errors
      }
    },
    [storageKey]
  );

  const resetPreferences = useCallback(() => {
    setPreferencesState(defaults);
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
  }, [defaults, storageKey]);

  return { preferences, setPreferences, resetPreferences };
}

export function TablePreferencesModal({
  isOpen,
  onClose,
  title = "Preferences",
  resourceLabel,
  pageSizeOptions = DEFAULT_PAGE_SIZES,
  columnOptions,
  value,
  defaultValue,
  onConfirm,
}: TablePreferencesModalProps) {
  const [draftPageSize, setDraftPageSize] = useState(value.pageSize);
  const [draftDensity, setDraftDensity] = useState<TableDensity>(value.density);
  const [draftWrapLines, setDraftWrapLines] = useState(value.wrapLines);
  const [draftVisibleColumns, setDraftVisibleColumns] = useState<string[]>([
    ...value.visibleColumns,
  ]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setDraftPageSize(value.pageSize);
    setDraftDensity(value.density);
    setDraftWrapLines(value.wrapLines);
    setDraftVisibleColumns([...value.visibleColumns]);
  }, [isOpen, value]);

  const toggleColumn = (key: string) => {
    setDraftVisibleColumns((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const isAtDefault = defaultValue
    ? draftPageSize === defaultValue.pageSize &&
      draftDensity === defaultValue.density &&
      draftWrapLines === defaultValue.wrapLines &&
      draftVisibleColumns.length === defaultValue.visibleColumns.length &&
      defaultValue.visibleColumns.every((col) =>
        draftVisibleColumns.includes(col)
      )
    : false;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="md"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            {defaultValue ? (
              <Button
                type="button"
                variant="link"
                size="sm"
                leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                disabled={isAtDefault}
                onClick={() => {
                  onConfirm({
                    pageSize: defaultValue.pageSize,
                    density: defaultValue.density,
                    wrapLines: defaultValue.wrapLines,
                    visibleColumns: [...defaultValue.visibleColumns],
                  });
                  onClose();
                }}
              >
                Reset to defaults
              </Button>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="link" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                onConfirm({
                  pageSize: draftPageSize,
                  density: draftDensity,
                  wrapLines: draftWrapLines,
                  visibleColumns: draftVisibleColumns,
                });
                onClose();
              }}
            >
              Confirm
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        {/* Left column: Page size, Wrap lines, Density */}
        <div className="space-y-5">
          <fieldset>
            <legend className="text-[13px] font-bold text-[#16191f]">
              Page size
            </legend>
            <div className="mt-2 space-y-1.5">
              {pageSizeOptions.map((size) => (
                <label
                  key={size}
                  className="flex cursor-pointer items-center gap-2 text-[13px] text-[#16191f]"
                >
                  <input
                    type="radio"
                    name="table-pref-page-size"
                    value={size}
                    checked={draftPageSize === size}
                    onChange={() => setDraftPageSize(size)}
                    className="h-3.5 w-3.5 accent-[#0972d3]"
                  />
                  <span>
                    {size} {resourceLabel}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="border-t border-[#eaeded] pt-4">
            <fieldset>
              <legend className="text-[13px] font-bold text-[#16191f]">
                Content density
              </legend>
              <div className="mt-2 space-y-1.5">
                <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#16191f]">
                  <input
                    type="radio"
                    name="table-pref-density"
                    value="comfortable"
                    checked={draftDensity === "comfortable"}
                    onChange={() => setDraftDensity("comfortable")}
                    className="h-3.5 w-3.5 accent-[#0972d3]"
                  />
                  <span>Comfortable</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#16191f]">
                  <input
                    type="radio"
                    name="table-pref-density"
                    value="compact"
                    checked={draftDensity === "compact"}
                    onChange={() => setDraftDensity("compact")}
                    className="h-3.5 w-3.5 accent-[#0972d3]"
                  />
                  <span>Compact</span>
                </label>
              </div>
            </fieldset>
          </div>

          <div className="border-t border-[#eaeded] pt-4">
            <p className="text-[13px] font-bold text-[#16191f]">Wrap lines</p>
            <label className="mt-2 flex cursor-pointer items-start gap-2 text-[13px] text-[#16191f]">
              <input
                type="checkbox"
                checked={draftWrapLines}
                onChange={(e) => setDraftWrapLines(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-[#0972d3]"
              />
              <span>
                Select to see all the text and wrap the lines across table rows
              </span>
            </label>
          </div>
        </div>

        {/* Right column: Visible columns */}
        <fieldset className="border-t border-[#eaeded] pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
          <legend className="text-[13px] font-bold text-[#16191f]">
            Select visible columns
          </legend>
          <p className="mt-0.5 text-[12px] text-[#545b64]">
            Customize which columns are displayed in the table.
          </p>
          <div className="mt-3 space-y-2">
            {columnOptions.map((col) => {
              const checked =
                col.alwaysVisible || draftVisibleColumns.includes(col.key);
              return (
                <label
                  key={col.key}
                  className={`flex items-center gap-2 text-[13px] ${
                    col.alwaysVisible
                      ? "cursor-not-allowed text-[#545b64]"
                      : "cursor-pointer text-[#16191f]"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={col.alwaysVisible}
                    onChange={() => toggleColumn(col.key)}
                    className="h-3.5 w-3.5 accent-[#0972d3] disabled:opacity-60"
                  />
                  <span>{col.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </div>
    </Modal>
  );
}
