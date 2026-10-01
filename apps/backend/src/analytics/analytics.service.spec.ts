import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AnalyticsService } from './analytics.service';
import { Transaction } from '../transactions/entities/transaction.entity';
import { Category, CategoryType } from '../categories/entities/category.entity';

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let transactionsRepository: { find: ReturnType<typeof vi.fn> };
  let categoriesRepository: { find: ReturnType<typeof vi.fn> };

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
      transactionsRepository.find.mockResolvedValue([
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
    });

    it('nets refunds against expenses within the same category', async () => {
      categoriesRepository.find.mockResolvedValue([
        { id: 2, name: 'Groceries', type: CategoryType.EXPENSE, monthlyLimit: 200 },
      ]);
      transactionsRepository.find.mockResolvedValue([
        { amount: -150, category: { id: 2, type: CategoryType.EXPENSE } },
        { amount: 20, category: { id: 2, type: CategoryType.EXPENSE } },
      ]);

      const result = await service.getMonthlyAnalytics('2026-01');

      expect(result.categories).toEqual([
        { id: 2, name: 'Groceries', type: CategoryType.EXPENSE, monthlyLimit: 200, spent: 130 },
      ]);
      expect(result.totals).toEqual({ income: 20, expense: 150, net: -130 });
    });
  });

  describe('getYearlyAnalytics', () => {
    it('buckets transactions by month and computes net per month and totals', async () => {
      categoriesRepository.find.mockResolvedValue([
        { id: 1, name: 'Salary', type: CategoryType.INCOME },
        { id: 2, name: 'Groceries', type: CategoryType.EXPENSE },
      ]);
      transactionsRepository.find.mockResolvedValue([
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
      transactionsRepository.find.mockResolvedValue([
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
      transactionsRepository.find.mockResolvedValue([]);

      const result = await service.getYearlyAnalytics();

      expect(result.year).toBe(String(new Date().getFullYear()));
    });

    it('nets refunds against expenses within the same category per month', async () => {
      categoriesRepository.find.mockResolvedValue([
        { id: 2, name: 'Groceries', type: CategoryType.EXPENSE, monthlyLimit: 200 },
      ]);
      transactionsRepository.find.mockResolvedValue([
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
  });
});
