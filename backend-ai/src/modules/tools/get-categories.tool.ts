import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class GetCategoriesTool implements Tool {
  private readonly logger = new Logger(GetCategoriesTool.name);

  definition = {
    name: 'getCategories',
    description: 'Obtiene todas las categorías del usuario con sus subcategorías',
    intent: IntentType.GENERAL_CHAT,
    parameters: [],
  };

  constructor(private supabase: SupabaseService) {}

  async execute(userId: string, params: Record<string, any>): Promise<ToolResult> {
    try {
      const { data: cats, error: catsError } = await this.supabase.client
        .from('categories')
        .select('*')
        .eq('user_id', userId);

      if (catsError) throw catsError;

      const { data: subs, error: subsError } = await this.supabase.client
        .from('subcategories')
        .select('*');

      if (subsError) throw subsError;

      const categories = (cats || []).map(cat => ({
        id: cat.id,
        name: cat.name,
        icon: cat.icon,
        color: cat.color,
        type: cat.type,
        excludeFromBudget: cat.exclude_from_budget,
        createdAt: cat.created_at,
        subcategories: (subs || [])
          .filter(s => s.category_id === cat.id)
          .map(s => ({ id: s.id, name: s.name, categoryId: s.category_id })),
      }));

      return {
        success: true,
        data: { categories, count: categories.length },
      };
    } catch (error) {
      this.logger.error('Error getting categories:', error);
      return { success: false, error: 'Error al obtener las categorías' };
    }
  }
}
