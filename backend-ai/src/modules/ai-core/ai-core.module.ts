import { Module } from '@nestjs/common';
import { QuotaManager } from './quota-manager.service';
import { ConfigModule } from '@nestjs/config';
import { AiCoreService } from './ai-core.service';
import { AiProviderService } from './ai-provider.service';
import { PromptBuilder } from './prompt-builder.service';
import { ToolExecutor } from './tool-executor.service';
import { ChannelRouter } from '../channels/channel-router.service';
import { SupabaseModule } from '../supabase/supabase.module';
import { ToolsModule } from '../tools/tools.module';

@Module({
  imports: [ConfigModule, SupabaseModule, ToolsModule],
  providers: [AiCoreService, AiProviderService, PromptBuilder, ToolExecutor, ChannelRouter, QuotaManager],
  exports: [AiCoreService, ChannelRouter, AiProviderService],
})
export class AiCoreModule {}
