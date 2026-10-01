import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';

describe('AnalyticsController', () => {
  let controller: AnalyticsController;
  let service: { getMonthlyAnalytics: ReturnType<typeof vi.fn>; getYearlyAnalytics: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = {
      getMonthlyAnalytics: vi.fn(),
      getYearlyAnalytics: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AnalyticsController],
      providers: [{ provide: AnalyticsService, useValue: service }],
    }).compile();

    controller = module.get<AnalyticsController>(AnalyticsController);
  });

  it('getMonthly delegates to the service', () => {
    controller.getMonthly('2026-02');
    expect(service.getMonthlyAnalytics).toHaveBeenCalledWith('2026-02');
  });

  it('getYearly delegates to the service', () => {
    controller.getYearly('2026');
    expect(service.getYearlyAnalytics).toHaveBeenCalledWith('2026');
  });
});
