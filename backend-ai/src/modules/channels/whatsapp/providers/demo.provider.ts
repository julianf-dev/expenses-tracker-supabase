import { Injectable, Logger } from '@nestjs/common';
import { ChannelMessage, ChannelResponse, ChannelType } from '../../../../common/types';
import { WhatsAppProvider } from './whatsapp-provider.interface';

@Injectable()
export class DemoProvider implements WhatsAppProvider {
  private readonly logger = new Logger(DemoProvider.name);

  normalize(webhookBody: any): ChannelMessage | null {
    const message = webhookBody?.message;
    if (!message?.text) return null;

    return {
      userId: '',
      text: message.text,
      channel: ChannelType.WHATSAPP,
      metadata: { phone: message.from || 'demo', messageId: 'demo-' + Date.now() },
    };
  }

  async send(phone: string, response: ChannelResponse): Promise<void> {
    this.logger.log(`[DEMO] WhatsApp to ${phone}: ${response.text}`);
  }

  getMessageId(webhookBody: any): string | null {
    return webhookBody?.message?.id || 'demo-' + Date.now();
  }
}
