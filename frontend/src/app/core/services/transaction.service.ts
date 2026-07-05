import { Injectable } from '@angular/core';
import { StorageService } from './storage.service';
import { Transaction, Category, MonthlySummary } from '../models/models';
import { BehaviorSubject, Observable, map, take, Subscription, throwError, combineLatest, tap } from 'rxjs';
import { AuthService } from './auth.service';

@Injectable({
    providedIn: 'root'
})
export class TransactionService {
    private transactionsSubject = new BehaviorSubject<Transaction[]>([]);
    public transactions$ = this.transactionsSubject.asObservable();

    private categoriesSubject = new BehaviorSubject<Category[]>([]);
    public categories$ = this.categoriesSubject.asObservable();

    private authSubscription: Subscription | null = null;
    private dataSubscription: Subscription | null = null;
    private categoriesSubscription: Subscription | null = null;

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

        this.dataSubscription = this.storage.getTransactions().subscribe({
            next: transactions => {
                this.transactionsSubject.next(transactions);
            },
            error: err => console.error('TransactionService: Error syncing transactions:', err)
        });

        this.categoriesSubscription = this.storage.getCategories().subscribe({
            next: categories => {
                this.categoriesSubject.next(categories);
                this.initializeDefaultCategories(categories);
            },
            error: err => console.error('TransactionService: Error syncing categories:', err)
        });
    }

    private initializeDefaultCategories(categories: Category[]) {
        if (categories.length === 0) {
            const defaults = [
                { name: 'Ingresos', type: 'income', color: '#10b981' },
                { name: 'Gastos Esenciales', type: 'expense', color: '#f59e0b' },
                { name: 'Gastos Discrecionales', type: 'expense', color: '#f97316' },
                { name: 'Pago de Deudas', type: 'expense', color: '#ef4444' },
                { name: 'Ahorros', type: 'expense', color: '#14b8a6' },
                { name: 'Inversiones', type: 'expense', color: '#84cc16' }
            ];

            defaults.forEach((d, index) => {
                // Use a small timeout to avoid race conditions
                setTimeout(() => {
                    this.addCategory({
                        id: '',
                        name: d.name,
                        color: d.color,
                        icon: 'label',
                        type: d.type as any,
                        subcategories: []
                    }).pipe(take(1)).subscribe();
                }, index * 200);
            });
        }
    }

    private refreshTransactions() {
        this.storage.getTransactions().pipe(take(1)).subscribe({
            next: transactions => this.transactionsSubject.next(transactions),
            error: err => console.error('Error refreshing transactions:', err)
        });
    }

    private refreshCategories() {
        this.storage.getCategories().pipe(take(1)).subscribe({
            next: categories => {
                this.categoriesSubject.next(categories);
                this.initializeDefaultCategories(categories);
            },
            error: err => console.error('Error refreshing categories:', err)
        });
    }

    private stopDataSync(clearState = true) {
        if (this.dataSubscription) {
            this.dataSubscription.unsubscribe();
            this.dataSubscription = null;
        }
        if (this.categoriesSubscription) {
            this.categoriesSubscription.unsubscribe();
            this.categoriesSubscription = null;
        }
        if (clearState) {
            this.transactionsSubject.next([]);
            this.categoriesSubject.next([]);
        }
    }

    addTransaction(transaction: Transaction): Observable<Transaction> {
        return this.storage.saveTransaction(transaction).pipe(
            tap(() => this.refreshTransactions())
        );
    }

    updateTransaction(transaction: Transaction): Observable<Transaction> {
        return this.storage.saveTransaction(transaction).pipe(
            tap(() => this.refreshTransactions())
        );
    }

    deleteTransaction(id: string): Observable<void> {
        return this.storage.deleteTransaction(id).pipe(
            tap(() => this.refreshTransactions())
        );
    }

    addCategory(category: Category): Observable<Category> {
        const categories = this.categoriesSubject.value;
        if (categories.some(c => c.name.toLowerCase() === category.name.toLowerCase())) {
            return throwError(() => new Error(`Ya existe una categoría con el nombre "${category.name}"`));
        }
        return this.storage.saveCategory(category).pipe(
            tap(() => this.refreshCategories())
        );
    }

    updateCategory(category: Category): Observable<Category> {
        const categories = this.categoriesSubject.value;
        if (categories.some(c => c.id !== category.id && c.name.toLowerCase() === category.name.toLowerCase())) {
            return throwError(() => new Error(`Ya existe otra categoría con el nombre "${category.name}"`));
        }
        return this.storage.saveCategory(category).pipe(
            tap(() => this.refreshCategories())
        );
    }

    deleteCategory(id: string): Observable<void> {
        const hasTransactions = this.transactionsSubject.value.some(t => t.categoryId === id);
        if (hasTransactions) {
            return throwError(() => new Error('No se puede eliminar la categoría porque tiene transacciones asociadas.'));
        }
        return this.storage.deleteCategory(id).pipe(
            tap(() => {
                this.refreshCategories();
                this.refreshTransactions();
            })
        );
    }

    getMonthlySummary(year: number, month: number): Observable<MonthlySummary> {
        return combineLatest([this.transactions$, this.categories$]).pipe(
            map(([transactions, categories]: [Transaction[], Category[]]) => {
                const excludedIds = categories.filter((c: Category) => c.excludeFromBudget).map((c: Category) => c.id);

                const filtered = transactions.filter((t: Transaction) => {
                    const d = new Date(t.date);
                    return d.getFullYear() === year && d.getMonth() === month && !excludedIds.includes(t.categoryId);
                });

                const income = filtered
                    .filter(t => t.type === 'income')
                    .reduce((sum, t) => sum + Number(t.amount), 0);

                const expense = filtered
                    .filter(t => t.type === 'expense')
                    .reduce((sum, t) => sum + Number(t.amount), 0);

                return {
                    income,
                    expense,
                    balance: income - expense
                };
            })
        );
    }

    // Subcategory Management Methods
    addSubcategory(categoryId: string, subcategoryName: string): Observable<Category> {
        const categories = this.categoriesSubject.value;
        const category = categories.find(c => c.id === categoryId);

        if (!category) {
            throw new Error('Category not found');
        }

        const newSubcategory = {
            id: this.generateId(),
            name: subcategoryName,
            categoryId: categoryId
        };

        const updatedCategory = {
            ...category,
            subcategories: [...(category.subcategories || []), newSubcategory]
        };

        return this.storage.saveCategory(updatedCategory).pipe(
            tap(() => this.refreshCategories())
        );
    }

    updateSubcategory(categoryId: string, subcategoryId: string, newName: string): Observable<Category> {
        const categories = this.categoriesSubject.value;
        const category = categories.find(c => c.id === categoryId);

        if (!category) {
            throw new Error('Category not found');
        }

        const updatedSubcategories = (category.subcategories || []).map(sub =>
            sub.id === subcategoryId ? { ...sub, name: newName } : sub
        );

        const updatedCategory = {
            ...category,
            subcategories: updatedSubcategories
        };

        return this.storage.saveCategory(updatedCategory).pipe(
            tap(() => this.refreshCategories())
        );
    }

    deleteSubcategory(categoryId: string, subcategoryId: string): Observable<Category> {
        const hasTransactions = this.transactionsSubject.value.some(t => t.subcategoryId === subcategoryId);
        if (hasTransactions) {
            return throwError(() => new Error('No se puede eliminar la subcategoría porque tiene transacciones asociadas.'));
        }

        const categories = this.categoriesSubject.value;
        const category = categories.find(c => c.id === categoryId);

        if (!category) {
            return throwError(() => new Error('Categoría no encontrada.'));
        }

        const updatedSubcategories = (category.subcategories || []).filter(
            sub => sub.id !== subcategoryId
        );

        const updatedCategory = {
            ...category,
            subcategories: updatedSubcategories
        };

        return this.storage.saveCategory(updatedCategory).pipe(
            tap(() => this.refreshCategories())
        );
    }

    private generateId(): string {
        return Date.now().toString(36) + Math.random().toString(36).substr(2);
    }

    getPreviousBalance(year: number, month: number): Observable<number> {
        return combineLatest([this.transactions$, this.categories$]).pipe(
            map(([transactions, categories]: [Transaction[], Category[]]) => {
                const excludedIds = categories.filter((c: Category) => c.excludeFromBudget).map((c: Category) => c.id);

                return transactions.filter((t: Transaction) => {
                    const d = new Date(t.date);
                    const transactionDate = new Date(d.getFullYear(), d.getMonth(), 1);
                    const targetDate = new Date(year, month, 1);
                    return transactionDate < targetDate && !excludedIds.includes(t.categoryId);
                }).reduce((acc: number, t: Transaction) => t.type === 'income' ? acc + t.amount : acc - t.amount, 0);
            })
        );
    }
}
