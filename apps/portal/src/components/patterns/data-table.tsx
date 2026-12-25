import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/patterns/empty-state";
import { cn } from "@/lib/utils";

export type DataTableColumn<T> = {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  className?: string;
};

type DataTableProps<T> = {
  columns: DataTableColumn<T>[];
  data: T[];
  /**
   * The page a row opens. The first column is the link, so its cell can't hold
   * a control; the other cells repeat it for the pointer alone, under theirs.
   * Each link fills its own cell: Safari before 2026 doesn't position a tr, so
   * one stretched over the row would cover every row.
   */
  rowHref?: (row: T) => string;
  filters?: React.ReactNode;
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
};

/** Holds a link that fills it, with its own controls above that link. */
const CELL_OF_A_LINKED_ROW = "relative [&_:is(a:not([aria-hidden],[data-row-link]),button)]:relative [&_:is(a:not([aria-hidden],[data-row-link]),button)]:z-10";

export function DataTable<T>({
  columns,
  data,
  rowHref,
  filters,
  loading = false,
  emptyTitle = "Nothing here yet",
  emptyDescription,
  emptyAction,
}: DataTableProps<T>) {
  return (
    <div className="space-y-4">
      {filters ? <div>{filters}</div> : null}
      <div className="rounded-lg border bg-card shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((column) => (
                <TableHead key={column.key} className={column.className}>
                  {column.header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="py-8 text-center text-sm text-muted-foreground">
                  Loading...
                </TableCell>
              </TableRow>
            ) : data.length ? (
              data.map((row, index) => (
                <TableRow key={index} className={rowHref && "outline-ring -outline-offset-2 has-[[data-row-link]:focus-visible]:outline-2"}>
                  {columns.map((column, at) => (
                    <TableCell key={column.key} className={cn(rowHref && CELL_OF_A_LINKED_ROW, column.className)}>
                      {!rowHref ? (
                        column.cell(row)
                      ) : at === 0 ? (
                        <Link data-row-link href={rowHref(row)} className="font-medium outline-none after:absolute after:inset-0">
                          {column.cell(row)}
                        </Link>
                      ) : (
                        <>
                          <Link href={rowHref(row)} prefetch={false} tabIndex={-1} aria-hidden className="absolute inset-0" />
                          {column.cell(row)}
                        </>
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="p-6">
                  <EmptyState
                    title={emptyTitle}
                    description={emptyDescription}
                    action={emptyAction}
                  />
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
