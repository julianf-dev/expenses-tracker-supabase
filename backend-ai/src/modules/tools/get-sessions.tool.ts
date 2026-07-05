import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class GetSessionsTool implements Tool {
  private readonly logger = new Logger(GetSessionsTool.name);

  definition = {
    name: 'getSessions',
    description: 'Obtiene la sesión activa del usuario (para multi-turno en WhatsApp)',
    intent: IntentType.GENERAL_CHAT,
    parameters: ['channel?'],
  };

  constructor(private supabase: SupabaseService) {}

  async execute(userId: string, params: Record<string, any>): Promise<ToolResult> {
    try {
      const channel = params.channel || 'whatsapp';

      const { data, error } = await this.supabase.client
        .from('whatsapp_sessions')
        .select('*')
        .eq('user_id', userId)
        .eq('channel', channel)
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return { success: true, data: null, message: 'No hay sesión activa' };
      }

      return {
        success: true,
        data: {
          intent: data.intent,
          state: data.state,
          pendingData: data.pending_data,
          queryDetails: data.query_details,
          lastUpdate: data.last_update,
        },
      };
    } catch (error) {
      this.logger.error('Error getting session:', error);
      return { success: false, error: 'Error al obtener la sesión' };
    }
  }
}
