import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { TransactionsController } from './transactions.controller';
import { TransactionsService } from './transactions.service';
import { Transaction } from './entities/transaction.entity';
import { CategoriesService } from '../categories/categories.service';

describe('TransactionsController', () => {
  let controller: TransactionsController;
  let service: TransactionsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TransactionsController],
      providers: [
        TransactionsService,
        {
          provide: getRepositoryToken(Transaction),
          useValue: {
            create: vi.fn(),
            save: vi.fn(),
            find: vi.fn(),
            findOne: vi.fn(),
            remove: vi.fn(),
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

    controller = module.get<TransactionsController>(TransactionsController);
    service = module.get<TransactionsService>(TransactionsService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('findAll forwards the month query param to the service', () => {
    const spy = vi.spyOn(service, 'findAll').mockResolvedValue([] as any);

    controller.findAll('2026-02');

    expect(spy).toHaveBeenCalledWith('2026-02');
  });

  it('findAvailableMonths delegates to the service', () => {
    const spy = vi
      .spyOn(service, 'findAvailableMonths')
      .mockResolvedValue(['2026-02']);

    controller.findAvailableMonths();

    expect(spy).toHaveBeenCalled();
  });

  it('findAvailableYears delegates to the service', () => {
    const spy = vi
      .spyOn(service, 'findAvailableYears')
      .mockResolvedValue(['2026']);

    controller.findAvailableYears();

    expect(spy).toHaveBeenCalled();
  });

  it('suggestCategory delegates to the service', () => {
    const spy = vi.spyOn(service, 'suggestCategory').mockResolvedValue(null);

    controller.suggestCategory('42');

    expect(spy).toHaveBeenCalledWith(42);
  });
});
