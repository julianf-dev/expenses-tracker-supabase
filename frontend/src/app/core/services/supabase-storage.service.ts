import { Injectable, inject } from '@angular/core';
import { Observable, from, map, of, switchMap, take, throwError } from 'rxjs';
import { StorageService } from './storage.service';
import { Transaction, Category, BudgetItem, Debt } from '../models/models';
import { SupabaseService } from './supabase.service';

@Injectable({ providedIn: 'root' })
export class SupabaseStorageService extends StorageService {
  private supabase = inject(SupabaseService);

  private get userId(): string | null {
    return this.supabase.currentUserId;
  }

  private mapTransaction(row: any): Transaction {
    return {
      id: row.id,
      amount: row.amount,
      date: new Date(row.date),
      description: row.description,
      type: row.type,
      categoryId: row.category_id,
      subcategoryId: row.subcategory_id,
    };
  }

  private mapCategory(row: any, subs: any[]): Category {
    return {
      id: row.id,
      name: row.name,
      icon: row.icon,
      color: row.color,
      type: row.type,
      excludeFromBudget: row.exclude_from_budget,
      subcategories: subs
        .filter(s => s.category_id === row.id)
        .map(s => ({ id: s.id, name: s.name, categoryId: s.category_id })),
    };
  }

  getTransactions(): Observable<Transaction[]> {
    return this.supabase.user$.pipe(
      switchMap(user => {
        if (!user) return of([]);
        return from(
          this.supabase.client
            .from('transactions')
            .select('*')
            .eq('user_id', user.id)
            .order('date', { ascending: false })
        ).pipe(
          map(({ data, error }) => {
            if (error) throw error;
            return (data || []).map(r => this.mapTransaction(r));
          })
        );
      })
    );
  }

  saveTransaction(transaction: Transaction): Observable<Transaction> {
    return this.supabase.user$.pipe(
      take(1),
      switchMap(user => {
        if (!user) return throwError(() => new Error('User not logged in'));
        const row = {
          user_id: user.id,
          amount: transaction.amount,
          description: transaction.description,
          type: transaction.type,
          category_id: transaction.categoryId,
          subcategory_id: transaction.subcategoryId || null,
          date: transaction.date instanceof Date ? transaction.date.toISOString() : transaction.date,
        };

        if (transaction.id) {
          return from(
            this.supabase.client
              .from('transactions')
              .update(row)
              .eq('id', transaction.id)
              .select('*')
              .single()
          ).pipe(map(({ data, error }) => {
            if (error) throw error;
            return this.mapTransaction(data);
          }));
        }

        return from(
          this.supabase.client
            .from('transactions')
            .insert(row)
            .select('*')
            .single()
        ).pipe(map(({ data, error }) => {
          if (error) throw error;
          return this.mapTransaction(data);
        }));
      })
    );
  }

  deleteTransaction(id: string): Observable<void> {
    return from(
      this.supabase.client.from('transactions').delete().eq('id', id)
    ).pipe(map(({ error }) => { if (error) throw error; }));
  }

  getCategories(): Observable<Category[]> {
    return this.supabase.user$.pipe(
      switchMap(user => {
        if (!user) return of([]);
        return from(
          this.supabase.client.from('categories').select('*').eq('user_id', user.id)
        ).pipe(
          switchMap(({ data: cats, error: catsErr }) => {
            if (catsErr) throw catsErr;
            return from(
              this.supabase.client.from('subcategories').select('*')
            ).pipe(
              map(({ data: subs, error: subsErr }) => {
                if (subsErr) throw subsErr;
                return (cats || []).map(c => this.mapCategory(c, subs || []));
              })
            );
          })
        );
      })
    );
  }

  saveCategory(category: Category): Observable<Category> {
    return this.supabase.user$.pipe(
      take(1),
      switchMap(user => {
        if (!user) return throwError(() => new Error('User not logged in'));
        const row = {
          user_id: user.id,
          name: category.name,
          icon: category.icon,
          color: category.color,
          type: category.type,
          exclude_from_budget: category.excludeFromBudget,
        };

        const save$ = category.id
          ? from(
              this.supabase.client
                .from('categories')
                .update(row)
                .eq('id', category.id)
                .select('*')
                .single()
            )
          : from(
              this.supabase.client
                .from('categories')
                .insert(row)
                .select('*')
                .single()
            );

        return save$.pipe(
          switchMap(({ data: catData, error: catErr }) => {
            if (catErr) throw catErr;

            if (category.subcategories?.length) {
              const subRows = category.subcategories.map(s => ({
                category_id: catData.id,
                name: s.name,
              }));
              return from(
                this.supabase.client
                  .from('subcategories')
                  .delete()
                  .eq('category_id', catData.id)
              ).pipe(
                switchMap(() =>
                  from(
                    this.supabase.client
                      .from('subcategories')
                      .insert(subRows)
                      .select('*')
                  )
                ),
                map(({ data: subs, error: subsErr }) => {
                  if (subsErr) throw subsErr;
                  return this.mapCategory(catData, subs || []);
                })
              );
            }

            return of(this.mapCategory(catData, []));
          })
        );
      })
    );
  }

  updateCategory(category: Category): Observable<Category> {
    return this.saveCategory(category);
  }

  deleteCategory(id: string): Observable<void> {
    return from(
      this.supabase.client.from('categories').delete().eq('id', id)
    ).pipe(map(({ error }) => { if (error) throw error; }));
  }

