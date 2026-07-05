import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { FinancialSummaryService } from '../financial/financial-summary.service';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class GetBalanceTool implements Tool {
  private readonly logger = new Logger(GetBalanceTool.name);

  definition = {
    name: 'getBalance',
    description: 'Obtiene el balance financiero del usuario (ingresos, gastos, balance)',
    intent: IntentType.QUERY_BALANCE,
    parameters: ['year?', 'month?', 'categoryId?', 'subcategoryId?'],
  };

  constructor(
    private summary: FinancialSummaryService,
    private supabase: SupabaseService,
  ) {}

  async execute(userId: string, params: Record<string, any>): Promise<ToolResult> {
    try {
      const now = new Date();
      const year = params.year ?? now.getFullYear();
      const month = params.month ?? now.getMonth();

      if (params.categoryId && params.subcategoryId) {
        const categories = await this.getCategories(userId);
        const cat = categories.find(c => c.id === params.categoryId);
        if (!cat) return { success: false, error: `No encontré la categoría indicada.` };
        const sub = cat.subcategories?.find((s: any) => s.id === params.subcategoryId);
        if (!sub) return { success: false, error: `No encontré la subcategoría indicada en "${cat.name}".` };
        const data = await this.summary.getSubcategorySummary(userId, params.categoryId, params.subcategoryId, year, month, categories);
        return { success: true, data };
      }

      if (params.categoryId) {
        const categories = await this.getCategories(userId);
        const cat = categories.find(c => c.id === params.categoryId);
        if (!cat) return { success: false, error: `No encontré la categoría "${params.categoryName || ''}". Revisa el nombre e intenta de nuevo.` };
        const data = await this.summary.getCategorySummary(userId, params.categoryId, year, month, categories);
        return { success: true, data };
      }

      const data = await this.summary.getMonthlySummary(userId, year, month);
      return { success: true, data };
    } catch (error) {
      this.logger.error('Error getting balance:', error);
      const message = (error as any)?.message || '';
      if (message.includes('index') || message.includes('FAILED_PRECONDITION')) {
        return { success: false, error: 'Falta crear un índice para esta consulta. Avísale al administrador.' };
      }
      return { success: false, error: `Error al obtener el balance: ${message}` };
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
