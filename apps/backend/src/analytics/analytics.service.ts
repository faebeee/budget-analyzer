import { Injectable } from '@nestjs/common';
import { Between, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { Transaction } from '../transactions/entities/transaction.entity';
import { Category } from '../categories/entities/category.entity';
import {
  currentMonth,
  currentYear,
  monthBounds,
  proratedMonthlyAmount,
  yearBounds,
} from '../common/month.util';
import {
  MonthlyAnalyticsCategoryDto,
  MonthlyAnalyticsResponseDto,
  MonthlyYearlyContributionDto,
} from './dto/monthly-analytics-response.dto';
import {
  YearlyAnalyticsCategoryDto,
  YearlyAnalyticsMonthDto,
  YearlyAnalyticsResponseDto,
} from './dto/yearly-analytics-response.dto';

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactionsRepository: Repository<Transaction>,
    @InjectRepository(Category)
    private readonly categoriesRepository: Repository<Category>,
  ) {}

  async getMonthlyAnalytics(
    month?: string,
  ): Promise<MonthlyAnalyticsResponseDto> {
    const targetMonth = month ?? currentMonth();
    const { start, end } = monthBounds(targetMonth);
    const targetYear = targetMonth.split('-')[0];
    const { start: yearStart, end: yearEnd } = yearBounds(targetYear);

    const categories = await this.categoriesRepository.find({
      order: { name: 'ASC' },
    });

    const transactions = await this.transactionsRepository.find({
      where: { date: Between(start, end), isYearly: false },
      relations: { category: true },
    });

    const yearlyTransactions = await this.transactionsRepository.find({
      where: { date: Between(yearStart, yearEnd), isYearly: true },
      relations: { category: true },
    });

    const spentByCategory = new Map<number, number>();
    let totalIncome = 0;
    let totalExpense = 0;
    let totalNet = 0;

    const applyAmount = (
      amount: number,
      categoryId: number | undefined,
    ): void => {
      totalNet += amount;

      if (categoryId === undefined) {
        return;
      }

      const current = spentByCategory.get(categoryId) ?? 0;
      spentByCategory.set(categoryId, current + amount);

      if (amount >= 0) {
        totalIncome += amount;
      } else {
        totalExpense += Math.abs(amount);
      }
    };

    for (const transaction of transactions) {
      applyAmount(Number(transaction.amount), transaction.category?.id);
    }

    const yearlyContributions: MonthlyYearlyContributionDto[] = [];
    for (const transaction of yearlyTransactions) {
      const originalAmount = Number(transaction.amount);
      const proratedAmount = proratedMonthlyAmount(originalAmount);
      applyAmount(proratedAmount, transaction.category?.id);

      yearlyContributions.push({
        id: transaction.id,
        description: transaction.description,
        categoryId: transaction.category?.id ?? null,
        categoryName: transaction.category?.name ?? null,
        originalAmount,
        originalDate: transaction.date,
        proratedAmount,
      });
    }

    const categoriesAnalytics: MonthlyAnalyticsCategoryDto[] = categories.map(
      (category) => ({
        id: category.id,
        name: category.name,
        type: category.type,
        monthlyLimit: category.monthlyLimit,
        spent: Math.abs(spentByCategory.get(category.id) ?? 0),
      }),
    );

    return {
      month: targetMonth,
      categories: categoriesAnalytics,
      totals: {
        income: totalIncome,
        expense: totalExpense,
        net: totalNet,
      },
      yearlyContributions,
    };
  }

  async getYearlyAnalytics(year?: string): Promise<YearlyAnalyticsResponseDto> {
    const targetYear = year ?? currentYear();
    const { start, end } = yearBounds(targetYear);

    const categories = await this.categoriesRepository.find({
      order: { name: 'ASC' },
    });

    const transactions = await this.transactionsRepository.find({
      where: { date: Between(start, end), isYearly: false },
      relations: { category: true },
    });

    const yearlyTransactions = await this.transactionsRepository.find({
      where: { date: Between(start, end), isYearly: true },
      relations: { category: true },
    });

    const months: YearlyAnalyticsMonthDto[] = Array.from(
      { length: 12 },
      (_, index) => ({
        month: `${targetYear}-${String(index + 1).padStart(2, '0')}`,
        income: 0,
        expense: 0,
        net: 0,
      }),
    );

    const spentByCategoryByMonth = new Map<number, number[]>();

    let totalIncome = 0;
    let totalExpense = 0;
    let totalNet = 0;

    const applyAmount = (
      amount: number,
      monthIndex: number,
      categoryId: number | undefined,
    ): void => {
      const monthEntry = months[monthIndex];
      monthEntry.net += amount;
      totalNet += amount;

      if (categoryId === undefined) {
        return;
      }

      if (amount >= 0) {
        monthEntry.income += amount;
        totalIncome += amount;
      } else {
        monthEntry.expense += Math.abs(amount);
        totalExpense += Math.abs(amount);
      }

      const spentByMonth =
        spentByCategoryByMonth.get(categoryId) ?? new Array(12).fill(0);
      spentByMonth[monthIndex] += amount;
      spentByCategoryByMonth.set(categoryId, spentByMonth);
    };

    for (const transaction of transactions) {
      const amount = Number(transaction.amount);
      const monthIndex = new Date(transaction.date).getMonth();
      applyAmount(amount, monthIndex, transaction.category?.id);
    }

    for (const transaction of yearlyTransactions) {
      const proratedAmount = proratedMonthlyAmount(Number(transaction.amount));
      for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
        applyAmount(proratedAmount, monthIndex, transaction.category?.id);
      }
    }

    const categoriesAnalytics: YearlyAnalyticsCategoryDto[] = categories.map(
      (category) => ({
        id: category.id,
        name: category.name,
        type: category.type,
        monthlyLimit: category.monthlyLimit,
        spentByMonth: (
          spentByCategoryByMonth.get(category.id) ?? new Array(12).fill(0)
        ).map((value) => Math.abs(value)),
      }),
    );

    return {
      year: targetYear,
      months,
      categories: categoriesAnalytics,
      totals: {
        income: totalIncome,
        expense: totalExpense,
        net: totalNet,
      },
    };
  }
}
