import { Body, Controller, Delete, Get, Patch, Put, Req, Res } from '@nestjs/common';
import { type Me, type UpdateMe, updateMeSchema } from '@fitness/contracts';
import type { Request, Response } from 'express';

import { AccountId } from '../auth/auth.guard';
import { sendImmutable } from '../platform/http/send-immutable';
import { imageType, readUploadedFile } from '../platform/http/upload';
import { ZodBody } from '../platform/http/zod-body';
import { UserService } from './user.service';

/** Ported from backend/internal/user/user.go and avatar.go. */
@Controller('users/me')
export class UserController {
  constructor(private readonly users: UserService) {}

  @Get()
  getMe(@AccountId() accountId: string): Promise<Me> {
    return this.users.me(accountId);
  }

  @Patch()
  update(@AccountId() accountId: string, @Body(ZodBody(updateMeSchema)) body: UpdateMe): Promise<Me> {
    return this.users.update(accountId, body);
  }

  /** Sets the caller's avatar, replacing any earlier one. The file is the "file" field of a multipart form. */
  @Put('avatar')
  async setAvatar(@AccountId() accountId: string, @Req() req: Request): Promise<Me> {
    const data = await readUploadedFile(req);
    return this.users.setAvatar(accountId, { contentType: imageType(data), data });
  }

  @Delete('avatar')
  removeAvatar(@AccountId() accountId: string): Promise<Me> {
    return this.users.removeAvatar(accountId);
  }

  /** The caller's avatar. Its URL changes whenever it does, so clients may cache it forever. */
  @Get('avatar')
  async avatar(@AccountId() accountId: string, @Res() res: Response): Promise<void> {
    sendImmutable(res, await this.users.avatar(accountId));
  }
}
