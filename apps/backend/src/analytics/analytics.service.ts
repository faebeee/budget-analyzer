import { Injectable } from '@nestjs/common';
import { Between, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { Transaction } from '../transactions/entities/transaction.entity';
import { Category, CategoryType } from '../categories/entities/category.entity';
import {
  MonthlyAnalyticsCategoryDto,
  MonthlyAnalyticsResponseDto,
} from './dto/monthly-analytics-response.dto';

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function monthBounds(month: string): { start: Date; end: Date } {
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const start = new Date(year, monthIndex, 1, 0, 0, 0, 0);
  const end = new Date(year, monthIndex + 1, 0, 23, 59, 59, 999);
  return { start, end };
}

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

    const categories = await this.categoriesRepository.find({
      order: { name: 'ASC' },
    });

    const transactions = await this.transactionsRepository.find({
      where: { date: Between(start, end) },
      relations: { category: true },
    });

    const spentByCategory = new Map<number, number>();
    let totalIncome = 0;
    let totalExpense = 0;
    let totalNet = 0;

    for (const transaction of transactions) {
      const amount = Number(transaction.amount);
      totalNet += amount;

      if (!transaction.category) {
        continue;
      }

      const current = spentByCategory.get(transaction.category.id) ?? 0;
      spentByCategory.set(
        transaction.category.id,
        current + Math.abs(amount),
      );

      if (transaction.category.type === CategoryType.INCOME) {
        totalIncome += Math.abs(amount);
      } else {
        totalExpense += Math.abs(amount);
      }
    }

    const categoriesAnalytics: MonthlyAnalyticsCategoryDto[] = categories.map(
      (category) => ({
        id: category.id,
        name: category.name,
        type: category.type,
        monthlyLimit: category.monthlyLimit,
        spent: spentByCategory.get(category.id) ?? 0,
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
    };
  }
}
