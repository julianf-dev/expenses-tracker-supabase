import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslocoModule } from '@jsverse/transloco';
import { SupabaseStorageService } from '../../../core/services/supabase-storage.service';
import { Observable, firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';

@Component({
    selector: 'app-whatsapp-connector',
    standalone: true,
    imports: [CommonModule, FormsModule, TranslocoModule],
    template: `
    <div class="bg-white rounded-3xl p-6 shadow-sm border border-slate-100 flex flex-col gap-4">
        <div class="flex items-center gap-3">
            <div class="w-12 h-12 rounded-2xl bg-green-50 flex items-center justify-center text-green-600">
                <span class="material-icons text-3xl">whatsapp</span>
            </div>
            <div>
                <h3 class="font-bold text-slate-800">
                  <ng-container *ngIf="i18nShared; else titleHardcoded">{{ 'shared.whatsapp.title' | transloco }}</ng-container>
                  <ng-template #titleHardcoded>Conectar WhatsApp</ng-template>
                </h3>
                <p class="text-xs text-slate-500">
                  <ng-container *ngIf="i18nShared; else subtitleHardcoded">{{ 'shared.whatsapp.subtitle' | transloco }}</ng-container>
                  <ng-template #subtitleHardcoded>Registra gastos enviando un mensaje</ng-template>
                </p>
            </div>
        </div>

        <div *ngIf="linkedPhone$ | async as linkedPhone; else linkForm" class="flex flex-col gap-3">
            <div class="p-3 bg-green-50 border border-green-100 rounded-xl flex items-center justify-between">
                <div class="flex items-center gap-2">
                    <span class="material-icons text-green-600 text-sm">check_circle</span>
                    <span class="text-sm font-bold text-green-700">{{ linkedPhone }}</span>
                </div>
                <button (click)="unlink(linkedPhone)" class="text-xs font-bold text-red-600 hover:text-red-700">
                  <ng-container *ngIf="i18nShared; else unlinkHardcoded">{{ 'shared.whatsapp.unlink' | transloco }}</ng-container>
                  <ng-template #unlinkHardcoded>Desvincular</ng-template>
                </button>
            </div>
            <p class="text-[10px] text-slate-400 text-center italic">
              <ng-container *ngIf="i18nShared; else exampleHardcoded">{{ 'shared.whatsapp.example' | transloco }}</ng-container>
              <ng-template #exampleHardcoded>Envía "Comida 15€" al número del bot para probar.</ng-template>
            </p>
        </div>

        <ng-template #linkForm>
            <div class="flex flex-col gap-2">
                <div class="flex gap-2">
                    <select [(ngModel)]="countryPrefix" class="w-20 py-2 px-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-green-500 bg-white">
                        <option value="1">+1</option>
                        <option value="34">+34</option>
                        <option value="44">+44</option>
                        <option value="54">+54</option>
                        <option value="55">+55</option>
                        <option value="57">+57</option>
                    </select>
                    <input type="text" [(ngModel)]="phone" placeholder="34600000000"
                        class="flex-1 pl-4 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-green-500 transition-all">
                </div>
                <button (click)="link()" [disabled]="!phone || isLoading"
                    class="w-full bg-green-600 text-white font-bold py-2 rounded-xl text-sm hover:bg-green-700 transition-all disabled:opacity-50">
                    <ng-container *ngIf="isLoading; else notLoading">
                      <ng-container *ngIf="i18nShared; else linkingHardcoded">{{ 'shared.whatsapp.linking' | transloco }}</ng-container>
                      <ng-template #linkingHardcoded>Vinculando...</ng-template>
                    </ng-container>
                    <ng-template #notLoading>
                      <ng-container *ngIf="i18nShared; else linkHardcoded">{{ 'shared.whatsapp.link' | transloco }}</ng-container>
                      <ng-template #linkHardcoded>Vincular Número</ng-template>
                    </ng-template>
                </button>
            </div>
        </ng-template>
    </div>
    `
})
export class WhatsAppConnectorComponent {
    readonly i18nShared = environment.i18n.shared;
    linkedPhone$: Observable<string | null>;
    phone: string = '';
    countryPrefix: string = '1';
    isLoading = false;

    constructor(private storage: SupabaseStorageService) {
        this.linkedPhone$ = this.storage.getLinkedPhone();
    }


    async link() {
        if (!this.phone || this.isLoading) return;
        this.isLoading = true;
        try {
            const fullPhone = `+${this.countryPrefix}${this.phone}`;
            await firstValueFrom(this.storage.linkPhone(fullPhone));
            this.phone = '';
        } catch (error) {
            console.error('Error linking phone:', error);
            alert(this.i18nShared ? 'Error linking the phone. Please check the number and try again.' : 'Error al vincular el teléfono. Por favor, verifica el número e intenta de nuevo.');
        } finally {
            this.isLoading = false;
        }
    }

    async unlink(phone: string) {
        const confirmMsg = this.i18nShared ? 'Are you sure you want to unlink WhatsApp?' : '¿Seguro que quieres desvincular WhatsApp?';
        if (!confirm(confirmMsg)) return;
        try {
            await firstValueFrom(this.storage.unlinkPhone(phone));
        } catch (error) {
            console.error('Error unlinking phone:', error);
            alert(this.i18nShared ? 'Error unlinking the phone.' : 'Error al desvincular el teléfono.');
        }
    }
}
