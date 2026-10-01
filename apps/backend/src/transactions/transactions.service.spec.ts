import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { TransactionsService } from './transactions.service';
import { Transaction } from './entities/transaction.entity';
import { CategoriesService } from '../categories/categories.service';

describe('TransactionsService', () => {
  let service: TransactionsService;
  let categoriesService: { findOne: ReturnType<typeof vi.fn> };
  let repository: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    repository = {
      find: vi.fn(),
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    categoriesService = {
      findOne: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionsService,
        {
          provide: getRepositoryToken(Transaction),
          useValue: {
            create: vi.fn(),
            save: vi.fn(),
            find: repository.find,
            findOne: repository.findOne,
            remove: vi.fn(),
            createQueryBuilder: repository.createQueryBuilder,
          },
        },
        {
          provide: CategoriesService,
          useValue: categoriesService,
        },
      ],
    }).compile();

    service = module.get<TransactionsService>(TransactionsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('findAll filters transactions by the given month', async () => {
    repository.find.mockResolvedValue([]);

    await service.findAll('2026-02');

    expect(repository.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          date: expect.objectContaining({
            _type: 'between',
            _value: [new Date(2026, 1, 1, 0, 0, 0, 0), new Date(2026, 1, 28, 23, 59, 59, 999)],
          }),
        },
        relations: { category: true },
        order: { date: 'DESC' },
      }),
    );
  });

  it('findAvailableMonths always includes the current month', async () => {
    const now = new Date();
    const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    repository.createQueryBuilder.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      distinct: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      getRawMany: vi.fn().mockResolvedValue([]),
    });

    const months = await service.findAvailableMonths();

    expect(months).toContain(current);
  });

  it('findAvailableYears always includes the current year', async () => {
    const current = String(new Date().getFullYear());

    repository.createQueryBuilder.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      distinct: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      getRawMany: vi.fn().mockResolvedValue([{ year: '2024' }]),
    });

    const years = await service.findAvailableYears();

    expect(years).toContain(current);
    expect(years).toContain('2024');
  });

  describe('suggestCategory', () => {
    function mockQueryBuilder(rawRows: Array<{ categoryId: number; similarity: number }>) {
      const builder = {
        select: vi.fn().mockReturnThis(),
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        setParameter: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        getRawMany: vi.fn().mockResolvedValue(rawRows),
      };
      repository.createQueryBuilder.mockReturnValue(builder);
      return builder;
    }

    it('returns null when the transaction has no description to match on', async () => {
      repository.findOne.mockResolvedValue({ id: 1, description: '   ' });

      const result = await service.suggestCategory(1);

      expect(result).toBeNull();
      expect(repository.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('returns null when no candidate clears the similarity threshold', async () => {
      repository.findOne.mockResolvedValue({ id: 1, description: 'Unique Store 123' });
      mockQueryBuilder([{ categoryId: 5, similarity: 0.1 }]);

      const result = await service.suggestCategory(1);

      expect(result).toBeNull();
    });

    it('suggests the category with the highest aggregate similarity', async () => {
      repository.findOne.mockResolvedValue({ id: 1, description: 'Netflix.com 123456' });
      mockQueryBuilder([
        { categoryId: 7, similarity: 0.9 },
        { categoryId: 7, similarity: 0.8 },
        { categoryId: 3, similarity: 0.85 },
      ]);
      categoriesService.findOne.mockResolvedValue({ id: 7, name: 'Subscriptions' });

      const result = await service.suggestCategory(1);

      expect(categoriesService.findOne).toHaveBeenCalledWith(7);
      expect(result).toEqual({
        categoryId: 7,
        categoryName: 'Subscriptions',
        confidence: 0.9,
      });
    });
  });
});
