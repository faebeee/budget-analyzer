import { createFileRoute, Link } from "@tanstack/react-router";
import { useTable } from "@tanstack/react-table";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { type Category, CategoryType } from "#/api/categories";
import { CategoriesStatsCard } from "#/components/categories-stats-card";
import {
	CategoryFormDialog,
	type CategoryFormValues,
} from "#/components/category-form-dialog";
import {
	DataTable,
	DataTableCell,
	type DataTableColumnDef,
	DataTableHead,
	dataTableFeatures,
} from "#/components/data-table";
import { DeleteCategoryDialog } from "#/components/delete-category-dialog";
import { Notice, Page, PageHeader } from "#/components/page";
import { Button } from "#/components/ui/button";
import {
	useCategories,
	useCreateCategory,
	useDeleteCategory,
	useUpdateCategory,
} from "#/hooks/use-categories";
import { ApiError } from "#/lib/api-client";
import { formatCurrency } from "#/lib/format";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/categories")({
	component: CategoriesPage,
});

function CategoryTypeTag({ type }: { type: CategoryType }) {
	const income = type === CategoryType.Income;
	return (
		<span
			className={cn(
				"inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
				income ? "bg-income/10 text-income" : "bg-expense/10 text-expense",
			)}
		>
			<span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
			{income ? m.category_type_income() : m.category_type_expense()}
		</span>
	);
}

function createColumns(
	openEditDialog: (category: Category) => void,
	setDeletingCategory: (category: Category) => void,
): DataTableColumnDef<Category, unknown>[] {
	return [
		{
			accessorKey: "name",
			header: () => (
				<DataTableHead style={{ width: 240 }}>
					{m.category_name()}
				</DataTableHead>
			),
			size: 240,
			minSize: 120,
			cell: (info) => (
				<DataTableCell
					className="font-medium"
					style={{ width: info.column.getSize() }}
				>
					<Link
						to="/category/$categoryId"
						params={{ categoryId: String(info.row.original.id) }}
						className="hover:underline"
					>
						{info.getValue() as string}
					</Link>
					{info.row.original.description && (
						<p className="mt-0.5 text-xs font-normal whitespace-pre-line text-muted-foreground">
							{info.row.original.description}
						</p>
					)}
				</DataTableCell>
			),
		},
		{
			accessorKey: "type",
			header: () => (
				<DataTableHead style={{ width: 120 }}>
					{m.category_type()}
				</DataTableHead>
			),
			size: 120,
			minSize: 100,
			maxSize: 180,
			cell: (info) => (
				<DataTableCell style={{ width: info.column.getSize() }}>
					<CategoryTypeTag type={info.getValue() as CategoryType} />
				</DataTableCell>
			),
		},
		{
			accessorKey: "monthlyLimit",
			header: () => (
				<DataTableHead className="text-right" style={{ width: 160 }}>
					{m.category_monthly_limit()}
				</DataTableHead>
			),
			size: 160,
			minSize: 120,
			maxSize: 220,
			cell: (info) => (
				<DataTableCell
					className="text-right"
					style={{ width: info.column.getSize() }}
				>
					{formatCurrency(info.getValue() as number)}
				</DataTableCell>
			),
		},
		{
			id: "actions",
			header: () => (
				<DataTableHead className="text-right" style={{ width: 100 }}>
					{m.category_actions()}
				</DataTableHead>
			),
			size: 100,
			minSize: 80,
			maxSize: 150,
			cell: ({ row }) => {
				const category = row.original as Category;
				return (
					<DataTableCell
						className="text-right"
						style={{ width: row.getAllCells()[3].column.getSize() }}
					>
						<div className="flex justify-end gap-1">
							<Button
								variant="ghost"
								size="icon"
								aria-label={m.category_edit()}
								onClick={() => openEditDialog(category)}
							>
								<Pencil className="size-4" />
							</Button>
							<Button
								variant="ghost"
								size="icon"
								aria-label={m.category_delete()}
								onClick={() => setDeletingCategory(category)}
							>
								<Trash2 className="size-4" />
							</Button>
						</div>
					</DataTableCell>
				);
			},
		},
	];
}

