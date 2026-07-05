import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { MonthlySummary } from '../../common/types';

@Injectable()
export class FinancialSummaryService {
  private readonly logger = new Logger(FinancialSummaryService.name);

  constructor(private supabase: SupabaseService) {}

  async getMonthlySummary(userId: string, year: number, month: number): Promise<MonthlySummary> {
    const startOfMonth = new Date(year, month, 1).toISOString();
    const endOfMonth = new Date(year, month + 1, 0, 23, 59, 59, 999).toISOString();

    const { data, error } = await this.supabase.client
      .from('transactions')
      .select('*')
      .eq('user_id', userId)
      .gte('date', startOfMonth)
      .lte('date', endOfMonth);

    if (error) throw error;

    const transactions = (data || []).map(row => ({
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

    const income = transactions.filter(t => t.type === 'income').reduce((sum, t) => sum + (t.amount || 0), 0);
    const expenses = transactions.filter(t => t.type === 'expense').reduce((sum, t) => sum + (t.amount || 0), 0);

    return {
      monthName: new Date(year, month).toLocaleString('es-ES', { month: 'long', year: 'numeric' }),
      totalIncome: income,
      totalExpenses: expenses,
      balance: income - expenses,
      transactionsCount: transactions.length,
      transactions,
    };
  }

  async getCategorySummary(userId: string, categoryId: string, year: number, month: number, categories: any[]): Promise<MonthlySummary & { categoryName: string }> {
    const startOfMonth = new Date(year, month, 1).toISOString();
    const endOfMonth = new Date(year, month + 1, 0, 23, 59, 59, 999).toISOString();

    const { data, error } = await this.supabase.client
      .from('transactions')
      .select('*')
      .eq('user_id', userId)
      .gte('date', startOfMonth)
      .lte('date', endOfMonth)
      .eq('category_id', categoryId);

    if (error) throw error;

    const transactions = (data || []).map(row => ({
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

    const categoryName = categories.find(c => c.id === categoryId)?.name || 'Desconocida';

    const income = transactions.filter(t => t.type === 'income').reduce((sum, t) => sum + (t.amount || 0), 0);
    const expenses = transactions.filter(t => t.type === 'expense').reduce((sum, t) => sum + (t.amount || 0), 0);

    return {
      monthName: new Date(year, month).toLocaleString('es-ES', { month: 'long', year: 'numeric' }),
      categoryName,
      totalIncome: income,
      totalExpenses: expenses,
      balance: income - expenses,
      transactionsCount: transactions.length,
      transactions,
    };
  }

  async getSubcategorySummary(userId: string, categoryId: string, subcategoryId: string, year: number, month: number, categories: any[]): Promise<MonthlySummary & { categoryName: string; subcategoryName: string }> {
    const startOfMonth = new Date(year, month, 1).toISOString();
    const endOfMonth = new Date(year, month + 1, 0, 23, 59, 59, 999).toISOString();

    const { data, error } = await this.supabase.client
      .from('transactions')
      .select('*')
      .eq('user_id', userId)
      .gte('date', startOfMonth)
      .lte('date', endOfMonth)
      .eq('category_id', categoryId)
      .eq('subcategory_id', subcategoryId);

    if (error) throw error;

    const transactions = (data || []).map(row => ({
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

    const category = categories.find(c => c.id === categoryId);
    const subcategoryName = category?.subcategories?.find((s: any) => s.id === subcategoryId)?.name || 'Desconocida';
    const categoryName = category?.name || 'Desconocida';

    const income = transactions.filter(t => t.type === 'income').reduce((sum, t) => sum + (t.amount || 0), 0);
    const expenses = transactions.filter(t => t.type === 'expense').reduce((sum, t) => sum + (t.amount || 0), 0);

    return {
      monthName: new Date(year, month).toLocaleString('es-ES', { month: 'long', year: 'numeric' }),
      categoryName,
      subcategoryName,
      totalIncome: income,
      totalExpenses: expenses,
      balance: income - expenses,
      transactionsCount: transactions.length,
      transactions,
    };
  }
}
