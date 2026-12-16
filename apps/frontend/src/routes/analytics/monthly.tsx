import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import type { MonthlyAnalyticsCategory } from "#/api/analytics";
import { BudgetEnvelopes } from "#/components/budget-envelopes";
import { CategoriesStatsCard } from "#/components/categories-stats-card";
import { CategoryTransactionsSheet } from "#/components/category-transactions-sheet";
import {
	Notice,
	Page,
	PageHeader,
	PeriodBody,
	Section,
} from "#/components/page";
import { PeriodStepper } from "#/components/period-stepper";
import { useMonthlyAnalytics } from "#/hooks/use-analytics";
import { useAvailableMonths } from "#/hooks/use-transactions";
import { currentMonth, formatMonthLabel } from "#/lib/periods";
import { m } from "#/paraglide/messages";

const searchSchema = z.object({
	month: z.string().optional(),
});

export const Route = createFileRoute("/analytics/monthly")({
	component: MonthlyAnalyticsPage,
	validateSearch: searchSchema,
});

function MonthlyAnalyticsPage() {
	const { month: monthParam } = Route.useSearch();
	const navigate = useNavigate();
	const month = monthParam ?? currentMonth();
	const [selectedCategory, setSelectedCategory] =
		useState<MonthlyAnalyticsCategory | null>(null);

	useEffect(() => {
		if (!monthParam) {
			navigate({
				to: "/analytics/monthly",
				search: { month },
				replace: true,
			});
		}
	}, [monthParam, month, navigate]);

	const { data: months } = useAvailableMonths();
	const { data: analytics, isLoading, isError } = useMonthlyAnalytics(month);

	const setMonth = (value: string) => {
		navigate({
			to: "/analytics/monthly",
			search: { month: value },
		});
	};

	const monthOptions = months && months.length > 0 ? months : [month];

	return (
		<Page>
			<PageHeader
				title={m.analytics_title()}
				description={m.analytics_subtitle()}
				actions={
					<PeriodStepper
						value={month}
						options={monthOptions}
						format={formatMonthLabel}
						onChange={setMonth}
						label={m.analytics_month()}
					/>
				}
			/>

			{/* Keyed by month so the bars fill again for every month. */}
			<PeriodBody key={month}>
				{analytics && (
					<CategoriesStatsCard
						title={m.analytics_chart_title()}
						description={m.analytics_chart_subtitle()}
						income={analytics.totals.income}
						expense={analytics.totals.expense}
						net={analytics.totals.net}
					/>
				)}

				<Section
					title={m.envelope_section_spending()}
					description={m.envelope_section_spending_hint()}
				>
					{isLoading ? (
						<Notice>{m.analytics_loading()}</Notice>
					) : isError ? (
						<Notice tone="error">{m.analytics_error()}</Notice>
					) : analytics && analytics.categories.length > 0 ? (
						<BudgetEnvelopes
							categories={analytics.categories}
							onSelect={setSelectedCategory}
						/>
					) : (
						<Notice>{m.analytics_empty()}</Notice>
					)}
				</Section>
			</PeriodBody>

			<CategoryTransactionsSheet
				month={month}
				category={selectedCategory}
				yearlyContributions={analytics?.yearlyContributions ?? []}
				onClose={() => setSelectedCategory(null)}
			/>
		</Page>
	);
}
