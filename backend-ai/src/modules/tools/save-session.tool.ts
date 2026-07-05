import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class SaveSessionTool implements Tool {
  private readonly logger = new Logger(SaveSessionTool.name);

  definition = {
    name: 'saveSession',
    description: 'Guarda el estado de una sesión multi-turno (WhatsApp)',
    intent: IntentType.GENERAL_CHAT,
    parameters: ['channel', 'data'],
  };

  constructor(private supabase: SupabaseService) {}

  async execute(userId: string, params: Record<string, any>): Promise<ToolResult> {
    try {
      const { channel = 'whatsapp', data } = params;

      const session = {
        user_id: userId,
        channel,
        intent: data?.intent,
        state: data?.state,
        pending_data: data?.pendingData || data?.pending_data,
        query_details: data?.queryDetails || data?.query_details,
        last_update: new Date().toISOString(),
      };

      const { error } = await this.supabase.client
        .from('whatsapp_sessions')
        .upsert(session, { onConflict: 'user_id,channel', ignoreDuplicates: false });

      if (error) throw error;

      return { success: true, message: 'Sesión guardada' };
    } catch (error) {
      this.logger.error('Error saving session:', error);
      return { success: false, error: 'Error al guardar la sesión' };
    }
  }
}
