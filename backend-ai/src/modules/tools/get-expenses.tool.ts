import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class GetExpensesTool implements Tool {
  private readonly logger = new Logger(GetExpensesTool.name);

  definition = {
    name: 'getExpenses',
    description: 'Obtiene los gastos del usuario filtrados por período y/o categoría',
    intent: IntentType.QUERY_EXPENSES,
    parameters: ['year?', 'month?', 'categoryId?', 'limit?'],
  };

  constructor(private supabase: SupabaseService) {}

  async execute(userId: string, params: Record<string, any>): Promise<ToolResult> {
    try {
      const now = new Date();
      const year = params.year ?? now.getFullYear();
      const month = params.month ?? now.getMonth();
      const limit = params.limit ?? 50;

      if (params.categoryId || params.subcategoryId) {
        const categories = await this.getCategories(userId);
        if (params.categoryId) {
          const cat = categories.find(c => c.id === params.categoryId);
          if (!cat) {
            return { success: false, error: `No encontré la categoría "${params.categoryName || ''}". Revisa el nombre e intenta de nuevo.` };
          }
          if (params.subcategoryId) {
            const sub = cat.subcategories?.find((s: any) => s.id === params.subcategoryId);
            if (!sub) {
              return { success: false, error: `No encontré la subcategoría "${params.subcategoryName || ''}" en "${cat.name}".` };
            }
          }
        }
      }

      const startOfMonth = new Date(year, month, 1).toISOString();
      const endOfMonth = new Date(year, month + 1, 0, 23, 59, 59, 999).toISOString();

      let query = this.supabase.client
        .from('transactions')
        .select('*')
        .eq('user_id', userId)
        .eq('type', 'expense')
        .gte('date', startOfMonth)
        .lte('date', endOfMonth)
        .order('date', { ascending: false })
        .limit(limit);

      if (params.categoryId) {
        query = query.eq('category_id', params.categoryId) as any;
      }
      if (params.subcategoryId) {
        query = query.eq('subcategory_id', params.subcategoryId) as any;
      }

      const { data, error } = await query;

      if (error) throw error;

      const expenses = (data || []).map(row => ({
        id: row.id,
        amount: row.amount,
        description: row.description,
        type: row.type,
        categoryId: row.category_id,
        subcategoryId: row.subcategory_id,
        source: row.source,
        date: row.date,
        createdAt: row.created_at,
      }));

      const total = expenses.reduce((sum, t: any) => sum + (t.amount || 0), 0);

      return {
        success: true,
        data: {
          expenses,
          total,
          count: expenses.length,
          period: { year, month },
        },
      };
    } catch (error) {
      this.logger.error('Error getting expenses:', error);
      return { success: false, error: 'Error al obtener los gastos' };
    }
  }

  private async getCategories(userId: string): Promise<any[]> {
    const { data: cats } = await this.supabase.client
      .from('categories')
      .select('*')
      .eq('user_id', userId);

    const { data: subs } = await this.supabase.client
      .from('subcategories')
      .select('*');

    return (cats || []).map(cat => ({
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
  }
}
