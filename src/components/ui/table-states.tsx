import * as React from "react"
import { AlertCircle, Loader2, MoreHorizontal, RotateCw } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

/**
 * Shared waiting, failing and empty states for every data table.
 * Rules: mem://design/table-and-loading-standards and the table-fixes / loading-states skills.
 */

const BAR_WIDTHS = ["w-3/4", "w-1/2", "w-2/3", "w-5/6", "w-1/3"]

/** Placeholder rows for inside an existing <TableBody>; same height as real rows so nothing moves. */
export function TableSkeletonRows({
  columns,
  rows = 8,
  lines = 1,
}: {
  columns: number
  rows?: number
  /** 2 when the real rows carry a second, quieter line (merged identity cells). */
  lines?: 1 | 2
}) {
  return (
    <>
      {Array.from({ length: rows }).map((_, r) => (
        <TableRow key={r} aria-hidden className="hover:bg-transparent">
          {Array.from({ length: columns }).map((_, c) => (
            <TableCell key={c}>
              <Skeleton className={cn("h-4", BAR_WIDTHS[(r + c) % BAR_WIDTHS.length])} />
              {lines === 2 && c === 0 && <Skeleton className="mt-1.5 h-3 w-1/2" />}
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  )
}

/** A whole placeholder table, for a table that only mounts once its data has arrived. */
export function TableSkeleton({
  columns,
  rows = 8,
  lines = 1,
  headers,
  label = "Loading",
  className,
}: {
  /** Needed only when `headers` is not given. */
  columns?: number
  rows?: number
  lines?: 1 | 2
  /** Real column titles, so the header does not change when the data lands. */
  headers?: string[]
  label?: string
  className?: string
}) {
  const count = headers?.length ?? columns ?? 4
  return (
    <div role="status" aria-busy="true" aria-label={label} className={className}>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {Array.from({ length: count }).map((_, c) => (
              <TableHead key={c}>{headers ? headers[c] : <Skeleton className="h-3 w-16" />}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableSkeletonRows columns={count} rows={rows} lines={lines} />
        </TableBody>
      </Table>
      <span className="sr-only">{label}…</span>
    </div>
  )
}

/** Placeholder for a stacked card list on phones. */
export function CardListSkeleton({ rows = 6, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <ul role="status" aria-busy="true" aria-label={label} className="divide-y">
      {Array.from({ length: rows }).map((_, r) => (
        <li key={r} aria-hidden className="space-y-2 py-3">
          <Skeleton className={cn("h-4", BAR_WIDTHS[r % BAR_WIDTHS.length])} />
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-3 w-1/3" />
        </li>
      ))}
    </ul>
  )
}

/** A failure kept inside the part that failed: says what did not load and offers Retry. Never an empty state. */
export function TableError({
  message = "This didn't load.",
  onRetry,
  retrying,
  className,
}: {
  message?: React.ReactNode
  onRetry?: () => void
  retrying?: boolean
  className?: string
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex min-h-40 flex-col items-center justify-center gap-3 rounded-md bg-muted/50 px-4 py-8 text-center",
        className
      )}
    >
      <AlertCircle className="h-5 w-5 text-destructive" aria-hidden />
      <p className="text-sm text-muted-foreground">{message}</p>
      {onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry} disabled={retrying}>
          {retrying ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCw className="mr-2 h-4 w-4" />}
          {retrying ? "Retrying…" : "Retry"}
        </Button>
      )}
    </div>
  )
}

/** The same failure message as a row, when other rows did load and should stay visible. */
export function TableErrorRow({
  colSpan,
  ...props
}: { colSpan: number } & React.ComponentProps<typeof TableError>) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={colSpan} className="p-2">
        <TableError {...props} className={cn("min-h-24 py-5", props.className)} />
      </TableCell>
    </TableRow>
  )
}

/** Empty result that says why it is empty. Only for a successful load with no rows. */
export function TableEmptyRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={colSpan} className="py-8 text-center text-sm text-muted-foreground">
        {children}
      </TableCell>
    </TableRow>
  )
}

/** Quiet refresh: keeps what is on screen and dims it while newer data is fetched. */
export function RefreshMask({
  active,
  children,
  className,
}: {
  active?: boolean
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      aria-busy={active || undefined}
      className={cn("relative transition-opacity duration-200", active && "pointer-events-none opacity-60", className)}
    >
      {children}
    </div>
  )
}

export type RowAction = {
  label: string
  onSelect: () => void
  icon?: React.ComponentType<{ className?: string }>
  /** Rare, destructive action: listed last, confirmed elsewhere by naming the record. */
  destructive?: boolean
  disabled?: boolean
}

/** End-of-row menu for rare actions. `recordName` goes into the accessible name ("Actions for Kwame Asante"). */
export function RowActionsMenu({ recordName, actions }: { recordName: string; actions: RowAction[] }) {
  const normal = actions.filter((a) => !a.destructive)
  const destructive = actions.filter((a) => a.destructive)
  const item = (a: RowAction) => (
    <DropdownMenuItem
      key={a.label}
      disabled={a.disabled}
      onSelect={a.onSelect}
      className={cn(a.destructive && "text-destructive focus:text-destructive")}
    >
      {a.icon && <a.icon className="mr-2 h-4 w-4" />}
      {a.label}
    </DropdownMenuItem>
  )
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          aria-label={`Actions for ${recordName}`}
          onClick={(e) => e.stopPropagation()}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        {normal.map(item)}
        {normal.length > 0 && destructive.length > 0 && <DropdownMenuSeparator />}
        {destructive.map(item)}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
