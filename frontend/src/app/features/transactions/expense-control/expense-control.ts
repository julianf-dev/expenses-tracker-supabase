import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { TransactionService } from '../../../core/services/transaction.service';
import { Observable, combineLatest, map, take } from 'rxjs';
import { MonthlySummary, Transaction, Category, Subcategory, GroupedCategory } from '../../../core/models/models';
import { ConfirmationModalComponent } from '../../../shared/components/confirmation-modal/confirmation-modal';
import { EditTransactionModalComponent } from '../../../shared/components/edit-transaction-modal/edit-transaction-modal';
import { ViewTransactionModalComponent } from '../../../shared/components/view-transaction-modal/view-transaction-modal';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-expense-control',
  standalone: true,
  imports: [CommonModule, FormsModule, ConfirmationModalComponent, EditTransactionModalComponent, ViewTransactionModalComponent, TranslocoModule],
  templateUrl: './expense-control.html',
  styleUrl: './expense-control.scss'
})
export class ExpenseControlComponent {
  readonly i18nEc = environment.i18n.expenseControl;
  private transloco = inject(TranslocoService);

  currentDate = new Date();

  // Delete Modal State
  transactionToDelete: string | null = null;
  showDeleteModal = false;

  // Subcategory Warning Modal
  showSubcategoryWarning = false;

  // Edit Modal State
  transactionToEdit: Transaction | null = null;
  showEditModal = false;

  // View Modal State
  transactionToView: Transaction | null = null;
  showViewModal = false;

  // Short month names for the grid
  shortMonths = [
    'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
    'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'
  ];

