import { Component, EventEmitter, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { AuthService } from '../../../core/services/auth.service';
import { environment } from '../../../../environments/environment';

@Component({
    selector: 'app-register',
    standalone: true,
    imports: [CommonModule, FormsModule, TranslocoModule],
    template: `
    <div class="fixed inset-0 w-full h-full bg-black/50 flex justify-center items-center z-[1100] backdrop-blur-sm animate-[fadeIn_0.2s_ease-out]">
        <div class="bg-white w-[450px] max-w-[90vw] rounded-[32px] shadow-2xl p-8 flex flex-col relative animate-[scaleUp_0.2s_ease-out]">

            <button (click)="close.emit()" class="absolute top-6 right-6 text-slate-400 hover:text-slate-600 transition-colors">
                <span class="material-icons">close</span>
            </button>

            <h2 class="text-2xl font-black text-slate-800 mb-2">
              <ng-container *ngIf="i18nAuth; else titleHardcoded">{{ 'auth.register.title' | transloco }}</ng-container>
              <ng-template #titleHardcoded>Crear Cuenta</ng-template>
            </h2>
            <p class="text-slate-500 mb-6 text-sm">
              <ng-container *ngIf="i18nAuth; else subtitleHardcoded">{{ 'auth.register.subtitle' | transloco }}</ng-container>
              <ng-template #subtitleHardcoded>Únete para gestionar tus gastos</ng-template>
            </p>

            <!-- Error Alert -->
            <div *ngIf="errorMessage" class="mb-4 p-3 bg-red-50 border border-red-100 rounded-lg flex items-center gap-2 text-xs text-red-600 font-medium">
                <span class="material-icons text-sm">error</span>
                {{ errorMessage }}
            </div>

            <form (ngSubmit)="onRegister()" class="flex flex-col gap-4">

                <!-- Name -->
                <div class="flex flex-col gap-1">
                    <label class="text-xs font-bold text-slate-700 uppercase tracking-wide">
                      <ng-container *ngIf="i18nAuth; else nameHardcoded">{{ 'auth.register.name' | transloco }}</ng-container>
                      <ng-template #nameHardcoded>Nombre Completo</ng-template>
                    </label>
                    <div class="relative">
                        <span class="material-icons absolute left-3 top-2.5 text-slate-400 text-lg">person_outline</span>
                        <input type="text" [(ngModel)]="name" name="name" placeholder="John Doe" required
                            class="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all font-medium text-slate-600">
                    </div>
                </div>

                <!-- Email -->
                <div class="flex flex-col gap-1">
                    <label class="text-xs font-bold text-slate-700 uppercase tracking-wide">
                      <ng-container *ngIf="i18nAuth; else emailHardcoded">{{ 'auth.register.email' | transloco }}</ng-container>
                      <ng-template #emailHardcoded>Correo Electrónico</ng-template>
                    </label>
                    <div class="relative">
                        <span class="material-icons absolute left-3 top-2.5 text-slate-400 text-lg">mail_outline</span>
                        <input type="email" [(ngModel)]="email" name="email" placeholder="tucorreo@ejemplo.com" required
                            class="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all font-medium text-slate-600">
                    </div>
                </div>

                <!-- Password -->
                <div class="flex flex-col gap-1">
                    <label class="text-xs font-bold text-slate-700 uppercase tracking-wide">
                      <ng-container *ngIf="i18nAuth; else passHardcoded">{{ 'auth.register.password' | transloco }}</ng-container>
                      <ng-template #passHardcoded>Contraseña</ng-template>
                    </label>
                    <div class="relative">
                        <span class="material-icons absolute left-3 top-2.5 text-slate-400 text-lg">lock_outline</span>
                        <input type="password" [(ngModel)]="password" name="password" placeholder="••••••••" required
                            class="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all font-medium text-slate-600">
                    </div>
                </div>

                <!-- Submit Button -->
                <button type="submit" [disabled]="isLoading"
                    class="mt-4 w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold py-3 rounded-xl shadow-lg shadow-blue-200 hover:shadow-blue-300 hover:scale-[1.01] active:scale-[0.99] transition-all disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2">
                    <span *ngIf="isLoading" class="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                    <span *ngIf="!isLoading">
                      <ng-container *ngIf="i18nAuth; else submitHardcoded">{{ 'auth.register.submit' | transloco }}</ng-container>
                      <ng-template #submitHardcoded>Registrarse</ng-template>
                    </span>
                </button>

            </form>
        </div>
    </div>
  `
})
export class RegisterComponent {
    readonly i18nAuth = environment.i18n.auth;
    private transloco = inject(TranslocoService);
    @Output() close = new EventEmitter<void>();
    name = '';
    email = '';
    password = '';
    isLoading = false;
    errorMessage: string | null = null;

    constructor(private authService: AuthService) { }

    async onRegister() {
        if (!this.name || !this.email || !this.password) return;

        this.isLoading = true;
        this.errorMessage = null;

        try {
            await this.authService.register(this.email, this.password, this.name);
            this.close.emit();
        } catch (e: any) {
            console.error(e);
            this.isLoading = false;
            this.errorMessage = this.getErrorMessage(e.code);
        } finally {
            if (this.errorMessage) {
                this.isLoading = false;
            }
        }
    }

    private getErrorMessage(code: string): string {
        const t = (key: string, fallback: string) => this.i18nAuth ? this.transloco.translate(key) : fallback;
        switch (code) {
            case 'auth/email-already-in-use': return t('auth.loginErrors.emailInUse', 'El correo ya está registrado.');
            case 'auth/invalid-email': return t('auth.loginErrors.invalidEmail', 'El correo no es válido.');
            case 'auth/weak-password': return t('auth.loginErrors.weakPassword', 'La contraseña es muy débil (mínimo 6 caracteres).');
            case 'auth/configuration-not-found': return t('auth.loginErrors.configError', 'Error de configuración: Habilita Email/Password en Supabase.');
            default: return t('auth.loginErrors.registerGeneric', 'Error al registrarse. Inténtalo de nuevo.');
        }
    }
}
