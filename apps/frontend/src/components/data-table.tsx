"use client";

import {
	type ColumnDef,
	columnSizingFeature,
	coreFeatures,
	createCoreRowModel,
	flexRender,
	type RowData,
	type Table as TanStackTable,
	tableFeatures,
	useTable,
} from "@tanstack/react-table";
import type * as React from "react";
import { Fragment } from "react";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "#/components/ui/table";
import { cn } from "#/lib/utils";

export const dataTableFeatures = tableFeatures({
	...coreFeatures,
	coreRowModel: createCoreRowModel(),
	columnSizingFeature,
});

export type DataTableColumnDef<
	TData extends RowData,
	TValue = unknown,
> = ColumnDef<typeof dataTableFeatures, TData, TValue>;

interface DataTableProps<TData extends RowData> {
	table?: TanStackTable<typeof dataTableFeatures, TData>;
	data?: TData[];
	columns?: DataTableColumnDef<TData, unknown>[];
	className?: string;
	onRowClick?: (row: TData) => void;
	/** Extra classes for a body row, e.g. to highlight rows needing attention. */
	rowClassName?: (row: TData) => string | undefined;
}

export function DataTable<TData extends RowData>({
	table: tableProp,
	data,
	columns,
	className,
	onRowClick,
	rowClassName,
}: DataTableProps<TData>) {
	const tableFromProps = useTable({
		features: dataTableFeatures,
		data: data ?? [],
		columns: columns ?? [],
	});

	const table = tableProp ?? tableFromProps;

	return (
		<Table className={cn("w-full table-fixed", className)}>
			<TableHeader>
				{table.getHeaderGroups().map((headerGroup) => (
					<TableRow key={headerGroup.id}>
						{headerGroup.headers.map((header) => (
							<Fragment key={header.id}>
								{header.isPlaceholder
									? null
									: flexRender(
											header.column.columnDef.header,
											header.getContext(),
										)}
							</Fragment>
						))}
					</TableRow>
				))}
			</TableHeader>
			<TableBody>
				{table.getRowModel().rows.map((row) => (
					<TableRow
						key={row.id}
						className={cn(
							onRowClick && "cursor-pointer hover:bg-muted/50",
							rowClassName?.(row.original as TData),
						)}
						onClick={
							onRowClick ? () => onRowClick(row.original as TData) : undefined
						}
					>
						{row.getAllCells().map((cell) => (
							<Fragment key={cell.id}>
								{flexRender(cell.column.columnDef.cell, cell.getContext())}
							</Fragment>
						))}
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}

export function DataTableHead({
	className,
	style,
	...props
}: React.ComponentProps<"th">) {
	return (
		<TableHead
			className={cn("overflow-hidden text-ellipsis", className)}
			style={style}
			{...props}
		/>
	);
}

export function DataTableCell({
	className,
	style,
	...props
}: React.ComponentProps<"td">) {
	return (
		<TableCell
			className={cn("whitespace-normal [overflow-wrap:anywhere]", className)}
			style={style}
			{...props}
		/>
	);
}
