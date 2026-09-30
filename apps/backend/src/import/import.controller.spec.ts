import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ImportController } from './import.controller';
import { ImportService } from './import.service';
import { ImportConfigDto } from './dto/import-config.dto';

describe('ImportController', () => {
  let controller: ImportController;
  let service: ImportService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ImportController],
      providers: [
        {
          provide: ImportService,
          useValue: {
            parseCsv: vi.fn(),
            persistTransactions: vi.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<ImportController>(ImportController);
    service = module.get<ImportService>(ImportService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('import (preview)', () => {
    it('delegates parsing to the service with the uploaded file buffer and config', () => {
      const config: ImportConfigDto = {
        headerRowIndex: 0,
        dateColumn: 'Date',
        descriptionColumn: 'Description',
        amountColumn: 'Amount',
      };
      const file = {
        buffer: Buffer.from('Date;Description;Amount\n15.01.2026;Groceries;-42.5'),
      } as Express.Multer.File;
      const expected = { transactions: [], skippedRows: [] };
      const parseCsvSpy = vi.spyOn(service, 'parseCsv').mockReturnValue(expected);

      const result = controller.import(file, { config });

      expect(parseCsvSpy).toHaveBeenCalledWith(file.buffer, config);
      expect(result).toBe(expected);
    });

    it('throws a BadRequestException when no file is provided', () => {
      const config: ImportConfigDto = {
        headerRowIndex: 0,
        dateColumn: 'Date',
        descriptionColumn: 'Description',
        amountColumn: 'Amount',
      };

      expect(() =>
        controller.import(undefined as unknown as Express.Multer.File, { config }),
      ).toThrow(BadRequestException);
    });
  });

  describe('persist', () => {
    it('delegates persistence to the service with the uploaded file buffer and config', async () => {
      const config: ImportConfigDto = {
        headerRowIndex: 0,
        dateColumn: 'Date',
        descriptionColumn: 'Description',
        amountColumn: 'Amount',
      };
      const file = {
        buffer: Buffer.from('Date;Description;Amount\n15.01.2026;Groceries;-42.5'),
      } as Express.Multer.File;
      const expected = { created: 1, duplicates: 0, skippedRows: [] };
      const persistTransactionsSpy = vi
        .spyOn(service, 'persistTransactions')
        .mockResolvedValue(expected);

      const result = await controller.persist(file, { config });

      expect(persistTransactionsSpy).toHaveBeenCalledWith(file.buffer, config);
      expect(result).toBe(expected);
    });

    it('throws a BadRequestException when no file is provided for persist', async () => {
      const config: ImportConfigDto = {
        headerRowIndex: 0,
        dateColumn: 'Date',
        descriptionColumn: 'Description',
        amountColumn: 'Amount',
      };

      await expect(
        controller.persist(undefined as unknown as Express.Multer.File, { config }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
