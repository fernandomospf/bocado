import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { ISO_DATE } from '../common/dates';

export class HomeQueryDto {
  /** Dia mostrado. */
  @Matches(ISO_DATE, { message: 'Data inválida' })
  date: string;

  /** Dia local de hoje (cards e avisos de hoje). Sem ele, vale `date`. */
  @IsOptional()
  @Matches(ISO_DATE, { message: 'Data inválida' })
  today?: string;

  /** Hora local (0 a 23): decide o "Sua semana". */
  @Transform(({ value }) => (value === undefined || value === '' ? undefined : Number(value)))
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  hour?: number;

  /** Inícios das faixas de dias que a Home mostra (até duas, separadas por vírgula); cada uma vai até `today`. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}(,\d{4}-\d{2}-\d{2})?$/, { message: 'Faixas inválidas' })
  ranges?: string;
}
