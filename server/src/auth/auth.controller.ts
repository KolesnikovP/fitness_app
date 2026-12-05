import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { type AuthResponse, type Credentials, credentialsSchema } from '@fitness/contracts';

import { ZodBody } from '../platform/http/zod-body';
import { Public } from './auth.guard';
import { AuthService } from './auth.service';

/** Ported from backend/internal/auth/handler.go. */
@Controller('auth')
@Public()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('signup')
  @HttpCode(201)
  signUp(@Body(ZodBody(credentialsSchema)) body: Credentials): Promise<AuthResponse> {
    return this.auth.signUp(body.email ?? '', body.password ?? '');
  }

  @Post('login')
  @HttpCode(200)
  logIn(@Body(ZodBody(credentialsSchema)) body: Credentials): Promise<AuthResponse> {
    return this.auth.logIn(body.email ?? '', body.password ?? '');
  }
}
