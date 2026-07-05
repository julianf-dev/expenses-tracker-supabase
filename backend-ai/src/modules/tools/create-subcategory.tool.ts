import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class CreateSubcategoryTool implements Tool {
  private readonly logger = new Logger(CreateSubcategoryTool.name);

  definition = {
    name: 'createSubcategory',
    description: 'Crea una nueva subcategoría dentro de una categoría existente',
    intent: IntentType.CREATE_SUBCATEGORY,
    parameters: ['categoryName', 'subcategoryName'],
  };

  constructor(private supabase: SupabaseService) {}

  async execute(userId: string, params: Record<string, any>): Promise<ToolResult> {
    try {
      const { categoryName, subcategoryName } = params;

      if (!categoryName || !subcategoryName) {
        return { success: false, error: 'Se requieren categoryName y subcategoryName' };
      }

      const { data: categories, error: catError } = await this.supabase.client
        .from('categories')
        .select('*')
        .eq('user_id', userId);

      if (catError) throw catError;

      const category = (categories || []).find(
        cat => cat.name.toLowerCase() === categoryName.toLowerCase(),
      );

      if (!category) {
        return { success: false, error: `No se encontró la categoría "${categoryName}"` };
      }

      const { data: existingSubs, error: subError } = await this.supabase.client
        .from('subcategories')
        .select('*')
        .eq('category_id', category.id);

      if (subError) throw subError;

      const duplicate = (existingSubs || []).find(
        (s: any) => s.name.toLowerCase() === subcategoryName.toLowerCase(),
      );
      if (duplicate) {
        return { success: false, error: `La subcategoría "${subcategoryName}" ya existe en "${categoryName}"` };
      }

      const { data, error: insertError } = await this.supabase.client
        .from('subcategories')
        .insert({
          category_id: category.id,
          name: subcategoryName,
          created_at: new Date().toISOString(),
        })
        .select('*')
        .single();

      if (insertError) throw insertError;

      this.logger.log(`Subcategory created: ${subcategoryName} in ${categoryName}`);
      return {
        success: true,
        data: { id: data.id, name: data.name, categoryId: data.category_id },
        message: `Subcategoría "${subcategoryName}" creada en "${categoryName}"`,
      };
    } catch (error) {
      this.logger.error('Error creating subcategory:', error);
      return { success: false, error: 'Error al crear la subcategoría' };
    }
  }
}
