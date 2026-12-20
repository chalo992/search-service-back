import { INestApplication, Logger, Type, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { hostname } from 'node:os';

export interface ServiceOptions {
  /** Nombre del microservicio (se informa en /whoami y en el header X-Served-By) */
  name: string;
  defaultPort: number;
  /** Ruta de la documentación Swagger (se omite si no se indica) */
  swaggerPath?: string;
  swaggerTitle?: string;
}

/**
 * Arranque común a todos los microservicios: CORS, validación, cierre ordenado,
 * Swagger y un header X-Served-By para ver qué servicio/réplica respondió.
 */
export async function bootstrapService(module: Type<unknown>, options: ServiceOptions): Promise<INestApplication> {
  process.env.SERVICE_NAME ??= options.name;
  const app = await NestFactory.create(module);
  app.enableCors({ exposedHeaders: ['X-Served-By'] });
  app.enableShutdownHooks();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  const servedBy = `${options.name}@${hostname()}`;
  app.use((_req: unknown, res: { setHeader: (k: string, v: string) => void }, next: () => void) => {
    res.setHeader('X-Served-By', servedBy);
    next();
  });

  if (options.swaggerPath) {
    const config = new DocumentBuilder()
      .setTitle(options.swaggerTitle ?? 'Search Service')
      .setDescription('Crawler + búsqueda de sitios con microservicios')
      .setVersion('1.0')
      .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Access token de Auth0' })
      .addApiKey({ type: 'apiKey', in: 'header', name: 'Authorization', description: 'API Key de la cuenta' }, 'api-key')
      .build();
    SwaggerModule.setup(options.swaggerPath, app, SwaggerModule.createDocument(app, config));
  }

  const port = Number(process.env.PORT) || options.defaultPort;
  const host = process.env.HOST || '0.0.0.0';
  await app.listen(port, host);
  Logger.log(`Microservicio "${options.name}" escuchando en ${host}:${port}`, 'Bootstrap');
  return app;
}
