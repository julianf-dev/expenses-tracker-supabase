import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChannelMessage, ChannelResponse, ChannelType } from '../../../../common/types';
import { WhatsAppProvider } from './whatsapp-provider.interface';

@Injectable()
export class MetaProvider implements WhatsAppProvider {
  private readonly logger = new Logger(MetaProvider.name);
  private readonly API_URL = 'https://graph.facebook.com/v21.0';

  constructor(private configService: ConfigService) {}

  private getConfigValue(key: string): string | undefined {
    const value = this.configService.get<string>(key);
    return value?.trim().replace(/^"|"$/g, '');
  }

  normalize(webhookBody: any): ChannelMessage | null {
    const entry = webhookBody.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;
    const message = value?.messages?.[0];

    if (!message) return null;

    const phone = message.from;
    const text = message.text?.body;
    if (!text) return null;

    return {
      userId: '',
      text,
      channel: ChannelType.WHATSAPP,
      metadata: { phone, messageId: message.id, timestamp: message.timestamp },
    };
  }

  async send(phone: string, response: ChannelResponse): Promise<void> {
    const token = this.getConfigValue('WHATSAPP_ACCESS_TOKEN');
    const phoneId = this.getConfigValue('WHATSAPP_PHONE_ID');

    if (!token || !phoneId) {
      this.logger.error('Missing Meta config: WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_ID');
      return;
    }

    try {
      const res = await fetch(`${this.API_URL}/${phoneId}/messages`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: phone,
          type: 'text',
          text: { body: response.text },
        }),
      });

      const payload = await res.text();
      if (!res.ok) {
        this.logger.error(`Meta API error (${res.status}): ${payload}`);
        return;
      }
      this.logger.log(`WhatsApp sent via Meta: ${payload}`);
    } catch (error) {
      this.logger.error('Error sending via Meta:', error);
    }
  }

  getMessageId(webhookBody: any): string | null {
    return webhookBody.entry?.[0]?.changes?.[0]?.value?.messages?.[0]?.id || null;
  }
}
