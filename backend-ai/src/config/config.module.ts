import { Module, Global } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { SupabaseModule } from '../modules/supabase/supabase.module';
import { FinancialModule } from '../modules/financial/financial.module';
import { SupabaseAuthGuard } from '../common/guards/supabase-auth.guard';

@Global()
@Module({
  imports: [ConfigModule, SupabaseModule, FinancialModule],
  providers: [SupabaseAuthGuard],
  exports: [SupabaseModule, SupabaseAuthGuard],
})
export class AppConfigModule {}