function CategoriesPage() {
	const { data: categories, isLoading, isError } = useCategories();
	const createCategory = useCreateCategory();
	const updateCategory = useUpdateCategory();
	const deleteCategory = useDeleteCategory();

	const [formOpen, setFormOpen] = useState(false);
	const [editingCategory, setEditingCategory] = useState<Category | null>(null);
	const [deletingCategory, setDeletingCategory] = useState<Category | null>(
		null,
	);

	const openCreateDialog = () => {
		setEditingCategory(null);
		setFormOpen(true);
	};

	const openEditDialog = useCallback((category: Category) => {
		setEditingCategory(category);
		setFormOpen(true);
	}, []);

	const handleSubmit = async (values: CategoryFormValues) => {
		try {
			if (editingCategory) {
				await updateCategory.mutateAsync({
					id: editingCategory.id,
					input: values,
				});
				toast.success(m.category_updated());
			} else {
				await createCategory.mutateAsync(values);
				toast.success(m.category_created());
			}
			setFormOpen(false);
		} catch (error) {
			toast.error(error instanceof ApiError ? error.message : String(error));
		}
	};

	const handleDelete = async () => {
		if (!deletingCategory) return;
		try {
			await deleteCategory.mutateAsync(deletingCategory.id);
			toast.success(m.category_deleted());
			setDeletingCategory(null);
		} catch (error) {
			toast.error(error instanceof ApiError ? error.message : String(error));
		}
	};

	const isSubmitting = createCategory.isPending || updateCategory.isPending;

	const columns = useMemo(
		() => createColumns(openEditDialog, setDeletingCategory),
		[openEditDialog],
	);

	const table = useTable({
		features: dataTableFeatures,
		data: categories ?? [],
		columns,
	});

	const totals = useMemo(
		() =>
			(categories ?? []).reduce(
				(acc, category) => {
					const amount = Math.abs(category.monthlyLimit);
					if (category.type === CategoryType.Income) {
						acc.income += amount;
					} else {
						acc.expense += amount;
					}
					return acc;
				},
				{ expense: 0, income: 0 },
			),
		[categories],
	);

	return (
		<Page>
			<PageHeader
				title={m.categories_title()}
				description={m.categories_subtitle()}
				actions={
					<Button onClick={openCreateDialog} className="rounded-full">
						<Plus />
						{m.categories_add()}
					</Button>
				}
			/>

			{categories && categories.length > 0 && (
				<CategoriesStatsCard
					title={m.categories_summary_title()}
					description={m.categories_summary_subtitle()}
					income={totals.income}
					expense={totals.expense}
					net={totals.income - totals.expense}
				/>
			)}

			<div className="mt-10">
				{isLoading ? (
					<Notice>{m.categories_loading()}</Notice>
				) : isError ? (
					<Notice tone="error">{m.categories_error()}</Notice>
				) : table.getRowModel().rows.length > 0 ? (
					<div className="overflow-hidden rounded-2xl border bg-card">
						<DataTable table={table} />
					</div>
				) : (
					<Notice>{m.categories_empty()}</Notice>
				)}
			</div>

			<CategoryFormDialog
				open={formOpen}
				onOpenChange={setFormOpen}
				category={editingCategory}
				onSubmit={handleSubmit}
				isSubmitting={isSubmitting}
			/>

			<DeleteCategoryDialog
				open={Boolean(deletingCategory)}
				onOpenChange={(open) => {
					if (!open) setDeletingCategory(null);
				}}
				categoryName={deletingCategory?.name ?? ""}
				onConfirm={handleDelete}
				isDeleting={deleteCategory.isPending}
			/>
		</Page>
	);
}
