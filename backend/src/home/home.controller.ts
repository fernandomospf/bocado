import { Controller, Get, Query, UseFilters } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PrivateRouteExceptionFilter } from '../common/private-routes';
import { HomeQueryDto } from './home.dto';
import { HomeService } from './home.service';

/** GET /api/home: a Home inteira numa chamada (sem cache: junta dados de saúde). */
@UseFilters(PrivateRouteExceptionFilter)
@Controller()
export class HomeController {
  constructor(private readonly home: HomeService) {}

  @Get('home')
  get(@CurrentUser() user: AuthUser, @Query() q: HomeQueryDto) {
    return this.home.home(user.id, q);
  }

  /** O card "Primeiros passos" (nulo para contas com 14 dias ou mais). */
  @Get('first-steps')
  firstSteps(@CurrentUser() user: AuthUser) {
    return this.home.firstSteps(user.id);
  }
}
