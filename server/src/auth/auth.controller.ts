import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { type AuthResponse, type EmailAndPassword, emailAndPasswordSchema } from '@fitness/contracts';

import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { Public } from '../common/decorators/public.decorator';
import { AuthService } from './auth.service';

/** Sign-up and login: the routes that need no token. */
@Controller('auth')
@Public()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('signup')
  signUp(@Body(new ZodValidationPipe(emailAndPasswordSchema)) body: EmailAndPassword): Promise<AuthResponse> {
    return this.auth.signUp(body.email ?? '', body.password ?? '');
  }

  // Logging in creates no resource, so it answers 200, not the 201 Nest gives a POST.
  @Post('login')
  @HttpCode(HttpStatus.OK)
  logIn(@Body(new ZodValidationPipe(emailAndPasswordSchema)) body: EmailAndPassword): Promise<AuthResponse> {
    return this.auth.logIn(body.email ?? '', body.password ?? '');
  }
}
