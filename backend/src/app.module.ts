import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AdaptiveModule } from './adaptive/adaptive.module';
import { AnalysisModule } from './analysis/analysis.module';
import { AccountModule } from './account/account.module';
import { AiUsageModule } from './ai-usage/ai-usage.module';
import { AdminModule } from './admin/admin.module';
import { BetaModule } from './beta/beta.module';
import { AuthModule } from './auth/auth.module';
import { ExportModule } from './export/export.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { UserThrottlerGuard } from './common/user-throttler.guard';
import { validateEnv } from './config/env.validation';
import { FavoritesModule } from './favorites/favorites.module';
import { FoodsModule } from './foods/foods.module';
import { Glp1Module } from './glp1/glp1.module';
import { FastingModule } from './fasting/fasting.module';
import { HomeModule } from './home/home.module';
import { HouseholdModule } from './household/household.module';
import { HealthModule } from './health/health.module';
import { MealsModule } from './meals/meals.module';
import { PlanModule } from './plan/plan.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProfileModule } from './profile/profile.module';
import { ReportsModule } from './reports/reports.module';
import { RecipesModule } from './recipes/recipes.module';
import { SuggestionsModule } from './suggestions/suggestions.module';
import { SupplementsModule } from './supplements/supplements.module';
import { WaterModule } from './water/water.module';
import { WeightModule } from './weight/weight.module';
import { WorkoutsModule } from './workouts/workouts.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv, cache: true }),
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),
    PrismaModule,
    BetaModule,
    AiUsageModule,
    AuthModule,
    AdminModule,
    ProfileModule,
    MealsModule,
    PlanModule,
    HomeModule,
    FavoritesModule,
    FoodsModule,
    RecipesModule,
    HouseholdModule,
    ReportsModule,
    AdaptiveModule,
    WorkoutsModule,
    SupplementsModule,
    Glp1Module,
    FastingModule,
    SuggestionsModule,
    WeightModule,
    WaterModule,
    ExportModule,
    AccountModule,
    AnalysisModule,
    HealthModule,
  ],
  providers: [
    // Ordem importa: autenticação primeiro, para o rate-limit usar o id do usuário
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: UserThrottlerGuard },
  ],
})
export class AppModule {}
