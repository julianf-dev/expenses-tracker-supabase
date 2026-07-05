import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class DeleteSessionTool implements Tool {
  private readonly logger = new Logger(DeleteSessionTool.name);

  definition = {
    name: 'deleteSession',
    description: 'Elimina la sesión activa del usuario',
    intent: IntentType.GENERAL_CHAT,
    parameters: ['channel?'],
  };

  constructor(private supabase: SupabaseService) {}

  async execute(userId: string, params: Record<string, any>): Promise<ToolResult> {
    try {
      const channel = params.channel || 'whatsapp';

      const { error } = await this.supabase.client
        .from('whatsapp_sessions')
        .delete()
        .eq('user_id', userId)
        .eq('channel', channel);

      if (error) throw error;

      return { success: true, message: 'Sesión eliminada' };
    } catch (error) {
      this.logger.error('Error deleting session:', error);
      return { success: false, error: 'Error al eliminar la sesión' };
    }
  }
}
