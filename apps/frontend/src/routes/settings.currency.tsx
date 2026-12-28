import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "#/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { useSettings, useUpdateSettings } from "#/hooks/use-settings";
import { toastError } from "#/lib/error-toast";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/settings/currency")({
	component: CurrencyPage,
});

function CurrencyPage() {
	const { data: settings } = useSettings();
	return settings && <CurrencyCard initialCurrency={settings.currency} />;
}

const MAX_CURRENCY_LENGTH = 10;
const CURRENCY_SUGGESTIONS = ["CHF", "EUR", "USD", "GBP", "€", "$", "£"];

function CurrencyCard({ initialCurrency }: { initialCurrency: string }) {
	const updateSettings = useUpdateSettings();
	const inputId = useId();
	const listId = useId();
	const [currency, setCurrency] = useState(initialCurrency);
	const trimmed = currency.trim();
	const preview = trimmed ? `${trimmed} 1234.50` : "1234.50";

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		try {
			await updateSettings.mutateAsync({ currency: trimmed });
			toast.success(m.app_settings_saved());
		} catch (error) {
			toastError(error);
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>{m.app_settings_currency_title()}</CardTitle>
				<CardDescription>{m.app_settings_currency_subtitle()}</CardDescription>
			</CardHeader>
			<CardContent>
				<form onSubmit={submit} className="space-y-4">
					<div className="grid max-w-xs gap-2">
						<Label htmlFor={inputId}>{m.app_settings_currency_label()}</Label>
						<Input
							id={inputId}
							list={listId}
							value={currency}
							maxLength={MAX_CURRENCY_LENGTH}
							placeholder={m.app_settings_currency_placeholder()}
							autoComplete="off"
							onChange={(event) => setCurrency(event.target.value)}
						/>
						<datalist id={listId}>
							{CURRENCY_SUGGESTIONS.map((suggestion) => (
								<option key={suggestion} value={suggestion} />
							))}
						</datalist>
						<p className="text-xs text-muted-foreground">
							{m.app_settings_currency_preview({ preview })}
						</p>
					</div>
					<div className="flex gap-2">
						<Button
							type="submit"
							disabled={
								updateSettings.isPending || trimmed === initialCurrency.trim()
							}
						>
							{m.category_save()}
						</Button>
						{currency && (
							<Button
								type="button"
								variant="ghost"
								onClick={() => setCurrency("")}
							>
								{m.app_settings_currency_clear()}
							</Button>
						)}
					</div>
				</form>
			</CardContent>
		</Card>
	);
}
