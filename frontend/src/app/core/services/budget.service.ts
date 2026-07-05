import { Injectable } from '@angular/core';
import { StorageService } from './storage.service';
import { BudgetItem } from '../models/models';
import { BehaviorSubject, Observable, map, take, Subscription, tap } from 'rxjs';
import { AuthService } from './auth.service';

@Injectable({
    providedIn: 'root'
})
export class BudgetService {
    private budgetsSubject = new BehaviorSubject<BudgetItem[]>([]);
    public budgets$ = this.budgetsSubject.asObservable();

    private authSubscription: Subscription | null = null;
    private budgetSubscription: Subscription | null = null;

    constructor(private storage: StorageService, private auth: AuthService) {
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
        this.budgetSubscription = this.storage.getBudgets().subscribe({
            next: budgets => {
                this.budgetsSubject.next(budgets);
            },
            error: err => console.error('BudgetService: Error syncing budgets:', err)
        });
    }

    private refreshBudgets() {
        this.storage.getBudgets().pipe(take(1)).subscribe({
            next: budgets => this.budgetsSubject.next(budgets),
            error: err => console.error('Error refreshing budgets:', err)
        });
    }

    private stopDataSync(clearState = true) {
        if (this.budgetSubscription) {
            this.budgetSubscription.unsubscribe();
            this.budgetSubscription = null;
        }
        if (clearState) {
            this.budgetsSubject.next([]);
        }
    }

    deleteBudget(id: string): Observable<void> {
        return this.storage.deleteBudget(id).pipe(
            tap(() => this.refreshBudgets())
        );
    }

    getBudgetForMonth(year: number, month: number): Observable<BudgetItem[]> {
        return this.budgets$.pipe(
            map(budgets => {
                // Priority: Specific Month/Year > Annual (Year, no Month)
                const annualBudgets = budgets.filter(b => b.year === year && b.month === undefined);
                const monthlyBudgets = budgets.filter(b => b.year === year && b.month === month);

                const result = new Map<string, BudgetItem>();

                // Apply in increasing priority order
                annualBudgets.forEach(b => result.set(b.subcategoryId, b));
                monthlyBudgets.forEach(b => result.set(b.subcategoryId, b));

                return Array.from(result.values());
            })
        );
    }

    saveSubcategoryBudget(categoryId: string, subcategoryId: string, amount: number, year?: number, month?: number): Observable<BudgetItem> {
        const budgets = this.budgetsSubject.value;
        const existing = budgets.find(b =>
            b.categoryId === categoryId &&
            b.subcategoryId === subcategoryId &&
            b.year === year &&
            b.month === month
        );

        const budget: BudgetItem = {
            id: existing ? existing.id : '',
            categoryId,
            subcategoryId,
            amount,
            year,
            month
        };

        return this.storage.saveBudget(budget).pipe(
            tap(() => this.refreshBudgets())
        );
    }
}
