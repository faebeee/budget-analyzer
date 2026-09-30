import { ApiProperty } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateIf,
} from 'class-validator';

export class ImportConfigDto {
  @ApiProperty({
    required: false,
    default: ';',
    description: 'Column delimiter used in the CSV file.',
  })
  @IsOptional()
  @IsString()
  delimiter?: string = ';';

  @ApiProperty({
    required: false,
    default: 0,
    description:
      '0-based index of the row containing the column headers. Rows before it are skipped.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  headerRowIndex?: number = 0;

  @ApiProperty({ description: 'Name of the column containing the transaction date.' })
  @IsString()
  @IsNotEmpty()
  dateColumn: string;

  @ApiProperty({
    required: false,
    default: 'yyyy-MM-dd',
    description: 'date-fns compatible format used to parse the date column, e.g. "dd.MM.yyyy".',
  })
  @IsOptional()
  @IsString()
  dateFormat?: string = 'yyyy-MM-dd';

  @ApiProperty({ description: 'Name of the column containing the transaction description.' })
  @IsString()
  @IsNotEmpty()
  descriptionColumn: string;

  @ApiProperty({
    required: false,
    description: 'Name of the column containing a single signed amount. Mutually exclusive with creditColumn/debitColumn.',
  })
  @ValidateIf((dto: ImportConfigDto) => !dto.creditColumn && !dto.debitColumn)
  @IsString()
  @IsNotEmpty()
  amountColumn?: string;

  @ApiProperty({
    required: false,
    description: 'Name of the column containing credit (incoming) amounts. Must be paired with debitColumn.',
  })
  @ValidateIf((dto: ImportConfigDto) => !dto.amountColumn)
  @IsString()
  @IsNotEmpty()
  creditColumn?: string;

  @ApiProperty({
    required: false,
    description: 'Name of the column containing debit (outgoing) amounts. Must be paired with creditColumn. Values are used as-is (expected to already be negative).',
  })
  @ValidateIf((dto: ImportConfigDto) => !dto.amountColumn)
  @IsString()
  @IsNotEmpty()
  debitColumn?: string;

  @ApiProperty({
    required: false,
    default: '.',
    description: 'Decimal separator used in numeric columns.',
  })
  @IsOptional()
  @IsString()
  decimalSeparator?: string = '.';
}
