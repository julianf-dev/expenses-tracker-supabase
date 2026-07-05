import { Module, Global } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { SupabaseModule } from '../supabase/supabase.module';
import { FinancialSummaryService } from './financial-summary.service';

@Global()
@Module({
  imports: [ConfigModule, SupabaseModule],
  providers: [FinancialSummaryService],
  exports: [FinancialSummaryService],
})
export class FinancialModule {}