  // Long month names for the grid
  fullMonths = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
  ];

  summary$: Observable<MonthlySummary>;

  // Lists
  incomes$: Observable<Transaction[]>;
  expenses$: Observable<Transaction[]>;
  previousBalance$: Observable<number>;

  // Inline Forms Data
  categories$: Observable<Category[]>;
  incomeCategories$: Observable<Category[]>;
  expenseCategories$: Observable<Category[]>;

  groupedIncomes$: Observable<GroupedCategory[]>;
  groupedExpenses$: Observable<GroupedCategory[]>;

  newIncome = { amount: null, categoryId: '', subcategoryId: '', day: 1 };
  newExpense = { amount: null, categoryId: '', subcategoryId: '', day: 1 };

  // Available subcategories for forms
  availableIncomeSubcategories$: Observable<Subcategory[]>;
  availableExpenseSubcategories$: Observable<Subcategory[]>;

  constructor(private transactionService: TransactionService) {
    this.categories$ = this.transactionService.categories$;

    this.incomeCategories$ = this.categories$.pipe(
      map(cats => cats.filter(c => c.type === 'income'))
    );

    this.expenseCategories$ = this.categories$.pipe(
      map(cats => cats.filter(c => c.type === 'expense' || !c.type))
    );

    this.refreshData(); // Initial load

    this.summary$ = this.loadSummary();
    this.incomes$ = this.getTypeTransactions('income');
    this.expenses$ = this.getTypeTransactions('expense');

    // Initialize subcategory observables
    this.availableIncomeSubcategories$ = this.categories$.pipe(
      map(categories => {
        if (!this.newIncome.categoryId) return [];
        const category = categories.find(c => c.id === this.newIncome.categoryId);
        return category?.subcategories || [];
      })
    );

    this.availableExpenseSubcategories$ = this.categories$.pipe(
      map(categories => {
        if (!this.newExpense.categoryId) return [];
        const category = categories.find(c => c.id === this.newExpense.categoryId);
        return category?.subcategories || [];
      })
    );

    this.previousBalance$ = this.transactionService.getPreviousBalance(this.currentDate.getFullYear(), this.currentDate.getMonth());

    this.groupedIncomes$ = combineLatest([this.incomes$, this.summary$, this.categories$]).pipe(
      map(([transactions, summary, categories]) => this.groupTransactions(transactions, 'income', summary.income, categories))
    );

    this.groupedExpenses$ = combineLatest([this.expenses$, this.summary$, this.categories$]).pipe(
      map(([transactions, summary, categories]) => this.groupTransactions(transactions, 'expense', summary.income, categories))
    );
  }

  private calculatePreviousBalance(transactions: Transaction[]): number {
    const year = this.currentDate.getFullYear();
    const month = this.currentDate.getMonth();
    const targetDate = new Date(year, month, 1);

    return transactions
      .filter(t => new Date(t.date) < targetDate)
      .reduce((acc, t) => t.type === 'income' ? acc + t.amount : acc - t.amount, 0);
  }

  private groupTransactions(transactions: Transaction[], type: 'income' | 'expense', totalIncome: number, categories: Category[]): GroupedCategory[] {
    const groups: { [key: string]: Transaction[] } = {};

    transactions.forEach(t => {
      if (!groups[t.categoryId]) groups[t.categoryId] = [];
      groups[t.categoryId].push(t);
    });

    return Object.keys(groups).map(catId => {
      const catTransactions = groups[catId];
      const total = catTransactions.reduce((sum, t) => sum + t.amount, 0);
      const category = categories.find(c => c.id === catId);

      // Ahora el cálculo es preciso porque totalIncome viene del summary$ actual
      const percentage = (type === 'expense' && totalIncome > 0) ? (total / totalIncome) * 100 : 0;

      return {
        categoryId: catId,
        categoryName: category?.name || '',
        totalAmount: total,
        percentageOfIncome: percentage,
        transactions: catTransactions,
        excludeFromBudget: category?.excludeFromBudget
      };
    });
  }

  setMonth(monthIndex: number) {
    const d = new Date(this.currentDate);
    d.setDate(1);
    d.setMonth(monthIndex);
    this.currentDate = d;
    this.refreshData();
  }

  prevMonth() {
    const d = new Date(this.currentDate);
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);
    this.currentDate = d;
    this.refreshData();
  }

  nextMonth() {
    const d = new Date(this.currentDate);
    d.setDate(1);
    d.setMonth(d.getMonth() + 1);
    this.currentDate = d;
    this.refreshData();
  }

  prevYear() {
    this.currentDate = new Date(this.currentDate.setFullYear(this.currentDate.getFullYear() - 1));
    this.refreshData();
  }

  nextYear() {
    this.currentDate = new Date(this.currentDate.setFullYear(this.currentDate.getFullYear() + 1));
    this.refreshData();
  }

  refreshData() {
    this.summary$ = this.loadSummary();
    this.incomes$ = this.getTypeTransactions('income');
    this.expenses$ = this.getTypeTransactions('expense');
    this.groupedIncomes$ = combineLatest([this.incomes$, this.summary$, this.categories$]).pipe(
      map(([transactions, summary, categories]) => this.groupTransactions(transactions, 'income', summary.income, categories))
    );

    this.groupedExpenses$ = combineLatest([this.expenses$, this.summary$, this.categories$]).pipe(
      map(([transactions, summary, categories]) => this.groupTransactions(transactions, 'expense', summary.income, categories))
    );
    this.previousBalance$ = this.transactionService.transactions$.pipe(
      map(ts => this.calculatePreviousBalance(ts))
    );
  }

  loadSummary(): Observable<MonthlySummary> {
    const year = this.currentDate.getFullYear();
    const month = this.currentDate.getMonth();
    return this.transactionService.getMonthlySummary(year, month);
  }

  private getTypeTransactions(type: 'income' | 'expense'): Observable<Transaction[]> {
    return this.getCurrentMonthTransactions().pipe(
      map(transactions => transactions.filter(t => t.type === type))
    );
  }

  private getCurrentMonthTransactions(): Observable<Transaction[]> {
    const year = this.currentDate.getFullYear();
    const month = this.currentDate.getMonth();

    return this.transactionService.transactions$.pipe(
      map(transactions => transactions.filter(t => {
        const d = new Date(t.date);
        return d.getFullYear() === year && d.getMonth() === month;
      }))
    );
  }

  onIncomeCategoryChange() {
    this.newIncome.subcategoryId = '';
    this.availableIncomeSubcategories$ = this.categories$.pipe(
      map(categories => {
        if (!this.newIncome.categoryId) return [];
        const category = categories.find(c => c.id === this.newIncome.categoryId);
        return category?.subcategories || [];
      })
    );
  }

  onExpenseCategoryChange() {
    this.newExpense.subcategoryId = '';
    this.availableExpenseSubcategories$ = this.categories$.pipe(
      map(categories => {
        if (!this.newExpense.categoryId) return [];
        const category = categories.find(c => c.id === this.newExpense.categoryId);
        return category?.subcategories || [];
      })
    );
  }

  addTransaction(type: 'income' | 'expense') {
    const form = type === 'income' ? this.newIncome : this.newExpense;
    if (!form.amount || !form.categoryId) return;

    // Check if category has subcategories
    this.categories$.pipe(take(1)).subscribe(categories => {
      const category = categories.find(c => c.id === form.categoryId);
      if (category && (!category.subcategories || category.subcategories.length === 0)) {
        this.showSubcategoryWarning = true;
        return;
      }

      const date = new Date(this.currentDate.getFullYear(), this.currentDate.getMonth(), form.day, 12, 0, 0);

      this.transactionService.addTransaction({
        id: '', // will be assigned by DB
        amount: Number(form.amount), // Ensure number
        description: type === 'income' ? '' : '',
        date: date,
        type: type,
        categoryId: form.categoryId,
        subcategoryId: form.subcategoryId || undefined
      }).subscribe(() => {
        if (type === 'income') this.newIncome = { amount: null, categoryId: '', subcategoryId: '', day: 1 };
        else this.newExpense = { amount: null, categoryId: '', subcategoryId: '', day: 1 };
        this.refreshData();
      });
    });
  }

  deleteTransaction(id: string) {
    this.transactionToDelete = id;
    this.showDeleteModal = true;
  }

  confirmDelete() {
    if (this.transactionToDelete) {
      const id = this.transactionToDelete;
      this.closeDeleteModal(); // Close modal immediately
      this.transactionService.deleteTransaction(id).subscribe(() => {
        this.refreshData();
      });
    }
  }

  closeDeleteModal() {
    this.showDeleteModal = false;
    this.transactionToDelete = null;
  }

  editTransaction(transaction: Transaction) {
    this.transactionToEdit = { ...transaction };
    this.showEditModal = true;
  }

  confirmEdit(updated: Transaction) {
    this.transactionService.updateTransaction(updated).subscribe(() => {
      this.refreshData();
      this.closeEditModal();
    });
  }

  closeEditModal() {
    this.showEditModal = false;
    this.transactionToEdit = null;
  }

  viewTransaction(transaction: Transaction) {
    this.transactionToView = { ...transaction };
    this.showViewModal = true;
  }

  closeViewModal() {
    this.showViewModal = false;
    this.transactionToView = null;
  }

  getCategoryName(id: string, list: Category[] | null): string {
    const name = list?.find(c => c.id === id)?.name;
    if (name) return name;
    return this.i18nEc ? this.transloco.translate('common.unknown') : 'Desconocido';
  }

  getSubcategoryName(categoryId: string, subcategoryId: string, categories: Category[] | null): string {
    if (!subcategoryId || !categories) return this.i18nEc ? this.transloco.translate('common.general') : 'General';
    const category = categories.find(c => c.id === categoryId);
    const sub = category?.subcategories?.find(s => s.id === subcategoryId);
    if (sub) return sub.name;
    return this.i18nEc ? this.transloco.translate('common.general') : 'General';
  }

  getCategoryColor(categoryId: string, categories: Category[] | null): string {
    const category = categories?.find(c => c.id === categoryId);
    return category?.color || '#cbd5e1';
  }
}
