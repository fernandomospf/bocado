import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DayParamDto } from '../meals/dto/meal.dto';
import { BatchPlanDto, CopyPlanDto, CopyWeekDto, CreatePlanDto, LinkPlanDto, LogPlanDto, PlanRangeQueryDto, RestorePlanDto, UpdatePlanDto } from './dto/plan.dto';
import { PlanService } from './plan.service';

/** Planejamento de refeições. Tudo só do próprio usuário. */
@Controller('plan')
export class PlanController {
  constructor(private readonly plan: PlanService) {}

  @Get()
  range(@CurrentUser() user: AuthUser, @Query() { from, to }: PlanRangeQueryDto) {
    return this.plan.range(user.id, from, to);
  }

  @Get('shopping-list')
  shoppingList(@CurrentUser() user: AuthUser, @Query() { from, to }: PlanRangeQueryDto) {
    return this.plan.shoppingList(user.id, from, to);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePlanDto) {
    return this.plan.create(user.id, dto);
  }

  @Post('restore')
  restore(@CurrentUser() user: AuthUser, @Body() dto: RestorePlanDto) {
    return this.plan.restore(user.id, dto.snapshots ?? (dto.snapshot ? [dto.snapshot] : []));
  }

  @Post('copy')
  copy(@CurrentUser() user: AuthUser, @Body() dto: CopyPlanDto) {
    return this.plan.copy(user.id, dto);
  }

  @Post('copy-week')
  copyWeek(@CurrentUser() user: AuthUser, @Body() dto: CopyWeekDto) {
    return this.plan.copyWeek(user.id, dto);
  }

  @Post('batch')
  batch(@CurrentUser() user: AuthUser, @Body() dto: BatchPlanDto) {
    return this.plan.batch(user.id, dto);
  }

  @Delete('day/:date')
  clearDay(@CurrentUser() user: AuthUser, @Param() { date }: DayParamDto) {
    return this.plan.clearDay(user.id, date);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePlanDto) {
    return this.plan.update(user.id, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.plan.remove(user.id, id);
  }

  @Post(':id/log')
  @HttpCode(200)
  log(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LogPlanDto) {
    return this.plan.log(user.id, id, dto);
  }

  /** "Ajustar": a pessoa registrou pela Nova refeição; o item do plano passa a registrado e aponta para ela. */
  @Post(':id/link')
  @HttpCode(200)
  link(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LinkPlanDto) {
    return this.plan.link(user.id, id, dto.mealId);
  }

  @Post(':id/skip')
  @HttpCode(200)
  skip(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.plan.skip(user.id, id);
  }
}
