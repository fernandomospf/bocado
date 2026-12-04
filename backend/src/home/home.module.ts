import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AiUsageModule } from '../ai-usage/ai-usage.module';
import { NoStoreMiddleware, PrivateRouteExceptionFilter } from '../common/private-routes';
import { FavoritesModule } from '../favorites/favorites.module';
import { FastingModule } from '../fasting/fasting.module';
import { Glp1Module } from '../glp1/glp1.module';
import { MealsModule } from '../meals/meals.module';
import { PlanModule } from '../plan/plan.module';
import { ReportsModule } from '../reports/reports.module';
import { SupplementsModule } from '../supplements/supplements.module';
import { WaterModule } from '../water/water.module';
import { WorkoutsModule } from '../workouts/workouts.module';
import { HomeController } from './home.controller';
import { HomeService } from './home.service';

@Module({
  imports: [AiUsageModule, FastingModule, FavoritesModule, Glp1Module, MealsModule, PlanModule, ReportsModule, SupplementsModule, WaterModule, WorkoutsModule],
  controllers: [HomeController],
  providers: [HomeService, PrivateRouteExceptionFilter],
})
export class HomeModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(NoStoreMiddleware).forRoutes(HomeController);
  }
}
