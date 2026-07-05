import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class GetInsightsTool implements Tool {
  private readonly logger = new Logger(GetInsightsTool.name);

  definition = {
    name: 'getInsights',
    description: 'Obtiene insights financieros: resumen, anomalías, pronóstico y recomendaciones',
    intent: IntentType.QUERY_INSIGHTS,
    parameters: ['days?'],
  };

  constructor(private supabase: SupabaseService) {}

  async execute(userId: string, params: Record<string, any>): Promise<ToolResult> {
    try {
      const now = new Date();
      let since: Date;
      let periodLabel: { days: number; monthName: string };

      if (params.year !== undefined && params.month !== undefined) {
        since = new Date(params.year, params.month, 1);
        const end = new Date(params.year, params.month + 1, 0, 23, 59, 59, 999);
        const diffMs = end.getTime() - since.getTime();
        const diffDays = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
        const monthName = new Date(params.year, params.month).toLocaleString('es-ES', { month: 'long', year: 'numeric' });
        periodLabel = { days: diffDays, monthName };
      } else if (params.days) {
        since = new Date();
        since.setDate(since.getDate() - params.days);
        periodLabel = { days: params.days, monthName: `últimos ${params.days} días` };
      } else {
        since = new Date(now.getFullYear(), now.getMonth(), 1);
        const monthName = now.toLocaleString('es-ES', { month: 'long', year: 'numeric' });
        periodLabel = { days: now.getDate(), monthName };
      }

      const [transactionsResult, budgetsResult] = await Promise.all([
        this.supabase.client
          .from('transactions')
          .select('*')
          .eq('user_id', userId)
          .gte('date', since.toISOString())
          .order('date', { ascending: false }),
        this.supabase.client
          .from('budgets')
          .select('*')
          .eq('user_id', userId),
      ]);

      if (transactionsResult.error) throw transactionsResult.error;
      if (budgetsResult.error) throw budgetsResult.error;

      const mapTx = (row: any) => ({
        id: row.id,
        amount: row.amount,
        description: row.description,
        type: row.type,
        categoryId: row.category_id,
        subcategoryId: row.subcategory_id,
        source: row.source,
        date: row.date,
        createdAt: row.created_at,
      });

      const transactions = (transactionsResult.data || []).map(mapTx);
      const budgets = (budgetsResult.data || []).map((row: any) => ({
        id: row.id,
        categoryId: row.category_id,
        subcategoryId: row.subcategory_id,
        amount: row.amount,
        year: row.year,
        month: row.month,
        createdAt: row.created_at,
      }));

      const totalIncome = transactions.filter((t: any) => t.type === 'income').reduce((s, t: any) => s + (t.amount || 0), 0);
      const totalExpenses = transactions.filter((t: any) => t.type === 'expense').reduce((s, t: any) => s + (t.amount || 0), 0);

      const byCategory: Record<string, number> = {};
      transactions.filter((t: any) => t.type === 'expense').forEach((t: any) => {
        byCategory[t.categoryId] = (byCategory[t.categoryId] || 0) + (t.amount || 0);
      });

      return {
        success: true,
        data: {
          period: { days: periodLabel.days, since: since.toISOString(), monthName: periodLabel.monthName },
          summary: { totalIncome, totalExpenses, balance: totalIncome - totalExpenses },
          expensesByCategory: byCategory,
          transactionsCount: transactions.length,
          budgets,
          transactions,
        },
      };
    } catch (error) {
      this.logger.error('Error getting insights:', error);
      return { success: false, error: 'Error al obtener insights' };
    }
  }
}
