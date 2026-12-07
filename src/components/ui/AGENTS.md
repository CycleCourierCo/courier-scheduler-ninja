# src/components/ui

- Table loading, error and empty states and row menus come only from table-states.tsx (TableSkeleton, TableSkeletonRows, CardListSkeleton, TableError, TableErrorRow, TableEmptyRow, RefreshMask, RowActionsMenu) — one set keeps row heights and wording identical, so no table uses a bare spinner or "Loading…" text.
