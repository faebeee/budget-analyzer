import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { m } from "#/paraglide/messages";

interface DeleteCategoryDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	categoryName: string;
	onConfirm: () => Promise<void> | void;
	isDeleting?: boolean;
}

export function DeleteCategoryDialog({
	open,
	onOpenChange,
	categoryName,
	onConfirm,
	isDeleting,
}: DeleteCategoryDialogProps) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{m.category_delete_title()}</DialogTitle>
					<DialogDescription>
						{m.category_delete_confirm({ name: categoryName })}
					</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						onClick={() => onOpenChange(false)}
						disabled={isDeleting}
					>
						{m.category_cancel()}
					</Button>
					<Button
						type="button"
						variant="destructive"
						onClick={() => onConfirm()}
						disabled={isDeleting}
					>
						{m.category_delete()}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
