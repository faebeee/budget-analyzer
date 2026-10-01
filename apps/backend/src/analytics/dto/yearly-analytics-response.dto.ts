import { ApiProperty } from '@nestjs/swagger';

export class YearlyAnalyticsMonthDto {
  @ApiProperty()
  month: string;

  @ApiProperty()
  income: number;

  @ApiProperty()
  expense: number;

  @ApiProperty()
  net: number;
}

export class YearlyAnalyticsTotalsDto {
  @ApiProperty()
  income: number;

  @ApiProperty()
  expense: number;

  @ApiProperty()
  net: number;
}

export class YearlyAnalyticsResponseDto {
  @ApiProperty()
  year: string;

  @ApiProperty({ type: [YearlyAnalyticsMonthDto] })
  months: YearlyAnalyticsMonthDto[];

  @ApiProperty({ type: YearlyAnalyticsTotalsDto })
  totals: YearlyAnalyticsTotalsDto;
}
