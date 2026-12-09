# src/components/ui

- Table loading, error and empty states and row menus come only from table-states.tsx (TableSkeleton, TableSkeletonRows, CardListSkeleton, TableError, TableErrorRow, TableEmptyRow, RefreshMask, RowActionsMenu) — one set keeps row heights and wording identical, so no table uses a bare spinner or "Loading…" text.
- Record tables become phone cards with the `table-stack` class on <Table> plus `data-label` on cells (CSS in index.css); tables people compare across rows stay tables and scroll inside their own box — one mechanism, no duplicate card markup to keep in step.
- One react-remove-scroll (package.json overrides): two copies stop touch scroll in dropdowns inside dialogs.
