import { Routes } from '@angular/router';
import { LayoutComponent } from './core/components/layout/layout';
import { authGuard } from './auth.guard';

export const routes: Routes = [
    {
        path: '',
        loadComponent: () => import('./features/landing/landing').then(m => m.LandingComponent)
    },
    {
        path: 'login',
        loadComponent: () => import('./features/auth/login/login').then(m => m.LoginComponent)
    },
    {
        path: 'auth/reset-password',
        loadComponent: () => import('./features/auth/reset-password/reset-password').then(m => m.ResetPasswordComponent)
    },
    {
        path: 'app',
        component: LayoutComponent,
        canActivate: [authGuard],
        children: [
            { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
            {
                path: 'dashboard',
                loadComponent: () => import('./features/dashboard/dashboard').then(m => m.DashboardComponent)
            },
            {
                path: 'expense-control',
                loadComponent: () => import('./features/transactions/expense-control/expense-control').then(m => m.ExpenseControlComponent)
            },
            {
                path: 'budget',
                loadComponent: () => import('./features/budget/budget').then(m => m.BudgetComponent)
            },
            {
                path: 'budget-vs-real',
                loadComponent: () => import('./features/budget/budget-vs-real').then(m => m.BudgetVsRealComponent)
            },
            {
                path: 'categories',
                loadComponent: () => import('./features/categories/categories').then(m => m.CategoriesComponent)
            },
            {
                path: 'chat',
                loadComponent: () => import('./features/chat/chat.component').then(m => m.ChatComponent)
            },
            {
                path: 'debts',
                loadComponent: () => import('./features/debts/debts').then(m => m.DebtsComponent)
            }
        ]
    },
    { path: '**', redirectTo: '' }
];
