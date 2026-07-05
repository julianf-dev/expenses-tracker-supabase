import { Controller, Get, Post, Body, Query, HttpCode, HttpStatus, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChannelRouter } from '../channel-router.service';
import { WhatsAppFactory } from './providers/whatsapp-factory';
import { PhoneLookupTool } from '../../tools/phone-lookup.tool';
import { GetSessionsTool } from '../../tools/get-sessions.tool';

@Controller('whatsapp')
export class WhatsAppController {
  private readonly logger = new Logger(WhatsAppController.name);
  private processedMessageIds = new Set<string>();

  constructor(
    private configService: ConfigService,
    private channelRouter: ChannelRouter,
    private whatsappFactory: WhatsAppFactory,
    private phoneLookup: PhoneLookupTool,
    private getSessions: GetSessionsTool,
  ) {}

  private get provider() {
    return this.whatsappFactory.getProvider();
  }

  @Get('webhook')
  verifyWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ) {
    if (this.whatsappFactory.getProviderType() !== 'meta') {
      this.logger.log('Webhook verification skipped — provider is not Meta');
      return challenge || 'Accepted';
    }

    const verifyToken = this.configService.get<string>('WHATSAPP_VERIFY_TOKEN');
    if (mode === 'subscribe' && token === verifyToken) {
      return challenge;
    }
    return 'Verification failed';
  }

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  async handleIncoming(@Body() body: any) {
    const messageId = this.provider.getMessageId(body);
    if (!messageId) {
      this.logger.log('Webhook ignorado: no contiene mensaje');
      return 'Not a message event';
    }

    if (this.processedMessageIds.has(messageId)) {
      this.logger.warn(`Mensaje duplicado ignorado: ${messageId}`);
      return 'Already processed';
    }
    this.processedMessageIds.add(messageId);
    setTimeout(() => this.processedMessageIds.delete(messageId), 10 * 60 * 1000);

    this.processInBackground(body).catch(err =>
      this.logger.error('Fatal error in background processing:', err),
    );

    return 'Accepted';
  }

  private async processInBackground(body: any) {
    const normalized = this.provider.normalize(body);
    if (!normalized) {
      this.logger.warn('No se pudo normalizar el webhook de WhatsApp');
      return;
    }

    const phone = normalized.metadata.phone;
    this.logger.log(`Processing message from ${phone}: "${normalized.text}"`);

    const phoneResult = await this.phoneLookup.execute('', { phone });
    if (!phoneResult.success) {
      this.logger.warn(`Número no vinculado: ${phone}`);
      await this.provider.send(phone, {
        text: 'Tu numero no esta vinculado. Hazlo desde la web.',
        status: 'error' as any,
      });
      return;
    }

    const userId = phoneResult.data.userId;
    this.logger.log(`Usuario vinculado encontrado: ${userId}`);

    const sessionResult = await this.getSessions.execute(userId, { channel: 'whatsapp' });
    if (sessionResult.data) {
      normalized.metadata.session = sessionResult.data;
      this.logger.log('Sesión previa cargada para WhatsApp');
    }

    normalized.userId = userId;

    const response = await this.channelRouter.route(normalized);
    this.logger.log(`Respuesta generada: status=${response.status}`);

    await this.provider.send(phone, response);
  }
}
