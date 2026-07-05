import { Module } from '@nestjs/common';
import { WhatsAppController } from './whatsapp.controller';
import { WhatsAppFactory } from './providers/whatsapp-factory';
import { AiCoreModule } from '../../ai-core/ai-core.module';
import { ToolsModule } from '../../tools/tools.module';

@Module({
  imports: [AiCoreModule, ToolsModule],
  controllers: [WhatsAppController],
  providers: [WhatsAppFactory],
  exports: [WhatsAppFactory],
})
export class WhatsAppModule {}
