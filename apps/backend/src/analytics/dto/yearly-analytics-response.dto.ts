import { ApiProperty } from '@nestjs/swagger';
import { CategoryType } from '../../categories/entities/category.entity';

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

export class YearlyAnalyticsCategoryDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: CategoryType })
  type: CategoryType;

  @ApiProperty()
  monthlyLimit: number;

  @ApiProperty({ type: [Number] })
  spentByMonth: number[];
}

export class YearlyAnalyticsResponseDto {
  @ApiProperty()
  year: string;

  @ApiProperty({ type: [YearlyAnalyticsMonthDto] })
  months: YearlyAnalyticsMonthDto[];

  @ApiProperty({ type: [YearlyAnalyticsCategoryDto] })
  categories: YearlyAnalyticsCategoryDto[];

  @ApiProperty({ type: YearlyAnalyticsTotalsDto })
  totals: YearlyAnalyticsTotalsDto;
}
