
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule, ObserveInstrument } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
  });

  // Trust the proxy chain in front of the Render service.
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.set('trust proxy', 3);

  // Enable CORS for the Next.js frontend.
  app.enableCors({
    origin: [
      'http://localhost:3001',
      'http://127.0.0.1:3001',
       'https://www.bringyourownbite.com',
    ],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // Global request validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = process.env.PORT ?? 3000;

  await app.listen(port, '0.0.0.0');

  console.log(`BYOBite backend running on port ${port}`);
}

await bootstrap();
