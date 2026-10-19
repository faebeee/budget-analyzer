import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AnalyticsService } from './analytics.service';
import { Transaction } from '../transactions/entities/transaction.entity';
import { Category, CategoryType } from '../categories/entities/category.entity';

interface MockTransaction {
  date?: Date;
  amount: number;
  category: { id: number; name?: string; type: CategoryType } | null;
  isYearly?: boolean;
  id?: number;
  description?: string;
}

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let transactionsRepository: { find: ReturnType<typeof vi.fn> };
  let categoriesRepository: { find: ReturnType<typeof vi.fn> };

  /**
   * Mocks `transactionsRepository.find` so that it filters the given
   * transactions by the `isYearly` flag and `date` range in the query's
   * `where` clause, the same way the real repository would. This lets tests
   * provide a single flat list covering both the regular and yearly queries
   * the service issues per call.
   */
  function mockTransactions(transactions: MockTransaction[]): void {
    transactionsRepository.find.mockImplementation(
      ({
        where,
      }: {
        where: { isYearly?: boolean; date?: { value: [Date, Date] } };
      }) =>
        Promise.resolve(
          transactions.filter((transaction) => {
            if (Boolean(transaction.isYearly) !== Boolean(where.isYearly)) {
              return false;
            }
            if (!where.date || !transaction.date) {
              return true;
            }
            const [start, end] = where.date.value;
            return transaction.date >= start && transaction.date <= end;
          }),
        ),
    );
  }

  beforeEach(async () => {
    transactionsRepository = { find: vi.fn() };
    categoriesRepository = { find: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnalyticsService,
        {
          provide: getRepositoryToken(Transaction),
          useValue: transactionsRepository,
        },
        {
          provide: getRepositoryToken(Category),
          useValue: categoriesRepository,
        },
      ],
    }).compile();

    service = module.get<AnalyticsService>(AnalyticsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getMonthlyAnalytics', () => {
    it('aggregates income, expense and net totals for a month', async () => {
      categoriesRepository.find.mockResolvedValue([
        { id: 1, name: 'Salary', type: CategoryType.INCOME, monthlyLimit: 0 },
        { id: 2, name: 'Groceries', type: CategoryType.EXPENSE, monthlyLimit: 200 },
      ]);
      mockTransactions([
        { amount: 1000, category: { id: 1, type: CategoryType.INCOME } },
        { amount: -150, category: { id: 2, type: CategoryType.EXPENSE } },
      ]);

      const result = await service.getMonthlyAnalytics('2026-01');

      expect(result.month).toBe('2026-01');
      expect(result.totals).toEqual({ income: 1000, expense: 150, net: 850 });
      expect(result.categories).toEqual([
        { id: 1, name: 'Salary', type: CategoryType.INCOME, monthlyLimit: 0, spent: 1000 },
        { id: 2, name: 'Groceries', type: CategoryType.EXPENSE, monthlyLimit: 200, spent: 150 },
      ]);
      expect(result.yearlyContributions).toEqual([]);
    });

    it('nets refunds against expenses within the same category', async () => {
      categoriesRepository.find.mockResolvedValue([
        { id: 2, name: 'Groceries', type: CategoryType.EXPENSE, monthlyLimit: 200 },
      ]);
      mockTransactions([
        { amount: -150, category: { id: 2, type: CategoryType.EXPENSE } },
        { amount: 20, category: { id: 2, type: CategoryType.EXPENSE } },
      ]);

      const result = await service.getMonthlyAnalytics('2026-01');

      expect(result.categories).toEqual([
        { id: 2, name: 'Groceries', type: CategoryType.EXPENSE, monthlyLimit: 200, spent: 130 },
      ]);
      expect(result.totals).toEqual({ income: 20, expense: 150, net: -130 });
    });

    it('prorates a yearly transaction evenly into every month of its year', async () => {
      categoriesRepository.find.mockResolvedValue([
        { id: 2, name: 'Insurance', type: CategoryType.EXPENSE, monthlyLimit: 100 },
      ]);
      mockTransactions([
        {
          date: new Date(2026, 2, 15),
          amount: -1200,
          category: { id: 2, name: 'Insurance', type: CategoryType.EXPENSE },
          isYearly: true,
          id: 42,
          description: 'Car insurance',
        },
      ]);

      const januaryResult = await service.getMonthlyAnalytics('2026-01');
      expect(januaryResult.categories).toEqual([
        { id: 2, name: 'Insurance', type: CategoryType.EXPENSE, monthlyLimit: 100, spent: 100 },
      ]);
      expect(januaryResult.totals).toEqual({ income: 0, expense: 100, net: -100 });
      expect(januaryResult.yearlyContributions).toEqual([
        {
          id: 42,
          description: 'Car insurance',
          categoryId: 2,
          categoryName: 'Insurance',
          originalAmount: -1200,
          originalDate: new Date(2026, 2, 15),
          proratedAmount: -100,
        },
      ]);

      const marchResult = await service.getMonthlyAnalytics('2026-03');
      expect(marchResult.categories[0].spent).toBe(100);

      const nextYearResult = await service.getMonthlyAnalytics('2027-01');
      expect(nextYearResult.categories).toEqual([
        { id: 2, name: 'Insurance', type: CategoryType.EXPENSE, monthlyLimit: 100, spent: 0 },
      ]);
      expect(nextYearResult.yearlyContributions).toEqual([]);
    });
  });

  describe('getYearlyAnalytics', () => {
    it('buckets transactions by month and computes net per month and totals', async () => {
      categoriesRepository.find.mockResolvedValue([
        { id: 1, name: 'Salary', type: CategoryType.INCOME },
        { id: 2, name: 'Groceries', type: CategoryType.EXPENSE },
      ]);
      mockTransactions([
        {
          date: new Date(2026, 0, 15),
          amount: 1000,
          category: { id: 1, type: CategoryType.INCOME },
        },
        {
          date: new Date(2026, 0, 20),
          amount: -200,
          category: { id: 2, type: CategoryType.EXPENSE },
        },
        {
          date: new Date(2026, 5, 10),
          amount: -50,
          category: { id: 2, type: CategoryType.EXPENSE },
        },
      ]);

      const result = await service.getYearlyAnalytics('2026');

      expect(result.year).toBe('2026');
      expect(result.months).toHaveLength(12);
      expect(result.months[0]).toEqual({
        month: '2026-01',
        income: 1000,
        expense: 200,
        net: 800,
      });
      expect(result.months[5]).toEqual({
        month: '2026-06',
        income: 0,
        expense: 50,
        net: -50,
      });
      expect(result.months[1]).toEqual({
        month: '2026-02',
        income: 0,
        expense: 0,
        net: 0,
      });
      expect(result.totals).toEqual({ income: 1000, expense: 250, net: 750 });
    });

    it('aggregates per-category spend across the twelve months', async () => {
      categoriesRepository.find.mockResolvedValue([
        { id: 1, name: 'Salary', type: CategoryType.INCOME, monthlyLimit: 0 },
        { id: 2, name: 'Groceries', type: CategoryType.EXPENSE, monthlyLimit: 200 },
      ]);
      mockTransactions([
        {
          date: new Date(2026, 0, 15),
          amount: 1000,
          category: { id: 1, type: CategoryType.INCOME },
        },
        {
          date: new Date(2026, 0, 20),
          amount: -200,
          category: { id: 2, type: CategoryType.EXPENSE },
        },
        {
          date: new Date(2026, 5, 10),
          amount: -50,
          category: { id: 2, type: CategoryType.EXPENSE },
        },
      ]);

      const result = await service.getYearlyAnalytics('2026');

      expect(result.categories).toEqual([
        {
          id: 1,
          name: 'Salary',
          type: CategoryType.INCOME,
          monthlyLimit: 0,
          spentByMonth: [1000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        },
        {
          id: 2,
          name: 'Groceries',
          type: CategoryType.EXPENSE,
          monthlyLimit: 200,
          spentByMonth: [200, 0, 0, 0, 0, 50, 0, 0, 0, 0, 0, 0],
        },
      ]);
    });

    it('defaults to the current year when none is provided', async () => {
      categoriesRepository.find.mockResolvedValue([]);
      mockTransactions([]);

      const result = await service.getYearlyAnalytics();

      expect(result.year).toBe(String(new Date().getFullYear()));
    });

    it('nets refunds against expenses within the same category per month', async () => {
      categoriesRepository.find.mockResolvedValue([
        { id: 2, name: 'Groceries', type: CategoryType.EXPENSE, monthlyLimit: 200 },
      ]);
      mockTransactions([
        {
          date: new Date(2026, 0, 20),
          amount: -150,
          category: { id: 2, type: CategoryType.EXPENSE },
        },
        {
          date: new Date(2026, 0, 25),
          amount: 20,
          category: { id: 2, type: CategoryType.EXPENSE },
        },
      ]);

      const result = await service.getYearlyAnalytics('2026');

      expect(result.categories).toEqual([
        {
          id: 2,
          name: 'Groceries',
          type: CategoryType.EXPENSE,
          monthlyLimit: 200,
          spentByMonth: [130, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        },
      ]);
      expect(result.months[0]).toEqual({
        month: '2026-01',
        income: 20,
        expense: 150,
        net: -130,
      });
    });

    it('prorates a yearly transaction evenly across all twelve months', async () => {
      categoriesRepository.find.mockResolvedValue([
        { id: 2, name: 'Insurance', type: CategoryType.EXPENSE, monthlyLimit: 100 },
      ]);
      mockTransactions([
        {
          date: new Date(2026, 8, 1),
          amount: -1200,
          category: { id: 2, type: CategoryType.EXPENSE },
          isYearly: true,
        },
      ]);

      const result = await service.getYearlyAnalytics('2026');

      expect(result.categories).toEqual([
        {
          id: 2,
          name: 'Insurance',
          type: CategoryType.EXPENSE,
          monthlyLimit: 100,
          spentByMonth: Array.from({ length: 12 }, () => 100),
        },
      ]);
      expect(result.totals).toEqual({ income: 0, expense: 1200, net: -1200 });

      const otherYearResult = await service.getYearlyAnalytics('2027');
      expect(otherYearResult.categories).toEqual([
        {
          id: 2,
          name: 'Insurance',
          type: CategoryType.EXPENSE,
          monthlyLimit: 100,
          spentByMonth: Array.from({ length: 12 }, () => 0),
        },
      ]);
    });
  });
});
