import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WhatsAppProvider } from './whatsapp-provider.interface';
import { MetaProvider } from './meta.provider';
import { DemoProvider } from './demo.provider';

type ProviderType = 'meta' | 'chatmybot' | 'demo';

@Injectable()
export class WhatsAppFactory {
  private readonly logger = new Logger(WhatsAppFactory.name);
  private provider: WhatsAppProvider;
  private providerType: ProviderType;

  constructor(private configService: ConfigService) {
    this.providerType = (this.configService.get<string>('WHATSAPP_PROVIDER') || 'demo') as ProviderType;
    this.logger.log(`WhatsApp provider: ${this.providerType}`);

    switch (this.providerType) {
      case 'meta':
        this.provider = new MetaProvider(this.configService);
        break;
      case 'chatmybot':
        throw new Error('Chatmybot provider not yet configured. Set CHATMYBOT_API_KEY in .env');
      default:
        this.provider = new DemoProvider();
        break;
    }
  }

  getProvider(): WhatsAppProvider {
    return this.provider;
  }

  getProviderType(): string {
    return this.providerType;
  }
}
