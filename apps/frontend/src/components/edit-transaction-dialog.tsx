import { useState } from "react";
import { toast } from "sonner";
import type { Transaction } from "#/api/transactions";
import {
	TransactionFormDialog,
	type TransactionFormValues,
} from "#/components/transaction-form-dialog";
import { useUpdateTransaction } from "#/hooks/use-transactions";
import { ApiError } from "#/lib/api-client";
import { m } from "#/paraglide/messages";

/** The edit form for `transaction`, open while there is one. */
export function EditTransactionDialog({
	transaction,
	onClose,
}: {
	transaction: Transaction | null;
	onClose: () => void;
}) {
	const updateTransaction = useUpdateTransaction();
	// Kept while the dialog animates out, so its content doesn't change.
	const [shown, setShown] = useState(transaction);
	if (transaction && transaction !== shown) setShown(transaction);

	const handleSubmit = async (values: TransactionFormValues) => {
		if (!transaction) return;
		try {
			await updateTransaction.mutateAsync({
				id: transaction.id,
				input: values,
			});
			toast.success(m.transaction_updated());
			onClose();
		} catch (error) {
			toast.error(error instanceof ApiError ? error.message : String(error));
		}
	};

	return (
		<TransactionFormDialog
			open={transaction !== null}
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
			transaction={shown}
			onSubmit={handleSubmit}
			isSubmitting={updateTransaction.isPending}
		/>
	);
}
