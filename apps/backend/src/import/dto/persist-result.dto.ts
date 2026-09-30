import { ApiProperty } from '@nestjs/swagger';
import { SkippedRowDto } from './import-result.dto';

export class PersistResultDto {
  @ApiProperty({ description: 'Number of transactions inserted into the database.' })
  created: number;

  @ApiProperty({ description: 'Number of transactions ignored because a matching record already exists.' })
  duplicates: number;

  @ApiProperty({ type: [SkippedRowDto], description: 'Rows that could not be parsed from the CSV file.' })
  skippedRows: SkippedRowDto[];
}
