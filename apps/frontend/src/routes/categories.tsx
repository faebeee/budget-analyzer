import { createFileRoute } from "@tanstack/react-router";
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
import { Button } from "#/components/ui/button";
import {
	useCategories,
	useCreateCategory,
	useDeleteCategory,
	useUpdateCategory,
} from "#/hooks/use-categories";
import { ApiError } from "#/lib/api-client";
import { formatCurrency } from "#/lib/format";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/categories")({
	component: CategoriesPage,
});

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
					{info.getValue() as string}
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
					{info.getValue() === CategoryType.Income
						? m.category_type_income()
						: m.category_type_expense()}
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
		<div className="mx-auto max-w-4xl p-8">
			<div className="flex items-start justify-between gap-4">
				<div>
					<h1 className="text-2xl font-semibold">{m.categories_title()}</h1>
					<p className="mt-1 text-sm text-muted-foreground">
						{m.categories_subtitle()}
					</p>
				</div>
				<Button onClick={openCreateDialog}>
					<Plus />
					{m.categories_add()}
				</Button>
			</div>

			{categories && categories.length > 0 && (
				<CategoriesStatsCard
					title={m.categories_summary_title()}
					description={m.categories_summary_subtitle()}
					income={totals.income}
					expense={totals.expense}
					net={totals.income - totals.expense}
				/>
			)}

			<div className="mt-8 rounded-md border">
				{isLoading ? (
					<p className="p-6 text-center text-muted-foreground">
						{m.categories_loading()}
					</p>
				) : isError ? (
					<p className="p-6 text-center text-destructive">
						{m.categories_error()}
					</p>
				) : table.getRowModel().rows.length > 0 ? (
					<DataTable table={table} />
				) : (
					<p className="p-6 text-center text-muted-foreground">
						{m.categories_empty()}
					</p>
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
		</div>
	);
}