  getBudgets(): Observable<BudgetItem[]> {
    return this.supabase.user$.pipe(
      switchMap(user => {
        if (!user) return of([]);
        return from(
          this.supabase.client
            .from('budgets')
            .select('*')
            .eq('user_id', user.id)
        ).pipe(
          map(({ data, error }) => {
            if (error) throw error;
            return (data || []).map((r: any) => ({
              id: r.id,
              categoryId: r.category_id,
              subcategoryId: r.subcategory_id,
              amount: r.amount,
              year: r.year,
              month: r.month,
            }));
          })
        );
      })
    );
  }

  saveBudget(budget: BudgetItem): Observable<BudgetItem> {
    return this.supabase.user$.pipe(
      take(1),
      switchMap(user => {
        if (!user) return throwError(() => new Error('User not logged in'));
        const row = {
          user_id: user.id,
          category_id: budget.categoryId,
          subcategory_id: budget.subcategoryId,
          amount: budget.amount,
          year: budget.year,
          month: budget.month,
        };

        const save$ = budget.id
          ? from(
              this.supabase.client
                .from('budgets')
                .update(row)
                .eq('id', budget.id)
                .select('*')
                .single()
            )
          : from(
              this.supabase.client
                .from('budgets')
                .insert(row)
                .select('*')
                .single()
            );

        return save$.pipe(
          map(({ data, error }) => {
            if (error) throw error;
            return {
              id: data.id,
              categoryId: data.category_id,
              subcategoryId: data.subcategory_id,
              amount: data.amount,
              year: data.year,
              month: data.month,
            };
          })
        );
      })
    );
  }

  deleteBudget(id: string): Observable<void> {
    return from(
      this.supabase.client.from('budgets').delete().eq('id', id)
    ).pipe(map(({ error }) => { if (error) throw error; }));
  }

  getDebts(): Observable<Debt[]> {
    return this.supabase.user$.pipe(
      switchMap(user => {
        if (!user) return of([]);
        return from(
          this.supabase.client
            .from('debts')
            .select('*')
            .eq('user_id', user.id)
            .order('priority', { ascending: true })
        ).pipe(
          map(({ data, error }) => {
            if (error) throw error;
            return (data || []).map((r: any) => ({
              id: r.id,
              name: r.name,
              totalAmount: r.total_amount,
              currentBalance: r.current_balance,
              interestRate: r.interest_rate,
              minimumPayment: r.minimum_payment,
              suggestedPayment: r.suggested_payment,
              priority: r.priority,
              createdAt: new Date(r.created_at),
              updatedAt: new Date(r.updated_at),
            }));
          })
        );
      })
    );
  }

  saveDebt(debt: Debt): Observable<Debt> {
    return this.supabase.user$.pipe(
      take(1),
      switchMap(user => {
        if (!user) return throwError(() => new Error('User not logged in'));
        const row = {
          user_id: user.id,
          name: debt.name,
          total_amount: debt.totalAmount,
          current_balance: debt.currentBalance,
          interest_rate: debt.interestRate,
          minimum_payment: debt.minimumPayment,
          suggested_payment: debt.suggestedPayment,
          priority: debt.priority,
          updated_at: new Date().toISOString(),
        };

        const save$ = debt.id
          ? from(
              this.supabase.client
                .from('debts')
                .update(row)
                .eq('id', debt.id)
                .select('*')
                .single()
            )
          : from(
              this.supabase.client
                .from('debts')
                .insert({ ...row, created_at: new Date().toISOString() })
                .select('*')
                .single()
            );

        return save$.pipe(
          map(({ data, error }) => {
            if (error) throw error;
            return {
              id: data.id,
              name: data.name,
              totalAmount: data.total_amount,
              currentBalance: data.current_balance,
              interestRate: data.interest_rate,
              minimumPayment: data.minimum_payment,
              suggestedPayment: data.suggested_payment,
              priority: data.priority,
              createdAt: new Date(data.created_at),
              updatedAt: new Date(data.updated_at),
            };
          })
        );
      })
    );
  }

  deleteDebt(id: string): Observable<void> {
    return from(
      this.supabase.client.from('debts').delete().eq('id', id)
    ).pipe(map(({ error }) => { if (error) throw error; }));
  }

  getLinkedPhone(): Observable<string | null> {
    return this.supabase.user$.pipe(
      switchMap(user => {
        if (!user) return of(null);
        return from(
          this.supabase.client
            .from('phone_mappings')
            .select('phone')
            .eq('user_id', user.id)
            .maybeSingle()
        ).pipe(
          map(({ data, error }) => {
            if (error) throw error;
            return data?.phone || null;
          })
        );
      })
    );
  }

  linkPhone(phone: string): Observable<void> {
    return this.supabase.user$.pipe(
      take(1),
      switchMap(user => {
        if (!user) return throwError(() => new Error('User not logged in'));
        const formattedPhone = phone.startsWith('+') ? phone : `+${phone}`;
        return from(
          this.supabase.client
            .from('phone_mappings')
            .upsert({ phone: formattedPhone, user_id: user.id, linked_at: new Date().toISOString() })
        ).pipe(map(({ error }) => { if (error) throw error; }));
      })
    );
  }

  unlinkPhone(phone: string): Observable<void> {
    return from(
      this.supabase.client.from('phone_mappings').delete().eq('phone', phone)
    ).pipe(map(({ error }) => { if (error) throw error; }));
  }
}
