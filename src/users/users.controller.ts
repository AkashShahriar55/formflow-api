import {
  Controller,
  Get,
  Put,
  Body,
  Request,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UsersService } from './users.service';
import { UpdateUserDto, ChangePasswordDto } from './dto/update-user.dto';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private usersService: UsersService) {}

  @Get('me')
  async getProfile(@Request() req) {
    const { password, passwordResetToken, passwordResetExpires, ...safe } = req.user;
    return safe;
  }

  @Put('me')
  async updateProfile(@Request() req, @Body() dto: UpdateUserDto) {
    const updated = await this.usersService.update(req.user.id, {
      ...(dto.name && { name: dto.name }),
      ...(dto.avatarUrl !== undefined && { avatarUrl: dto.avatarUrl }),
    });
    const { password, passwordResetToken, passwordResetExpires, ...safe } = updated;
    return safe;
  }

  @Put('me/password')
  async changePassword(@Request() req, @Body() dto: ChangePasswordDto) {
    const user = await this.usersService.findById(req.user.id);
    const valid = await user.validatePassword(dto.currentPassword);
    if (!valid) throw new UnauthorizedException('Current password is incorrect');

    const hashed = await bcrypt.hash(dto.newPassword, 10);
    await this.usersService.update(user.id, { password: hashed });
    return { message: 'Password updated successfully.' };
  }
}
