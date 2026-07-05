import { ChannelMessage, ChannelResponse } from '../../../../common/types';

export interface WhatsAppProvider {
  normalize(webhookBody: any): ChannelMessage | null;
  send(phone: string, response: ChannelResponse): Promise<void>;
  getMessageId(webhookBody: any): string | null;
}
