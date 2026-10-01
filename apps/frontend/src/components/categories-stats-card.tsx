import type { ReactNode } from "react";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import { formatCurrency } from "#/lib/format";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

interface CategoriesStatsCardProps {
	title: ReactNode;
	description: ReactNode;
	income: number;
	expense: number;
	net: number;
}

export function CategoriesStatsCard({
	title,
	description,
	income,
	expense,
	net,
}: CategoriesStatsCardProps) {
	return (
		<Card className="mt-8">
			<CardHeader>
				<CardTitle>{title}</CardTitle>
				<CardDescription>{description}</CardDescription>
			</CardHeader>
			<CardContent>
				<div className="grid grid-cols-3 gap-4">
					<div>
						<p className="text-sm text-muted-foreground">
							{m.category_type_income()}
						</p>
						<p className="mt-1 text-2xl font-semibold">
							{formatCurrency(income)}
						</p>
					</div>
					<div>
						<p className="text-sm text-muted-foreground">
							{m.category_type_expense()}
						</p>
						<p className="mt-1 text-2xl font-semibold">
							{formatCurrency(expense)}
						</p>
					</div>
					<div>
						<p className="text-sm text-muted-foreground">
							{m.categories_stats_net()}
						</p>
						<p
							className={cn(
								"mt-1 text-2xl font-semibold",
								net >= 0 ? "text-emerald-600" : "text-destructive",
							)}
						>
							{formatCurrency(net)}
						</p>
					</div>
				</div>
			</CardContent>
		</Card>
	);
}
