import { Component, EventEmitter, Output, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { AuthService } from '../../../core/services/auth.service';
import { environment } from '../../../../environments/environment';

@Component({
    selector: 'app-forgot-password',
    standalone: true,
    imports: [CommonModule, FormsModule, TranslocoModule],
    template: `
    <div class="fixed inset-0 w-full h-full bg-black/50 flex justify-center items-center z-[1100] backdrop-blur-sm">
        <div class="bg-white w-[400px] max-w-[90vw] rounded-[32px] shadow-2xl p-8 flex flex-col relative">

            <button (click)="close.emit()" class="absolute top-6 right-6 text-slate-400 hover:text-slate-600 transition-colors">
                <span class="material-icons">close</span>
            </button>

            <div class="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center text-blue-600 mb-4">
                <span class="material-icons text-xl">key</span>
            </div>

            <h2 class="text-xl font-black text-slate-800 mb-2">
              <ng-container *ngIf="i18nAuth; else titleHardcoded">{{ 'auth.forgotPassword.title' | transloco }}</ng-container>
              <ng-template #titleHardcoded>Recuperar Contraseña</ng-template>
            </h2>
            <p class="text-slate-500 mb-6 text-sm">
              <ng-container *ngIf="i18nAuth; else subtitleHardcoded">{{ 'auth.forgotPassword.subtitle' | transloco }}</ng-container>
              <ng-template #subtitleHardcoded>Ingresa tu correo y te enviaremos instrucciones.</ng-template>
            </p>

            <div *ngIf="errorMessage"
              class="mb-4 p-4 bg-red-50 border-2 border-red-200 rounded-xl flex items-start gap-3 text-sm text-red-700 font-medium"
              [class.animate-[shake_0.4s_ease-in-out]]="!!errorMessage">
              <span class="material-icons text-red-500 text-xl flex-shrink-0">error_outline</span>
              <span class="flex-1">{{ errorMessage }}</span>
              <button type="button" (click)="errorMessage = null" class="text-red-400 hover:text-red-600 flex-shrink-0 bg-transparent border-0 cursor-pointer">
                <span class="material-icons text-lg">close</span>
              </button>
            </div>

            <form (ngSubmit)="onSubmit()" class="flex flex-col gap-4" *ngIf="!sent; else successMsg">

                <div class="flex flex-col gap-1">
                    <label class="text-xs font-bold text-slate-700 uppercase tracking-wide">
                      <ng-container *ngIf="i18nAuth; else emailHardcoded">{{ 'auth.forgotPassword.email' | transloco }}</ng-container>
                      <ng-template #emailHardcoded>Correo Electrónico</ng-template>
                    </label>
                    <div class="relative">
                        <span class="material-icons absolute left-3 top-2.5 text-slate-400 text-lg">mail_outline</span>
                        <input type="email" [(ngModel)]="email" name="email" placeholder="tucorreo@ejemplo.com" required
                            class="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all font-medium text-slate-600">
                    </div>
                </div>

                <button type="submit" [disabled]="isLoading"
                    class="mt-4 w-full bg-slate-800 text-white font-bold py-3 rounded-xl shadow-lg hover:bg-slate-900 transition-all disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2">
                    <span *ngIf="isLoading" class="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                    <span *ngIf="!isLoading">
                      <ng-container *ngIf="i18nAuth; else submitHardcoded">{{ 'auth.forgotPassword.submit' | transloco }}</ng-container>
                      <ng-template #submitHardcoded>Enviar Enlace</ng-template>
                    </span>
                </button>

            </form>

            <ng-template #successMsg>
                <div class="bg-green-50 border border-green-100 rounded-xl p-4 flex gap-3 items-start">
                    <span class="material-icons text-green-500 text-xl">check_circle</span>
                    <div class="text-sm text-green-800">
                        <p class="font-bold">
                          <ng-container *ngIf="i18nAuth; else successTitleHardcoded">{{ 'auth.forgotPassword.successTitle' | transloco }}</ng-container>
                          <ng-template #successTitleHardcoded>¡Enlace enviado!</ng-template>
                        </p>
                        <p class="opacity-80">
                          <ng-container *ngIf="i18nAuth; else successDescHardcoded">{{ 'auth.forgotPassword.successDesc' | transloco }}</ng-container>
                          <ng-template #successDescHardcoded>Revisa tu bandeja de entrada.</ng-template>
                        </p>
                    </div>
                </div>
                <button (click)="close.emit()" class="mt-4 w-full text-slate-500 hover:text-slate-700 font-bold text-sm">
                  <ng-container *ngIf="i18nAuth; else backHardcoded">{{ 'auth.forgotPassword.backToLogin' | transloco }}</ng-container>
                  <ng-template #backHardcoded>Volver al Login</ng-template>
                </button>
            </ng-template>
        </div>
    </div>
  `
})
export class ForgotPasswordComponent {
    readonly i18nAuth = environment.i18n.auth;
    private transloco = inject(TranslocoService);
    private cdr = inject(ChangeDetectorRef);
    @Output() close = new EventEmitter<void>();
    email = '';
    isLoading = false;
    sent = false;
    errorMessage: string | null = null;

    constructor(private authService: AuthService) { }

    async onSubmit() {
        if (!this.email) return;
        this.errorMessage = null;
        try {
            this.isLoading = true;
            this.cdr.detectChanges();
            await this.authService.resetPassword(this.email);
            this.sent = true;
        } catch (e: any) {
            console.error(e);
            if (e?.status === 429 || e?.message?.includes('rate limit')) {
                this.errorMessage = 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';
            } else {
                this.errorMessage = e?.message || (this.i18nAuth ? this.transloco.translate('auth.loginErrors.resetGeneric') : 'Error al enviar solicitud');
            }
            this.cdr.detectChanges();
        } finally {
            this.isLoading = false;
            this.cdr.detectChanges();
        }
    }
}
