import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class CreateExpenseTool implements Tool {
  private readonly logger = new Logger(CreateExpenseTool.name);

  definition = {
    name: 'createExpense',
    description: 'Registra un gasto del usuario en Supabase',
    intent: IntentType.LOG_EXPENSE,
    parameters: ['amount', 'description', 'categoryId', 'subcategoryName?', 'date?', 'source?'],
  };

  constructor(private supabase: SupabaseService) {}

  async execute(userId: string, params: Record<string, any>): Promise<ToolResult> {
    try {
      const { amount, description, categoryId, subcategoryId, date, source = 'chat' } = params;

      this.logger.debug(`createExpense params: ${JSON.stringify(params)}`);

      const missing: string[] = [];
      if (!amount) missing.push('amount');
      if (!categoryId) missing.push('categoryId');
      if (missing.length > 0) {
        return { success: false, error: `Faltan campos requeridos: ${missing.join(', ')}` };
      }

      const finalDescription = description && String(description).trim() ? description : null;

      const transaction = {
        user_id: userId,
        amount: Number(amount),
        description: finalDescription,
        type: 'expense',
        category_id: categoryId,
        subcategory_id: subcategoryId || null,
        date: this.resolveDate(date).toISOString(),
        source,
        created_at: new Date().toISOString(),
      };

      const { data, error } = await this.supabase.client
        .from('transactions')
        .insert(transaction)
        .select('*')
        .single();

      if (error) throw error;

      this.logger.log(`Expense created: ${data.id} for user ${userId}`);

      return {
        success: true,
        data: {
          id: data.id,
          amount: data.amount,
          description: data.description,
          type: data.type,
          categoryId: data.category_id,
          subcategoryId: data.subcategory_id,
          date: data.date,
          source: data.source,
          createdAt: data.created_at,
        },
        message: `Gasto de $${amount} registrado  ${description ? `en "${description}" ` : ''}`,
      };
    } catch (error) {
      this.logger.error('Error creating expense:', error);
      return { success: false, error: 'Error al crear el gasto' };
    }
  }

  private resolveDate(date: any): Date {
    if (date == null || date === '') return new Date();
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) return new Date();

    const now = Date.now();
    const oneDay = 24 * 60 * 60 * 1000;
    const min = now - 7 * oneDay;
    const max = now + 30 * oneDay;

    if (parsed.getTime() < min || parsed.getTime() > max) {
      this.logger.warn(`Discarded out-of-range date from model (${date}), using current date instead`);
      return new Date();
    }
    return parsed;
  }
}
