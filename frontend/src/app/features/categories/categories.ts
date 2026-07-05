
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { TransactionService } from '../../core/services/transaction.service';
import { Category, Subcategory } from '../../core/models/models';
import { Observable, map, take } from 'rxjs';
import { ConfirmationModalComponent } from '../../shared/components/confirmation-modal/confirmation-modal';
import { environment } from '../../../environments/environment';

@Component({
    selector: 'app-categories',
    standalone: true,
    imports: [CommonModule, FormsModule, ConfirmationModalComponent, TranslocoModule],
    templateUrl: './categories.html',
    styleUrls: ['./categories.scss']
})
export class CategoriesComponent {
    readonly i18nCat = environment.i18n.categories;
    private transloco = inject(TranslocoService);
    categories$: Observable<Category[]>;
    incomeCategories$: Observable<Category[]>;
    expenseCategories$: Observable<Category[]>;

    // Form State
    newCategoryName = '';
    newCategoryType: 'income' | 'expense' = 'expense';
    selectedColor = '#ef4444'; // Default red
    excludeFromBudget = false;

    // Subcategory Management
    newSubcategoryName = '';
    isAddingSubcategory = false;
    selectedCategoryForSubcategory: string | null = null;
    editingSubcategory: { categoryId: string, subcategoryId: string, name: string } | null = null;
    isSavingSubcategory = false;
    subcategoryFilter = '';
    expandedCategories = new Set<string>();

    // Delete Modal State
    categoryToDelete: string | null = null;
    showDeleteModal = false;
    subcategoryToDelete: { categoryId: string, subcategoryId: string } | null = null;
    showDeleteSubcategoryModal = false;

    // Detailed palette from mockup
    colors = [
        '#ef4444', // Red
        '#f59e0b', // Orange
        '#10b981', // Green
        '#3b82f6', // Blue
        '#8b5cf6', // Purple
        '#ec4899', // Pink
        '#14b8a6', // Teal
        '#f97316', // Deep Orange
        '#06b6d4', // Cyan
        '#6366f1', // Indigo
        '#84cc16', // Lime
        '#f43f5e'  // Rose
    ];

    // State for editing a category
    editingCategory: { id: string, name: string, type: 'income' | 'expense', color: string, excludeFromBudget: boolean } | null = null;

    constructor(private transactionService: TransactionService, private destroyRef: DestroyRef) {
        this.categories$ = this.transactionService.categories$;

        this.incomeCategories$ = this.categories$.pipe(
            map(cats => cats.filter(c => c.type === 'income'))
        );

        this.expenseCategories$ = this.categories$.pipe(
            map(cats => cats.filter(c => c.type === 'expense' || !c.type)) // Default to expense if undefined
        );

        this.categories$.pipe(
            takeUntilDestroyed(this.destroyRef)
        ).subscribe(categories => {
            categories.forEach(category => {
                if (category.subcategories && category.subcategories.length > 0) {
                    this.expandedCategories.add(category.id);
                }
            });
        });
    }

    selectColor(color: string) {
        this.selectedColor = color;
    }

    addCategory() {
        if (!this.newCategoryName.trim()) return;

        const newCat: Category = {
            id: '', // will be assigned by DB
            name: this.newCategoryName,
            type: this.newCategoryType,
            color: this.selectedColor,
            icon: 'label', // Default icon
            subcategories: [],
            excludeFromBudget: this.excludeFromBudget
        };

        this.transactionService.addCategory(newCat).subscribe(() => {
            this.newCategoryName = '';
            this.excludeFromBudget = false;
            // Keep color and type for rapid entry
        });
    }

    deleteCategory(id: string) {
        this.transactionService.transactions$.pipe(take(1)).subscribe(transactions => {
            const hasTransactions = transactions.some(t => t.categoryId === id);
            if (hasTransactions) {
                const msg = this.i18nCat ? this.transloco.translate('categories.deleteWithData') : 'No se puede eliminar la categoría porque tiene datos asociados.';
                alert(msg);
                return;
            }
            this.categoryToDelete = id;
            this.showDeleteModal = true;
        });
    }

    confirmDelete() {
        if (this.categoryToDelete) {
            const id = this.categoryToDelete;
            this.closeDeleteModal(); // Close modal immediately
            this.transactionService.deleteCategory(id).subscribe();
        }
    }

    closeDeleteModal() {
        this.showDeleteModal = false;
        this.categoryToDelete = null;
    }

    // Subcategory Methods
    toggleCategoryExpansion(categoryId: string) {
        if (this.expandedCategories.has(categoryId)) {
            this.expandedCategories.delete(categoryId);
        } else {
            this.expandedCategories.add(categoryId);
        }
    }

