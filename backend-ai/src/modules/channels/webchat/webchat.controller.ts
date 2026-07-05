import { Controller, Post, Body, UseGuards, Req, HttpCode, HttpStatus, BadRequestException, Logger } from '@nestjs/common';
import { SupabaseAuthGuard } from '../../../common/guards/supabase-auth.guard';
import { ChannelRouter } from '../channel-router.service';
import { WebChatAdapter } from './webchat.adapter';

@Controller('chat')
export class WebChatController {
  private readonly logger = new Logger(WebChatController.name);

  constructor(
    private channelRouter: ChannelRouter,
    private webChatAdapter: WebChatAdapter,
  ) {}

  @Post('message')
  @HttpCode(HttpStatus.OK)
  @UseGuards(SupabaseAuthGuard)
  async chat(@Body('message') message: string, @Req() req: any) {
    const userId = req.user?.uid;

    if (!message || message.trim().length === 0) {
      throw new BadRequestException('El mensaje no puede estar vacío');
    }

    const normalized = this.webChatAdapter.normalize(userId, message);
    const response = await this.channelRouter.route(normalized);
    return this.webChatAdapter.formatResponse(response);
  }
}
