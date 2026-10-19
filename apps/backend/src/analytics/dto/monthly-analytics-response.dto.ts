import { ApiProperty } from '@nestjs/swagger';
import { CategoryType } from '../../categories/entities/category.entity';

export class MonthlyAnalyticsCategoryDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: CategoryType })
  type: CategoryType;

  @ApiProperty()
  monthlyLimit: number;

  @ApiProperty()
  spent: number;
}

export class MonthlyAnalyticsTotalsDto {
  @ApiProperty()
  income: number;

  @ApiProperty()
  expense: number;

  @ApiProperty()
  net: number;
}

export class MonthlyYearlyContributionDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  description: string;

  @ApiProperty({ nullable: true })
  categoryId: number | null;

  @ApiProperty({ nullable: true })
  categoryName: string | null;

  @ApiProperty()
  originalAmount: number;

  @ApiProperty()
  originalDate: Date;

  @ApiProperty()
  proratedAmount: number;
}

export class MonthlyAnalyticsResponseDto {
  @ApiProperty()
  month: string;

  @ApiProperty({ type: [MonthlyAnalyticsCategoryDto] })
  categories: MonthlyAnalyticsCategoryDto[];

  @ApiProperty({ type: MonthlyAnalyticsTotalsDto })
  totals: MonthlyAnalyticsTotalsDto;

  @ApiProperty({ type: [MonthlyYearlyContributionDto] })
  yearlyContributions: MonthlyYearlyContributionDto[];
}
