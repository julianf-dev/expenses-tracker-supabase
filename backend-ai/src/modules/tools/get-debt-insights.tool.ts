import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class GetDebtInsightsTool implements Tool {
  private readonly logger = new Logger(GetDebtInsightsTool.name);

  definition = {
    name: 'getDebtInsights',
    description: 'Genera insights sobre las deudas del usuario y sugiere pagos extra',
    intent: IntentType.GET_DEBT_INSIGHTS,
    parameters: [],
  };

  constructor(private supabase: SupabaseService) {}

  async execute(userId: string, params: Record<string, any>): Promise<ToolResult> {
    try {
      const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();

      const [debtsResult, transactionsResult] = await Promise.all([
        this.supabase.client
          .from('debts')
          .select('*')
          .eq('user_id', userId)
          .order('priority', { ascending: true }),
        this.supabase.client
          .from('transactions')
          .select('*')
          .eq('user_id', userId)
          .gte('date', startOfMonth),
      ]);

      if (debtsResult.error) throw debtsResult.error;
      if (transactionsResult.error) throw transactionsResult.error;

      const mapDebt = (row: any) => ({
        id: row.id,
        name: row.name,
        totalAmount: row.total_amount,
        currentBalance: row.current_balance,
        interestRate: row.interest_rate,
        minimumPayment: row.minimum_payment,
        suggestedPayment: row.suggested_payment,
        priority: row.priority,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      });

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

      const debts = (debtsResult.data || []).map(mapDebt);
      const transactions = (transactionsResult.data || []).map(mapTx);

      if (debts.length === 0) {
        return {
          success: true,
          data: { message: 'No tienes deudas registradas. ¡Buen trabajo!' },
        };
      }

      const totalDebt = debts.reduce((sum: number, d: any) => sum + (d.currentBalance || 0), 0);
      const totalMinPayment = debts.reduce((sum: number, d: any) => sum + (d.minimumPayment || 0), 0);
      const totalSuggestedPayment = debts.reduce((sum: number, d: any) => sum + Math.max(d.minimumPayment || 0, d.suggestedPayment || 0), 0);
      const income = transactions.filter((t: any) => t.type === 'income').reduce((sum: number, t: any) => sum + (t.amount || 0), 0);
      const expenses = transactions.filter((t: any) => t.type === 'expense').reduce((sum: number, t: any) => sum + (t.amount || 0), 0);
      const available = Math.max(0, income - expenses - totalSuggestedPayment);

      const suggestedMonths = this.estimateMonths(debts, 'suggested');
      const minimumMonths = this.estimateMonths(debts, 'minimum');

      return {
        success: true,
        data: {
          totalDebt,
          totalMinimumPayment: totalMinPayment,
          totalSuggestedPayment,
          availableExtra: available,
          suggestedMonths,
          minimumMonths,
          debtCount: debts.length,
          canCoverMinimums: income - expenses >= totalMinPayment,
        },
      };
    } catch (error) {
      this.logger.error('Error getting debt insights:', error);
      return { success: false, error: 'Error al obtener insights de deudas' };
    }
  }

  private estimateMonths(debts: any[], mode: 'minimum' | 'suggested'): number {
    const sorted = [...debts].sort((a, b) => a.currentBalance - b.currentBalance);
    let totalMonths = 0;
    const balances = sorted.map(d => d.currentBalance);
    const rates = sorted.map(d => (d.interestRate || 0) / 100 / 12);
    const payments = sorted.map(d => mode === 'suggested'
      ? Math.max(d.minimumPayment || 0, d.suggestedPayment || 0)
      : (d.minimumPayment || 0)
    );

    let anyRemaining = true;
    const freedPayments = new Array(sorted.length).fill(0);

    while (anyRemaining && totalMonths < 600) {
      anyRemaining = false;

      for (let i = 0; i < balances.length; i++) {
        if (balances[i] <= 0) continue;
        anyRemaining = true;

        balances[i] += balances[i] * rates[i];
        let payment = payments[i] + freedPayments[i];
        payment = Math.min(payment, balances[i]);
        balances[i] -= payment;

        if (balances[i] <= 0) {
          const nextIdx = i + 1;
          if (nextIdx < sorted.length) {
            freedPayments[nextIdx] += payments[i] + freedPayments[i];
          }
        }
      }
      totalMonths++;
    }

    return totalMonths;
  }
}
