import { BadRequestException, Injectable } from '@nestjs/common';
import { parse } from 'csv-parse/sync';
import { format, isValid, parse as parseDate, startOfDay } from 'date-fns';
import { ImportConfigDto } from './dto/import-config.dto';
import { ImportResultDto, SkippedRowDto } from './dto/import-result.dto';
import { PersistResultDto } from './dto/persist-result.dto';
import { ParsedTransactionDto } from './dto/parsed-transaction.dto';
import { TransactionsService } from '../transactions/transactions.service';

@Injectable()
export class ImportService {
  constructor(private readonly transactionsService: TransactionsService) {}

  parseCsv(buffer: Buffer, config: ImportConfigDto): ImportResultDto {
    this.validateConfig(config);

    const delimiter = config.delimiter ?? ';';
    const headerRowIndex = config.headerRowIndex ?? 0;
    const dateFormat = config.dateFormat ?? 'yyyy-MM-dd';
    const decimalSeparator = config.decimalSeparator ?? '.';

    const content = this.stripBom(buffer.toString('utf-8'));
    const { content: dataContent, skippedLines } = this.skipPreambleLines(
      content,
      headerRowIndex,
    );

    const transactions: ParsedTransactionDto[] = [];
    const skippedRows: SkippedRowDto[] = [];

    let records: (Record<string, string> & { __line: number })[];
    try {
      records = parse(dataContent, {
        delimiter,
        columns: true,
        relax_column_count: true,
        skip_empty_lines: true,
        trim: true,
        on_record: (record: Record<string, string>, context: { lines: number }) => ({
          ...record,
          __line: context.lines + skippedLines,
        }),
      }) as (Record<string, string> & { __line: number })[];
    } catch (error) {
      throw new BadRequestException(
        `Failed to parse CSV file: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    for (const record of records) {
      const { __line, ...row } = record;

      const description = row[config.descriptionColumn]?.trim();
      const rawDate = row[config.dateColumn]?.trim();

      const date = rawDate ? parseDate(rawDate, dateFormat, new Date()) : undefined;
      const amount = this.resolveAmount(row, config, decimalSeparator);

      if (!rawDate || !date || !isValid(date)) {
        skippedRows.push({ line: __line, reason: 'invalid date', raw: row });
        continue;
      }

      if (!description) {
        skippedRows.push({ line: __line, reason: 'missing description', raw: row });
        continue;
      }

      if (amount === undefined || !Number.isFinite(amount)) {
        skippedRows.push({ line: __line, reason: 'invalid amount', raw: row });
        continue;
      }

      transactions.push({
        date: format(date, 'yyyy-MM-dd'),
        description,
        amount,
      });
    }

    return { transactions, skippedRows };
  }

  async persistTransactions(
    buffer: Buffer,
    config: ImportConfigDto,
  ): Promise<PersistResultDto> {
    const { transactions, skippedRows } = this.parseCsv(buffer, config);

    let created = 0;
    let duplicates = 0;

    for (const transaction of transactions) {
      const date = startOfDay(parseDate(transaction.date, 'yyyy-MM-dd', new Date()));
      const isDuplicate = await this.transactionsService.existsByComposite(
        date,
        transaction.description,
        transaction.amount,
      );

      if (isDuplicate) {
        duplicates++;
        continue;
      }

      await this.transactionsService.create({
        date,
        description: transaction.description,
        amount: transaction.amount,
      });
      created++;
    }

    return { created, duplicates, skippedRows };
  }

  private stripBom(content: string): string {
    return content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
  }

  /**
   * Removes the first `linesToSkip` lines from the content without needing to
   * lex the whole file (unlike csv-parse's `from_line`, which still tokenizes
   * skipped lines and can fail on non-CSV preamble/metadata rows).
   */
  private skipPreambleLines(
    content: string,
    linesToSkip: number,
  ): { content: string; skippedLines: number } {
    if (linesToSkip <= 0) {
      return { content, skippedLines: 0 };
    }

    let index = 0;
    for (let line = 0; line < linesToSkip; line++) {
      const newlineIndex = content.indexOf('\n', index);
      if (newlineIndex === -1) {
        return { content: '', skippedLines: linesToSkip };
      }
      index = newlineIndex + 1;
    }

    return { content: content.slice(index), skippedLines: linesToSkip };
  }

  private validateConfig(config: ImportConfigDto): void {
    const hasSingleAmount = Boolean(config.amountColumn);
    const hasCreditDebit = Boolean(config.creditColumn) && Boolean(config.debitColumn);

    if (!hasSingleAmount && !hasCreditDebit) {
      throw new BadRequestException(
        'Either amountColumn, or both creditColumn and debitColumn, must be provided.',
      );
    }
  }

  private resolveAmount(
    row: Record<string, string>,
    config: ImportConfigDto,
    decimalSeparator: string,
  ): number | undefined {
    const parseNumber = (raw: string | undefined): number | undefined => {
      if (raw === undefined) return undefined;
      const trimmed = raw.trim();
      if (!trimmed) return undefined;
      const normalized =
        decimalSeparator === '.'
          ? trimmed
          : trimmed.replace(/\./g, '').replace(decimalSeparator, '.');
      const value = Number(normalized);
      return Number.isFinite(value) ? value : undefined;
    };

    if (config.amountColumn) {
      return parseNumber(row[config.amountColumn]);
    }

    const credit = parseNumber(row[config.creditColumn as string]);
    const debit = parseNumber(row[config.debitColumn as string]);

    if (credit !== undefined) return credit;
    if (debit !== undefined) return debit;
    return undefined;
  }
}
