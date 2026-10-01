import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { TransactionsService } from './transactions.service';
import { Transaction } from './entities/transaction.entity';
import { CategoriesService } from '../categories/categories.service';

describe('TransactionsService', () => {
  let service: TransactionsService;
  let repository: { find: ReturnType<typeof vi.fn>; createQueryBuilder: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    repository = {
      find: vi.fn(),
      createQueryBuilder: vi.fn(),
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
            findOne: vi.fn(),
            remove: vi.fn(),
            createQueryBuilder: repository.createQueryBuilder,
          },
        },
        {
          provide: CategoriesService,
          useValue: {
            findOne: vi.fn(),
          },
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
});
