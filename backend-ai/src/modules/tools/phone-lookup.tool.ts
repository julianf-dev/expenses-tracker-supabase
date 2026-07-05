import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class PhoneLookupTool implements Tool {
  private readonly logger = new Logger(PhoneLookupTool.name);

  definition = {
    name: 'phoneLookup',
    description: 'Resuelve un número de teléfono a un userId',
    intent: IntentType.GENERAL_CHAT,
    parameters: ['phone'],
  };

  constructor(private supabase: SupabaseService) {}

  async execute(userId: string, params: Record<string, any>): Promise<ToolResult> {
    try {
      const { phone } = params;
      if (!phone) {
        return { success: false, error: 'El número de teléfono es requerido' };
      }

      let phoneClean = phone.replace(/\D/g, '');
      if (phoneClean.length === 10) {
        phoneClean = '1' + phoneClean;
      }

      const variants = [
        `+${phoneClean}`,
        phoneClean,
        `+${phoneClean.substring(1)}`,
        phoneClean.substring(1),
      ];

      for (const variant of variants) {
        const { data, error } = await this.supabase.client
          .from('phone_mappings')
          .select('*')
          .eq('phone', variant)
          .maybeSingle();

        if (error) throw error;

        if (data) {
          this.logger.log(`Phone ${phone} mapped to user ${data.user_id}`);
          return { success: true, data: { userId: data.user_id, phone: variant } };
        }
      }

      return { success: false, error: 'Número no vinculado' };
    } catch (error) {
      this.logger.error('Error looking up phone:', error);
      return { success: false, error: 'Error al buscar el teléfono' };
    }
  }
}
