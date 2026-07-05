import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { Router, RouterModule, NavigationEnd } from '@angular/router';
import { TranslocoModule } from '@jsverse/transloco';
import { filter } from 'rxjs/operators';
import { Observable } from 'rxjs';
import { User } from '@supabase/supabase-js';
import { AuthService } from '../../services/auth.service';
import { I18nService } from '../../i18n/i18n.service';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-layout',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslocoModule],
  templateUrl: './layout.html',
  styleUrls: ['./layout.scss']
})
export class LayoutComponent {
  pageTitle = 'layout.pageTitle.dashboard';
  showUserMenu = false;
  isSidebarOpen = false;
  currentUser$: Observable<User | null>;

  readonly i18nLayout = environment.i18n.layout;
  private i18n = inject(I18nService);
  readonly currentLang = this.i18n.currentLang;

  constructor(private router: Router, private authService: AuthService, private destroyRef: DestroyRef) {
    this.currentUser$ = this.authService.user$;
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((event: any) => {
      this.updateTitle(event.url);
    });

    this.updateTitle(this.router.url);
  }

  toggleUserMenu() {
    this.showUserMenu = !this.showUserMenu;
  }

  toggleSidebar() {
    this.isSidebarOpen = !this.isSidebarOpen;
  }

  closeSidebar() {
    this.isSidebarOpen = false;
  }

  toggleLang() {
    this.i18n.toggle();
    this.showUserMenu = false;
  }

  logout() {
    this.authService.logout();
    this.showUserMenu = false;
  }

  private updateTitle(url: string) {
    if (url.includes('dashboard')) {
      this.pageTitle = 'layout.pageTitle.dashboard';
    } else if (url.includes('expense-control')) {
      this.pageTitle = 'layout.pageTitle.expenseControl';
    } else if (url.includes('chat')) {
      this.pageTitle = 'layout.pageTitle.aiAssistant';
    } else if (url.includes('budget-vs-real')) {
      this.pageTitle = 'layout.pageTitle.budgetVsReal';
    } else if (url.includes('budget')) {
      this.pageTitle = 'layout.pageTitle.budget';
    } else if (url.includes('categories')) {
      this.pageTitle = 'layout.pageTitle.categories';
    } else if (url.includes('debts')) {
      this.pageTitle = 'layout.pageTitle.debts';
    } else {
      this.pageTitle = 'layout.pageTitle.dashboard';
    }
  }
}
