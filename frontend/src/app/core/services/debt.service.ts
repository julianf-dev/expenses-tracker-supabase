import { Injectable } from '@angular/core';
import { StorageService } from './storage.service';
import { Debt, DebtProjection, DebtStrategyResult, DebtSummary } from '../models/models';
import { BehaviorSubject, Observable, combineLatest, map, Subscription, take, tap } from 'rxjs';
import { AuthService } from './auth.service';
import { TransactionService } from './transaction.service';

@Injectable({
    providedIn: 'root'
})
export class DebtService {
    private debtsSubject = new BehaviorSubject<Debt[]>([]);
    public debts$ = this.debtsSubject.asObservable();

    private authSubscription: Subscription | null = null;
    private debtSubscription: Subscription | null = null;

    constructor(
        private storage: StorageService,
        private auth: AuthService,
        private transactionService: TransactionService
    ) {
        this.init();
    }

    private init() {
        this.authSubscription = this.auth.user$.subscribe(user => {
            if (user) {
                this.startDataSync();
            } else {
                this.stopDataSync();
            }
        });
    }

    private startDataSync() {
        this.stopDataSync(false);
        this.debtSubscription = this.storage.getDebts().subscribe({
            next: debts => {
                this.debtsSubject.next(debts);
            },
            error: err => console.error('DebtService: Error syncing debts:', err)
        });
    }

    private refreshDebts() {
        this.storage.getDebts().pipe(take(1)).subscribe({
            next: debts => this.debtsSubject.next(debts),
            error: err => console.error('Error refreshing debts:', err)
        });
    }

    private stopDataSync(clearState = true) {
        if (this.debtSubscription) {
            this.debtSubscription.unsubscribe();
            this.debtSubscription = null;
        }
        if (clearState) {
            this.debtsSubject.next([]);
        }
    }

    addDebt(debt: Debt): Observable<Debt> {
        return this.storage.saveDebt(debt).pipe(
            tap(() => this.refreshDebts())
        );
    }

    updateDebt(debt: Debt): Observable<Debt> {
        return this.storage.saveDebt(debt).pipe(
            tap(() => this.refreshDebts())
        );
    }

    deleteDebt(id: string): Observable<void> {
        return this.storage.deleteDebt(id).pipe(
            tap(() => this.refreshDebts())
        );
    }

    getDebtSummary(): Observable<DebtSummary> {
        return combineLatest([
            this.debts$,
            this.transactionService.transactions$,
            this.transactionService.categories$
        ]).pipe(
            map(([debts, transactions, categories]) => {
                const totalBalance = debts.reduce((sum, d) => sum + d.currentBalance, 0);
                const totalMinimumPayment = debts.reduce((sum, d) => sum + d.minimumPayment, 0);
                const totalSuggestedPayment = debts.reduce((sum, d) => sum + Math.max(d.minimumPayment, d.suggestedPayment || 0), 0);

                const now = new Date();
                const month = now.getMonth();
                const year = now.getFullYear();

                const monthTransactions = transactions.filter(t => {
                    const d = new Date(t.date);
                    return d.getFullYear() === year && d.getMonth() === month;
                });

                const incomeCatIds = categories.filter(c => c.type === 'income').map(c => c.id);
                const totalIncome = monthTransactions
                    .filter(t => t.type === 'income' && incomeCatIds.includes(t.categoryId))
                    .reduce((sum, t) => sum + t.amount, 0);

                const expenseCatIds = categories.filter(c => !c.excludeFromBudget).map(c => c.id);
                const totalExpenses = monthTransactions
                    .filter(t => t.type === 'expense' && expenseCatIds.includes(t.categoryId))
                    .reduce((sum, t) => sum + t.amount, 0);

                const extraPaymentAvailable = Math.max(0, totalIncome - totalExpenses - totalSuggestedPayment);

                const estimatedMonthsFree = this.estimateMonthsFree(debts);

                return {
                    totalBalance,
                    totalMinimumPayment,
                    totalSuggestedPayment,
                    extraPaymentAvailable,
                    estimatedMonthsFree
                };
            })
        );
    }

    calculateSnowball(debts: Debt[]): DebtStrategyResult {
        const sorted = [...debts].sort((a, b) => a.currentBalance - b.currentBalance);
        return this.calculateStrategy(sorted, 'snowball');
    }

    calculateManual(debts: Debt[]): DebtStrategyResult {
        const sorted = [...debts].sort((a, b) => a.priority - b.priority);
        return this.calculateStrategy(sorted, 'manual');
    }

