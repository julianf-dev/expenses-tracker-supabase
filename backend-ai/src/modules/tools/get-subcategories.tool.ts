import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class GetSubcategoriesTool implements Tool {
  private readonly logger = new Logger(GetSubcategoriesTool.name);

  definition = {
    name: 'getSubcategories',
    description: 'Obtiene las subcategorías de una categoría específica',
    intent: IntentType.GENERAL_CHAT,
    parameters: ['categoryName?'],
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

      if (params.categoryName) {
        const category = categories.find(
          c => c.name.toLowerCase() === params.categoryName.toLowerCase(),
        );

        if (!category) {
          return { success: false, error: `No se encontró la categoría "${params.categoryName}"` };
        }

        return {
          success: true,
          data: {
            categoryName: category.name,
            subcategories: category.subcategories || [],
            count: (category.subcategories || []).length,
          },
        };
      }

      const allSubcategories = categories.map(c => ({
        categoryName: c.name,
        categoryId: c.id,
        subcategories: c.subcategories || [],
      }));

      return {
        success: true,
        data: { categories: allSubcategories },
      };
    } catch (error) {
      this.logger.error('Error getting subcategories:', error);
      return { success: false, error: 'Error al obtener las subcategorías' };
    }
  }
}
