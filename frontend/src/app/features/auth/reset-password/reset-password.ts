import { Component, OnInit, OnDestroy, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { SupabaseService } from '../../../core/services/supabase.service';
import { AuthService } from '../../../core/services/auth.service';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { environment } from '../../../../environments/environment';
import { AuthError } from '@supabase/supabase-js';

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslocoModule],
  template: `
    <div class="min-h-screen w-full bg-[#f8faff] flex items-center justify-center p-4 font-sans">
      <div class="bg-white w-[420px] max-w-[90vw] rounded-[32px] shadow-2xl p-8 flex flex-col">

        <div *ngIf="isVerifying" class="text-center py-12">
          <span class="w-10 h-10 border-4 border-slate-200 border-t-blue-600 rounded-full animate-spin inline-block mb-4"></span>
          <p class="text-slate-500 text-sm">Verificando enlace...</p>
        </div>

        <ng-container *ngIf="!isVerifying">

          <div *ngIf="invalidLink" class="text-center py-4">
            <span class="material-icons text-red-400 text-5xl mb-3">link_off</span>
            <h2 class="text-xl font-black text-slate-800 mb-2">Enlace inválido o expirado</h2>
            <p class="text-slate-500 text-sm mb-6">El enlace de recuperación ya no es válido. Solicita uno nuevo.</p>
            <button (click)="goToLogin()" class="text-blue-600 font-bold hover:underline text-sm bg-transparent border-0 cursor-pointer">
              Volver al Login
            </button>
          </div>

          <div *ngIf="!invalidLink">

            <div class="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center text-blue-600 mb-4">
              <span class="material-icons text-xl">lock_reset</span>
            </div>

            <h2 class="text-xl font-black text-slate-800 mb-2">Nueva Contraseña</h2>
            <p class="text-slate-500 mb-6 text-sm">Ingresa tu nueva contraseña.</p>

            <div *ngIf="errorMessage"
              class="mb-4 p-4 bg-red-50 border-2 border-red-200 rounded-xl flex items-start gap-3 text-sm text-red-700 font-medium">
              <span class="material-icons text-red-500 text-xl flex-shrink-0">error_outline</span>
              <span class="flex-1">{{ errorMessage }}</span>
            </div>

            <div *ngIf="successMessage"
              class="mb-4 p-4 bg-green-50 border-2 border-green-200 rounded-xl flex items-start gap-3 text-sm text-green-700 font-medium">
              <span class="material-icons text-green-500 text-xl flex-shrink-0">check_circle</span>
              <span class="flex-1">{{ successMessage }}</span>
            </div>

            <form *ngIf="!success" (ngSubmit)="onSubmit()" class="flex flex-col gap-4">
              <div class="flex flex-col gap-1">
                <label class="text-xs font-bold text-slate-700 uppercase tracking-wide">Nueva Contraseña</label>
                <div class="relative">
                  <span class="material-icons absolute left-3 top-2.5 text-slate-400 text-lg">lock_outline</span>
                  <input [type]="showPassword ? 'text' : 'password'" [(ngModel)]="password" name="password" placeholder="••••••••" required minlength="6"
                    class="w-full pl-10 pr-10 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all font-medium text-slate-600">
                  <button type="button" (click)="showPassword = !showPassword" class="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer">
                    <span class="material-icons text-lg">{{ showPassword ? 'visibility_off' : 'visibility' }}</span>
                  </button>
                </div>
              </div>

              <div class="flex flex-col gap-1">
                <label class="text-xs font-bold text-slate-700 uppercase tracking-wide">Confirmar Contraseña</label>
                <div class="relative">
                  <span class="material-icons absolute left-3 top-2.5 text-slate-400 text-lg">lock_outline</span>
                  <input [type]="showConfirm ? 'text' : 'password'" [(ngModel)]="confirmPassword" name="confirmPassword" placeholder="••••••••" required minlength="6"
                    class="w-full pl-10 pr-10 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all font-medium text-slate-600">
                  <button type="button" (click)="showConfirm = !showConfirm" class="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 bg-transparent border-0 cursor-pointer">
                    <span class="material-icons text-lg">{{ showConfirm ? 'visibility_off' : 'visibility' }}</span>
                  </button>
                </div>
              </div>

              <button type="submit" [disabled]="isLoading"
                class="mt-2 w-full bg-slate-800 text-white font-bold py-3 rounded-xl shadow-lg hover:bg-slate-900 transition-all disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2">
                <span *ngIf="isLoading" class="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                <span *ngIf="!isLoading">Cambiar Contraseña</span>
              </button>
            </form>

            <div *ngIf="success" class="text-center py-4">
              <span class="material-icons text-green-500 text-5xl mb-3">check_circle</span>
              <h2 class="text-xl font-black text-slate-800 mb-2">¡Contraseña actualizada!</h2>
              <p class="text-slate-500 text-sm mb-6">Ya puedes iniciar sesión con tu nueva contraseña.</p>
              <button (click)="goToLogin()" class="text-blue-600 font-bold hover:underline text-sm bg-transparent border-0 cursor-pointer">
                Ir a Iniciar Sesión
              </button>
            </div>

          </div>

        </ng-container>
      </div>
    </div>
  `
})
export class ResetPasswordComponent implements OnInit, OnDestroy {
  readonly i18nAuth = environment.i18n.auth;