    private calculateStrategy(sortedDebts: Debt[], type: 'snowball' | 'manual'): DebtStrategyResult {
        const monthlyPayments = sortedDebts.map(d => Math.max(d.minimumPayment, d.suggestedPayment || 0));

        const balances = sortedDebts.map(d => d.currentBalance);
        const monthlyRates = sortedDebts.map(d => d.interestRate / 100 / 12);
        const minPayments = sortedDebts.map(d => d.minimumPayment);

        const monthsForDebt = new Array(sortedDebts.length).fill(0);
        const interestForDebt = new Array(sortedDebts.length).fill(0);

        let months = 0;
        let anyRemaining = true;

        // Track payments freed up from paid-off debts (cascade)
        const freedPayments = new Array(sortedDebts.length).fill(0);

        while (anyRemaining && months < 600) {
            anyRemaining = false;

            for (let i = 0; i < balances.length; i++) {
                if (balances[i] <= 0) continue;
                anyRemaining = true;

                const interest = balances[i] * monthlyRates[i];
                interestForDebt[i] += interest;
                balances[i] += interest;

                // Payment = minPayment + freedPayments from paid-off debts
                let payment = monthlyPayments[i];
                if (freedPayments[i] > 0) {
                    payment += freedPayments[i];
                }
                payment = Math.min(payment, balances[i]);

                balances[i] -= payment;

                if (balances[i] <= 0) {
                    monthsForDebt[i] = months + 1;
                    // Cascade freed amount to next debt
                    const nextIdx = type === 'snowball'
                        ? this.findNextActiveSnowball(balances, i)
                        : this.findNextActiveManual(balances, i);
                    if (nextIdx !== -1) {
                        freedPayments[nextIdx] += monthlyPayments[i] + (freedPayments[i] || 0);
                    }
                }
            }
            months++;
        }

        const projections: DebtProjection[] = [];
        let totalInterestPaid = 0;

        for (let i = 0; i < sortedDebts.length; i++) {
            const d = sortedDebts[i];
            const payoffDate = new Date();
            payoffDate.setMonth(payoffDate.getMonth() + (monthsForDebt[i] || months));

            const minOnlyInterest = this.calculateSingleMinimumOnly(d);
            const interestSaved = Math.max(0, minOnlyInterest - (interestForDebt[i] || 0));

            projections.push({
                debtId: d.id,
                debtName: d.name,
                monthsToPayoff: monthsForDebt[i] || months,
                estimatedPayoffDate: payoffDate,
                totalInterestPaid: interestForDebt[i] || 0,
                interestSavedVsMinimum: interestSaved,
                progressPercent: d.currentBalance > 0
                    ? ((d.currentBalance - Math.max(0, balances[i])) / d.currentBalance) * 100
                    : 100
            });

            totalInterestPaid += interestForDebt[i] || 0;
        }

        const totalMinInterest = sortedDebts.reduce((sum, d) => sum + this.calculateSingleMinimumOnly(d), 0);
        const interestSaved = Math.max(0, totalMinInterest - totalInterestPaid);

        return {
            type,
            totalMonths: months,
            totalInterestPaid,
            interestSaved,
            projections
        };
    }

    private findNextActiveSnowball(balances: number[], fromIdx: number): number {
        for (let i = fromIdx + 1; i < balances.length; i++) {
            if (balances[i] > 0) return i;
        }
        return -1;
    }

    private findNextActiveManual(balances: number[], fromIdx: number): number {
        for (let i = fromIdx + 1; i < balances.length; i++) {
            if (balances[i] > 0) return i;
        }
        return -1;
    }

    private calculateSingleMinimumOnly(debt: Debt): number {
        let balance = debt.currentBalance;
        const rate = debt.interestRate / 100 / 12;
        let totalInterest = 0;
        let months = 0;

        while (balance > 0 && months < 1200) {
            const interest = balance * rate;
            totalInterest += interest;
            balance += interest;
            const payment = Math.min(debt.minimumPayment, balance);
            balance -= payment;
            months++;
        }
        return totalInterest;
    }

    private estimateMonthsFree(debts: Debt[]): number {
        if (debts.length === 0) return 0;
        const totalBalance = debts.reduce((sum, d) => sum + d.currentBalance, 0);
        const totalPayment = debts.reduce((sum, d) => sum + Math.max(d.minimumPayment, d.suggestedPayment || 0), 0);
        if (totalPayment <= 0) return 999;

        // Rough estimate using total balance / total monthly payment
        return Math.ceil(totalBalance / totalPayment);
    }
}
