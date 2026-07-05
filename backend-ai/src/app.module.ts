import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppConfigModule } from './config/config.module';
import { ChannelsModule } from './modules/channels/channels.module';
import { ToolsModule } from './modules/tools/tools.module';
import { AiCoreModule } from './modules/ai-core/ai-core.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    AppConfigModule,
    ChannelsModule,
    ToolsModule,
    AiCoreModule,
  ],
})
export class AppModule {}
