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

interface DeleteTransactionDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	transactionDescription: string;
	onConfirm: () => Promise<void> | void;
	isDeleting?: boolean;
}

export function DeleteTransactionDialog({
	open,
	onOpenChange,
	transactionDescription,
	onConfirm,
	isDeleting,
}: DeleteTransactionDialogProps) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{m.transaction_delete_title()}</DialogTitle>
					<DialogDescription>
						{m.transaction_delete_confirm({ name: transactionDescription })}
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
