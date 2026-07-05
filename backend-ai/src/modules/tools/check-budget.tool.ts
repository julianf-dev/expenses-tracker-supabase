import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class CheckBudgetTool implements Tool {
  private readonly logger = new Logger(CheckBudgetTool.name);

  definition = {
    name: 'checkBudget',
    description: 'Verifica si un gasto excede el presupuesto de una categoría',
    intent: IntentType.GENERAL_CHAT,
    parameters: ['categoryId', 'subcategoryId?', 'amount'],
  };

  constructor(private supabase: SupabaseService) {}

  async execute(userId: string, params: Record<string, any>): Promise<ToolResult> {
    try {
      const { categoryId, subcategoryId, amount } = params;
      const year = new Date().getFullYear();
      const month = new Date().getMonth();

      let budgetQuery = this.supabase.client
        .from('budgets')
        .select('*')
        .eq('user_id', userId)
        .eq('category_id', categoryId);

      if (subcategoryId) {
        budgetQuery = budgetQuery.eq('subcategory_id', subcategoryId) as any;
      }

      const { data: budgets, error: budgetError } = await budgetQuery;

      if (budgetError) throw budgetError;

      const budget = budgets?.[0]?.amount || 0;

      if (budget === 0) {
        return { success: true, data: { hasBudget: false } };
      }

      const startOfMonth = new Date(year, month, 1).toISOString();

      let transQuery = this.supabase.client
        .from('transactions')
        .select('*')
        .eq('user_id', userId)
        .eq('category_id', categoryId)
        .eq('type', 'expense')
        .gte('date', startOfMonth);

      if (subcategoryId) {
        transQuery = transQuery.eq('subcategory_id', subcategoryId) as any;
      }

      const { data: transactions, error: transError } = await transQuery;

      if (transError) throw transError;

      const currentTotal = (transactions || []).reduce((sum, row) => sum + (row.amount || 0), 0);
      const newTotal = currentTotal + Number(amount);
      const percentage = Math.round((newTotal / budget) * 100);

      let alert: string | null = null;
      if (newTotal >= budget) {
        alert = `Has alcanzado el límite de $${budget} (llevas $${newTotal}, ${percentage}%)`;
      } else if (newTotal >= budget * 0.8) {
        alert = `Llevas el ${percentage}% del presupuesto ($${newTotal}/$${budget})`;
      }

      return {
        success: true,
        data: { hasBudget: true, budget, currentTotal, newTotal, percentage, alert },
      };
    } catch (error) {
      this.logger.error('Error checking budget:', error);
      return { success: false, error: 'Error al verificar el presupuesto' };
    }
  }
}
