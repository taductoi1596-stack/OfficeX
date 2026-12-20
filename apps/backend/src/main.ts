import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import helmet from 'helmet';
import * as compression from 'compression';
import * as cookieParser from 'cookie-parser';

async function bootstrap() {
  const isProd = process.env.NODE_ENV === 'production';
  const jwtSecret = process.env.JWT_SECRET || '';
  if (isProd && jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be set (>= 32 characters) in production.');
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: isProd ? ['log', 'error', 'warn'] : ['log', 'error', 'warn', 'debug', 'verbose'],
  });
  // Trust loopback proxy (Cloudflare Tunnel on 127.0.0.1) so req.ip & throttler reflect real client IPs
  app.set('trust proxy', 'loopback');

  const configService = app.get(ConfigService);
  const port = configService.get<number>('port') || 3000;
  const apiPrefix = configService.get<string>('apiPrefix') || 'api';
  const apiVersion = (configService.get<string>('apiVersion') || '1').replace(/^v/, '');
  const corsOrigins = configService.get<string[]>('cors.origins') || [];

  // Security
  app.use(helmet());
  app.enableCors(
    corsOrigins.length > 0
      ? { origin: corsOrigins, credentials: true }
      : { origin: false, credentials: false },
  );

  // Middlewares
  app.use(compression());
  app.use(cookieParser());

  // Global Prefix & Versioning
  app.setGlobalPrefix(apiPrefix);
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: apiVersion,
  });

  // Validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  await app.listen(port);
  console.log(`🚀 Application is running on: http://localhost:${port}/${apiPrefix}/v${apiVersion}`);
}
bootstrap();
