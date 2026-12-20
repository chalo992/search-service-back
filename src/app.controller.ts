import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AppService } from './app.service';
import { hostname } from 'os';
import { Public } from './decorators/public.decorator';

/** Health check común a todos los microservicios. */
@ApiTags('health')
@Public()
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('whoami')
  whoami() {
    return { service: process.env.SERVICE_NAME ?? 'monolito', hostname: hostname() };
  }
}
