import { Injectable, Logger } from '@nestjs/common';
import { Tool, ToolResult } from './tool.interface';
import { IntentType } from '../../common/types';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class RecommendDebtStrategyTool implements Tool {
  private readonly logger = new Logger(RecommendDebtStrategyTool.name);

  definition = {
    name: 'recommendDebtStrategy',
    description: 'Recomienda la mejor estrategia de pago de deudas (snowball vs prioridad manual)',
    intent: IntentType.RECOMMEND_DEBT_STRATEGY,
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

      const debts = (debtsResult.data || []).map(mapDebt);
      const transactions = (transactionsResult.data || []).map((row: any) => ({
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

      if (debts.length === 0) {
        return {
          success: true,
          data: { message: 'No tienes deudas registradas. No se necesita una estrategia.' },
        };
      }

      const snowballResult = this.simulateStrategy(debts, 'snowball');
      const manualResult = this.simulateStrategy(debts, 'manual');

      const bestStrategy = snowballResult.totalMonths <= manualResult.totalMonths ? 'snowball' : 'manual';

      return {
        success: true,
        data: {
          recommendedStrategy: bestStrategy,
          snowball: {
            totalMonths: snowballResult.totalMonths,
            totalInterest: snowballResult.totalInterest,
          },
          manual: {
            totalMonths: manualResult.totalMonths,
            totalInterest: manualResult.totalInterest,
          },
          message: bestStrategy === 'snowball'
            ? `Te recomiendo la estrategia Bola de Nieve: pagarás todas tus deudas en ${snowballResult.totalMonths} meses con ${new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'USD' }).format(snowballResult.totalInterest)} en intereses.`
            : `Te recomiendo mantener tu orden manual: pagarás en ${manualResult.totalMonths} meses con ${new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'USD' }).format(manualResult.totalInterest)} en intereses.`,
        },
      };
    } catch (error) {
      this.logger.error('Error recommending debt strategy:', error);
      return { success: false, error: 'Error al recomendar estrategia de deudas' };
    }
  }

  private simulateStrategy(debts: any[], type: 'snowball' | 'manual'): { totalMonths: number; totalInterest: number } {
    const sorted = type === 'snowball'
      ? [...debts].sort((a, b) => a.currentBalance - b.currentBalance)
      : [...debts].sort((a, b) => a.priority - b.priority);

    let totalMonths = 0;
    let totalInterest = 0;
    const balances = sorted.map(d => d.currentBalance);
    const rates = sorted.map(d => (d.interestRate || 0) / 100 / 12);
    const payments = sorted.map(d => Math.max(d.minimumPayment || 0, d.suggestedPayment || 0));
    const freedPayments = new Array(sorted.length).fill(0);

    let anyRemaining = true;
    while (anyRemaining && totalMonths < 600) {
      anyRemaining = false;

      for (let i = 0; i < balances.length; i++) {
        if (balances[i] <= 0) continue;
        anyRemaining = true;

        const interest = balances[i] * rates[i];
        totalInterest += interest;
        balances[i] += interest;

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

    return { totalMonths, totalInterest };
  }
}