  password = '';
  confirmPassword = '';
  showPassword = false;
  showConfirm = false;
  isLoading = false;
  isVerifying = true;
  success = false;
  invalidLink = false;
  errorMessage: string | null = null;
  successMessage: string | null = null;
  sessionReady = false;

  private authSub: any;
  private cdr = inject(ChangeDetectorRef);

  constructor(
    private supabase: SupabaseService,
    private authService: AuthService,
    private router: Router,
  ) {}

  async ngOnInit() {
    const hash = window.location.hash.substring(1);
    const params = new URLSearchParams(hash);
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token') || '';
    const type = params.get('type');
    window.history.replaceState(null, '', window.location.pathname + window.location.search);

    if (!accessToken || type !== 'recovery') {
      this.isVerifying = false;
      this.invalidLink = true;
      this.cdr.detectChanges();
      return;
    }

    this.authSub = this.supabase.client.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') {
        if (session?.user) {
          this.isVerifying = false;
          this.cdr.detectChanges();
        }
      }
    });

    setTimeout(async () => {
      if (!this.isVerifying) return;

      try {
        const { data, error } = await this.supabase.client.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken || accessToken,
        });
        if (error) throw error;
        if (data?.user) {
          this.isVerifying = false;
          this.cdr.detectChanges();
          return;
        }
      } catch (e) {
        console.error('setSession error:', e);
      }

      const { data: sessionData } = await this.supabase.client.auth.getSession();
      if (sessionData?.session?.user) {
        this.isVerifying = false;
        this.cdr.detectChanges();
        return;
      }

      this.isVerifying = false;
      this.invalidLink = true;
      this.cdr.detectChanges();
    }, 1500);
  }

  ngOnDestroy() {
    if (this.authSub?.data?.subscription) {
      this.authSub.data.subscription.unsubscribe();
    }
  }

  async onSubmit() {
    this.errorMessage = null;

    if (!this.password || this.password.length < 6) {
      this.errorMessage = 'La contraseña debe tener al menos 6 caracteres.';
      this.cdr.detectChanges();
      return;
    }

    if (this.password !== this.confirmPassword) {
      this.errorMessage = 'Las contraseñas no coinciden.';
      this.cdr.detectChanges();
      return;
    }

    this.isLoading = true;
    this.cdr.detectChanges();
    try {
      const { error } = await this.supabase.client.auth.updateUser({ password: this.password });
      if (error) throw error;
      this.success = true;
      this.cdr.detectChanges();
    } catch (e: any) {
      console.error('Update password error:', e);
      if (e?.status === 429 || e?.message?.includes('rate limit')) {
        this.errorMessage = 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';
      } else {
        this.errorMessage = e?.message || 'Error al actualizar la contraseña.';
      }
      this.cdr.detectChanges();
    } finally {
      this.isLoading = false;
      this.cdr.detectChanges();
    }
  }

  goToLogin() {
    this.router.navigate(['/login']);
  }
}
