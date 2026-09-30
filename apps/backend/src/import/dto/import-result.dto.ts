import { ApiProperty } from '@nestjs/swagger';
import { ParsedTransactionDto } from './parsed-transaction.dto';

export class SkippedRowDto {
  @ApiProperty({ description: '1-based line number in the original CSV file.' })
  line: number;

  @ApiProperty({ description: 'Reason why the row could not be parsed.' })
  reason: string;

  @ApiProperty({ description: 'Raw column values of the skipped row.', type: 'object', additionalProperties: { type: 'string' } })
  raw: Record<string, string>;
}

export class ImportResultDto {
  @ApiProperty({ type: [ParsedTransactionDto] })
  transactions: ParsedTransactionDto[];

  @ApiProperty({ type: [SkippedRowDto] })
  skippedRows: SkippedRowDto[];
}
