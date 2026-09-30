import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service';
import { MonthlyAnalyticsResponseDto } from './dto/monthly-analytics-response.dto';

@ApiTags('analytics')
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('monthly')
  getMonthly(@Query('month') month?: string): Promise<MonthlyAnalyticsResponseDto> {
    return this.analyticsService.getMonthlyAnalytics(month);
  }
}
