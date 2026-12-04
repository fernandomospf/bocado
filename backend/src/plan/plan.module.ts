import { Module } from '@nestjs/common';
import { MealsModule } from '../meals/meals.module';
import { RecipesModule } from '../recipes/recipes.module';
import { PlanController } from './plan.controller';
import { PlanService } from './plan.service';

@Module({ imports: [MealsModule, RecipesModule], controllers: [PlanController], providers: [PlanService], exports: [PlanService] })
export class PlanModule {}
