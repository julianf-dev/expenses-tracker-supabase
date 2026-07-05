import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class UpdateBudgetTool implements Tool {
  private readonly logger = new Logger(UpdateBudgetTool.name);

  definition = {
    name: 'updateBudget',
    description: 'Crea o actualiza un presupuesto para una categoría o subcategoría',
    intent: IntentType.UPDATE_BUDGET,
    parameters: ['categoryId', 'amount', 'subcategoryId?', 'year?', 'month?'],
  };

  constructor(private supabase: SupabaseService) {}

  async execute(userId: string, params: Record<string, any>): Promise<ToolResult> {
    try {
      const { categoryId, subcategoryId, amount, year, month } = params;

      if (!categoryId || !amount) {
        return { success: false, error: 'Faltan campos requeridos: categoryId, amount' };
      }

      let query = this.supabase.client
        .from('budgets')
        .select('*')
        .eq('user_id', userId)
        .eq('category_id', categoryId);

      if (subcategoryId) {
        query = query.eq('subcategory_id', subcategoryId) as any;
      } else {
        query = query.is('subcategory_id', null) as any;
      }

      const { data: existing, error: findError } = await query;

      if (findError) throw findError;

      if (existing && existing.length > 0) {
        const docId = existing[0].id;
        const { error: updateError } = await this.supabase.client
          .from('budgets')
          .update({ amount: Number(amount) })
          .eq('id', docId);

        if (updateError) throw updateError;

        this.logger.log(`Budget updated: ${docId}`);
        return {
          success: true,
          data: { id: docId, categoryId, subcategoryId, amount },
          message: `Presupuesto actualizado a $${amount}`,
        };
      }

      const { data, error: insertError } = await this.supabase.client
        .from('budgets')
        .insert({
          user_id: userId,
          category_id: categoryId,
          subcategory_id: subcategoryId || null,
          amount: Number(amount),
          year: year || null,
          month: month || null,
          created_at: new Date().toISOString(),
        })
        .select('*')
        .single();

      if (insertError) throw insertError;

      this.logger.log(`Budget created: ${data.id}`);
      return {
        success: true,
        data: { id: data.id, categoryId, subcategoryId, amount },
        message: `Presupuesto de $${amount} creado`,
      };
    } catch (error) {
      this.logger.error('Error updating budget:', error);
      return { success: false, error: 'Error al actualizar el presupuesto' };
    }
  }
}
