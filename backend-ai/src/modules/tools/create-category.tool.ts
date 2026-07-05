import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class CreateCategoryTool implements Tool {
  private readonly logger = new Logger(CreateCategoryTool.name);

  definition = {
    name: 'createCategory',
    description: 'Crea una nueva categoría de transacción para el usuario',
    intent: IntentType.CREATE_CATEGORY,
    parameters: ['name', 'icon?', 'color?'],
  };

  constructor(private supabase: SupabaseService) {}

  async execute(userId: string, params: Record<string, any>): Promise<ToolResult> {
    try {
      const { name, icon = '📁', color = '#6B7280' } = params;

      if (!name) {
        return { success: false, error: 'El nombre de la categoría es requerido' };
      }

      const { data, error } = await this.supabase.client
        .from('categories')
        .insert({
          user_id: userId,
          name,
          icon,
          color,
          created_at: new Date().toISOString(),
        })
        .select('*')
        .single();

      if (error) throw error;

      this.logger.log(`Category created: ${data.id}`);
      return {
        success: true,
        data: { id: data.id, name, icon, color, subcategories: [] },
        message: `Categoría "${name}" creada`,
      };
    } catch (error) {
      this.logger.error('Error creating category:', error);
      return { success: false, error: 'Error al crear la categoría' };
    }
  }
}
