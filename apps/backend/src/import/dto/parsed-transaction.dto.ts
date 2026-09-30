import { ApiProperty } from '@nestjs/swagger';

export class ParsedTransactionDto {
  @ApiProperty({ description: 'ISO 8601 date string (yyyy-MM-dd).' })
  date: string;

  @ApiProperty()
  description: string;

  @ApiProperty({ description: 'Signed amount, positive for incoming, negative for outgoing.' })
  amount: number;
}
