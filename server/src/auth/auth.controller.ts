import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { type AuthResponse, type EmailAndPassword, emailAndPasswordSchema } from '@fitness/contracts';

import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { Public } from '../common/decorators/public.decorator';
import { AuthService } from './auth.service';

/** Ported from backend/internal/auth/handler.go. */
@Controller('auth')
@Public()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('signup')
  @HttpCode(201)
  signUp(@Body(new ZodValidationPipe(emailAndPasswordSchema)) body: EmailAndPassword): Promise<AuthResponse> {
    return this.auth.signUp(body.email ?? '', body.password ?? '');
  }

  @Post('login')
  @HttpCode(200)
  logIn(@Body(new ZodValidationPipe(emailAndPasswordSchema)) body: EmailAndPassword): Promise<AuthResponse> {
    return this.auth.logIn(body.email ?? '', body.password ?? '');
  }
}
