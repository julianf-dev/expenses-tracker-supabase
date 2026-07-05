import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class SupabaseService implements OnModuleInit {
  private readonly logger = new Logger(SupabaseService.name);
  private _client: SupabaseClient;

  constructor(private configService: ConfigService) {}

  onModuleInit() {
    const url = this.configService.get<string>('SUPABASE_URL');
    const serviceKey = this.configService.get<string>('SUPABASE_SERVICE_KEY');

    if (!url || !serviceKey) {
      this.logger.warn('SUPABASE_URL or SUPABASE_SERVICE_KEY not set — running in offline demo mode');
      return;
    }

    this._client = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    this.logger.log('Supabase client initialized');
  }

  get client(): SupabaseClient {
    return this._client;
  }

  get isConnected(): boolean {
    return !!this._client;
  }
}
