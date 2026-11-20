import { MealType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ISO_DATE } from '../../common/dates';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE_MSG = { message: 'Data inválida' };

export class PlanItemDto {
  @IsString() @MinLength(1, { message: 'Dê um nome ao alimento' }) @MaxLength(120) @Transform(trim)
  name: string;

  @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(5000)
  grams: number;

  @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(10000)
  kcal: number;

  @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(1000)
  protein: number;

  @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(1000)
  carbs: number;

  @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(1000)
  fat: number;

  @IsOptional() @IsUUID()
  foodId?: string;

  @IsOptional() @IsUUID()
  recipeId?: string;
}

export class PlanRangeQueryDto {
  @Matches(ISO_DATE, DATE_MSG) from: string;
  @Matches(ISO_DATE, DATE_MSG) to: string;
}

export class CreatePlanDto {
  @Matches(ISO_DATE, DATE_MSG) date: string;

  @IsEnum(MealType, { message: 'Selecione a refeição' })
  type: MealType;

  @IsArray() @ArrayMinSize(1, { message: 'Adicione pelo menos um alimento' }) @ArrayMaxSize(30)
  @ValidateNested({ each: true }) @Type(() => PlanItemDto)
  items: PlanItemDto[];

  @IsOptional() @IsString() @MaxLength(140) @Transform(trim)
  note?: string;
}

export class UpdatePlanDto {
  @IsOptional() @Matches(ISO_DATE, DATE_MSG) date?: string;
  @IsOptional() @IsEnum(MealType) type?: MealType;

  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30)
  @ValidateNested({ each: true }) @Type(() => PlanItemDto)
  items?: PlanItemDto[];

  @IsOptional() @IsString() @MaxLength(140) @Transform(trim)
  note?: string;

  /** Só volta a planejado ou marca "não comi"; registrar é pelo /log. */
  @IsOptional() @IsIn(['PLANNED', 'SKIPPED'])
  status?: 'PLANNED' | 'SKIPPED';
}

export class LogPlanDto {
  /** Gramas finais de cada item, na ordem dos itens (ajuste de porção). */
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsNumber({ maxDecimalPlaces: 1 }, { each: true }) @Min(0, { each: true }) @Max(5000, { each: true })
  grams?: number[];

  @IsOptional() @Matches(ISO_DATE, DATE_MSG) date?: string;
}

export class CopyPlanDto {
  @Matches(ISO_DATE, DATE_MSG) fromDate: string;

  @IsArray() @ArrayMinSize(1, { message: 'Escolha ao menos uma data' }) @ArrayMaxSize(14)
  @Matches(ISO_DATE, { each: true, ...DATE_MSG })
  toDates: string[];

  @IsIn(['plan', 'logged'])
  source: 'plan' | 'logged';
}

export class CopyWeekDto {
  @Matches(ISO_DATE, DATE_MSG) fromWeekStart: string;
  @Matches(ISO_DATE, DATE_MSG) toWeekStart: string;
}

export class BatchAssignmentDto {
  @Matches(ISO_DATE, DATE_MSG) date: string;
  @IsEnum(MealType) type: MealType;
}

export class BatchPlanDto {
  @IsUUID() recipeId: string;

  @IsInt({ message: 'Informe as porções' }) @Min(1) @Max(14)
  portions: number;

  @IsOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(1) @Max(5000)
  gramsPerPortion?: number;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(14)
  @ValidateNested({ each: true }) @Type(() => BatchAssignmentDto)
  assignments: BatchAssignmentDto[];
}

export class PlanSnapshotDto {
  @IsUUID() id: string;
  @Matches(ISO_DATE, DATE_MSG) date: string;
  @IsEnum(MealType) type: MealType;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30)
  @ValidateNested({ each: true }) @Type(() => PlanItemDto)
  items: PlanItemDto[];

  @IsOptional() @IsString() @MaxLength(140)
  note?: string | null;

  @IsIn(['PLANNED', 'LOGGED', 'SKIPPED'])
  status: 'PLANNED' | 'LOGGED' | 'SKIPPED';

  @IsOptional() @IsUUID()
  batchId?: string | null;
}

export class RestorePlanDto {
  @IsOptional() @ValidateNested() @Type(() => PlanSnapshotDto)
  snapshot?: PlanSnapshotDto;

  @IsOptional() @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => PlanSnapshotDto)
  snapshots?: PlanSnapshotDto[];
}

export class LinkPlanDto {
  /** Refeição que a pessoa registrou pela Nova refeição ("Ajustar"). */
  @IsUUID() mealId: string;
}