    isCategoryExpanded(categoryId: string): boolean {
        return this.expandedCategories.has(categoryId);
    }

    selectCategoryForSubcategory(categoryId: string) {
        this.selectedCategoryForSubcategory = categoryId;
        this.newSubcategoryName = '';
    }

    addSubcategory(categoryId: string) {
        if (!this.newSubcategoryName.trim() || this.isAddingSubcategory) return;
        this.isAddingSubcategory = true;
        this.transactionService.addSubcategory(categoryId, this.newSubcategoryName).subscribe({
            next: () => {
                this.newSubcategoryName = '';
                this.selectedCategoryForSubcategory = null;
                this.isAddingSubcategory = false;
            },
            error: () => {
                this.isAddingSubcategory = false;
            }
        });
    }

    startEditSubcategory(categoryId: string, subcategory: Subcategory) {
        this.editingSubcategory = {
            categoryId,
            subcategoryId: subcategory.id,
            name: subcategory.name
        };
    }

    saveEditSubcategory() {
        if (!this.editingSubcategory || !this.editingSubcategory.name.trim() || this.isSavingSubcategory) return;

        this.isSavingSubcategory = true;
        this.transactionService.updateSubcategory(
            this.editingSubcategory.categoryId,
            this.editingSubcategory.subcategoryId,
            this.editingSubcategory.name
        ).subscribe({
            next: () => {
                this.editingSubcategory = null;
                this.isSavingSubcategory = false;
            },
            error: () => {
                this.isSavingSubcategory = false;
            }
        });
    }

    cancelEditSubcategory() {
        this.editingSubcategory = null;
    }

    deleteSubcategory(categoryId: string, subcategoryId: string) {
        this.subcategoryToDelete = { categoryId, subcategoryId };
        this.showDeleteSubcategoryModal = true;
    }

    confirmDeleteSubcategory() {
        if (this.subcategoryToDelete) {
            const { categoryId, subcategoryId } = this.subcategoryToDelete;
            this.closeDeleteSubcategoryModal();
            this.transactionService.deleteSubcategory(categoryId, subcategoryId).subscribe();
        }
    }

    closeDeleteSubcategoryModal() {
        this.showDeleteSubcategoryModal = false;
        this.subcategoryToDelete = null;
    }

    getFilteredSubcategories(subcategories: Subcategory[] | undefined): Subcategory[] {
        if (!subcategories) return [];
        if (!this.subcategoryFilter.trim()) return subcategories;

        const filter = this.subcategoryFilter.toLowerCase();
        return subcategories.filter(sub => sub.name.toLowerCase().includes(filter));
    }

    isEditingSubcategory(categoryId: string, subcategoryId: string): boolean {
        return this.editingSubcategory?.categoryId === categoryId &&
            this.editingSubcategory?.subcategoryId === subcategoryId;
    }

    trackById(index: number, item: any) {
        return item.id;
    }

    // Start editing a category
    startEditCategory(category: Category) {
        this.editingCategory = {
            id: category.id,
            name: category.name,
            type: category.type as 'income' | 'expense',
            color: category.color || '#ef4444',
            excludeFromBudget: !!category.excludeFromBudget
        };
        if (category.subcategories && category.subcategories.length > 0) {
            this.expandedCategories.add(category.id);
        }
    }

    // Cancel editing a category
    cancelEditCategory() {
        this.editingCategory = null;
    }

    // Change the color of the category being edited
    selectEditColor(color: string) {
        if (this.editingCategory) {
            this.editingCategory.color = color;
        }
    }

    // saveEditCategory
    saveEditCategory() {
        if (!this.editingCategory || !this.editingCategory.name.trim()) return;

        // We are looking for the original category so as not to lose the subcategories when updating.
        this.categories$.pipe(take(1)).subscribe(categories => {
            const original = categories.find(c => c.id === this.editingCategory?.id);
            if (original) {
                const updatedCategory: Category = {
                    ...original,
                    name: this.editingCategory!.name,
                    type: this.editingCategory!.type,
                    color: this.editingCategory!.color,
                    excludeFromBudget: this.editingCategory!.excludeFromBudget
                };

                this.transactionService.updateCategory(updatedCategory).subscribe(() => {
                    this.editingCategory = null;
                });
            }
        });
    }

    toggleBudgetInclusion(category: Category) {
        const updatedCategory: Category = {
            ...category,
            excludeFromBudget: !category.excludeFromBudget
        };
        this.transactionService.updateCategory(updatedCategory).subscribe();
    }
}

